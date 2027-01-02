import { parseISO } from 'date-fns';
import { Sequelize, Transaction } from 'sequelize';
import { ExpenseDTO } from '../dto/index.js';
import {
  BankIncomeMode,
  CreateExpenseInput,
  CurrencyCode,
  RecordCardPaymentInput,
} from '../generated/graphql.js';
import { BankTransaction } from '../models/bank-transaction.js';
import { CardPayment } from '../models/card-payment.js';
import { BankTransactionRepository } from '../repository/bank-transaction-repository.js';
import { IncomeRepository } from '../repository/income-repository.js';
import { PeriodRepository } from '../repository/period-repository.js';
import {
  absCents,
  assertReviewableCreate,
  CLEARED_BANK_LINK,
  convertedTotalRequired,
  dollarsFromCents,
  hasLiveSuggestion,
  incomeModeFor,
  sameCurrency,
} from '../utils/bank-confirm.js';
import { bankTransactionNotFound } from '../utils/bank-errors.js';
import { daysApart } from '../utils/bank-inbox.js';
import { centsOf, expensePostedOn, REFUND_DAY_LIMIT } from '../utils/bank-matching.js';
import { cardNotTracked } from '../utils/card-errors.js';
import { parseAmount } from '../utils/expense-validation.js';
import { validationError } from '../utils/validation-error.js';
import { BankInboxService } from './bank-inbox-service.js';
import { CardPaymentService } from './card-payment-service.js';
import { CardService } from './card-service.js';
import { exchangeRateService } from './exchange-rate-service.js';
import { ExpensesService } from './expenses-service.js';
import { IncomeService } from './income-service.js';
import { UserSettingsService } from './user-settings-service.js';

export class BankConfirmService {
  private inbox: BankInboxService;
  private transactions: BankTransactionRepository;
  private expenses: ExpensesService;
  private incomes: IncomeService;
  private incomeRows: IncomeRepository;
  private periods: PeriodRepository;
  private payments: CardPaymentService;
  private cards: CardService;
  private settings: UserSettingsService;

  constructor(private userId: string) {
    const sequelize = BankTransaction.sequelize as Sequelize;
    this.inbox = new BankInboxService(userId, sequelize);
    this.transactions = new BankTransactionRepository(userId);
    this.expenses = new ExpensesService(userId, sequelize);
    this.incomes = new IncomeService(userId, sequelize);
    this.incomeRows = new IncomeRepository(userId, sequelize);
    this.periods = new PeriodRepository(userId, sequelize);
    this.payments = new CardPaymentService(userId);
    this.cards = new CardService(userId);
    this.settings = new UserSettingsService(userId, sequelize);
  }

  async createExpense(input: CreateExpenseInput): Promise<ExpenseDTO> {
    const reviewed = await this.reviewable(input.bankTransactionId as string);
    await this.assertNoSuggestion(reviewed);
    await this.assertExpenseCurrency(reviewed, input);
    const periodId =
      input.periodId ?? (await this.periods.createPeriod(input.payBefore)).id;
    return this.runLocked(reviewed.id, async (row, _members, transaction) => {
      this.assertNoSuggestionOn(row);
      await this.assertExpenseCurrency(row, input);
      const created = await this.expenses.createExpense(
        {
          concept: input.concept,
          total: input.total,
          cardId: row.cardId as string,
          periodId,
          payBefore: input.payBefore,
          comments: input.comment ?? undefined,
          categoryId: input.categoryId,
          subCategoryId: input.subCategoryId,
          goalId: input.goalId,
          goalRole: input.goalRole,
          savingsFundId: input.savingsFundId,
          foreignAmount: input.foreignAmount,
        },
        transaction
      );
      await this.linkImported(row, { expenseId: created.id }, transaction);
      return created;
    });
  }

  async recordCardPayment(input: RecordCardPaymentInput): Promise<CardPayment> {
    if (input.periodId == null || input.periodId === '') {
      throw validationError('periodId is required', 'periodId');
    }
    const reviewed = await this.reviewable(input.bankTransactionId as string);
    await this.assertNoSuggestion(reviewed);
    return this.runLocked(reviewed.id, async (row, members, transaction) => {
      this.assertNoSuggestionOn(row);
      const cardId = await this.paymentCardId(row, input.cardId);
      const card = await this.cards.get(cardId);
      if (!card.paymentMode) {
        throw cardNotTracked();
      }
      const payment = await this.payments.record(
        {
          ...input,
          cardId,
          bankTransactionId: undefined,
        },
        transaction
      );
      const pending = this.paymentMembers(row, members);
      await pending.reduce(async (previous, item) => {
        await previous;
        await this.linkImported(item, { cardPaymentId: payment.id }, transaction);
      }, Promise.resolve());
      return payment;
    });
  }

  async confirmIncome(
    bankTransactionId: string,
    mode: BankIncomeMode,
    convertedTotal?: number | null
  ) {
    const reviewed = await this.reviewable(bankTransactionId);
    if (mode === 'CREATE') {
      await this.assertNoSuggestion(reviewed);
    }
    if (reviewed.postedOn == null) {
      throw validationError('postedOn is required', 'postedOn');
    }
    if (BigInt(reviewed.amountCents) <= 0n) {
      throw validationError('Income amount must be greater than zero', 'amount');
    }
    await this.runLocked(reviewed.id, async (row, _members, transaction) => {
      if (mode === 'CREATE') {
        this.assertNoSuggestionOn(row);
      }
      if (row.postedOn == null) {
        throw validationError('postedOn is required', 'postedOn');
      }
      if (BigInt(row.amountCents) <= 0n) {
        throw validationError('Income amount must be greater than zero', 'amount');
      }
      const date = parseISO(row.postedOn);
      const period = await this.periods.getPeriodBy({ date });
      const lockedIncome =
        period == null ? null : await this.incomeRows.lockByPeriod(period.id, transaction);
      const incomes = lockedIncome == null ? [] : [lockedIncome];
      const periodCurrency =
        period == null
          ? null
          : ((await this.incomeRows.getCurrencyByPeriod(period.id)) ??
            (await this.settings.getDefaultCurrency()));
      incomeModeFor(
        mode,
        period != null,
        incomes.length > 0,
        periodCurrency,
        row.currency
      );
      const recorded = await this.incomeTotal(row, mode, convertedTotal);
      const total =
        mode === 'CONVERT_TO_PERIOD_CURRENCY' && lockedIncome != null
          ? dollarsFromCents(centsOf(lockedIncome.total) + parseAmount(recorded, 'convertedTotal'))
          : recorded;
      const currency =
        mode === 'CONVERT_TO_PERIOD_CURRENCY'
          ? CurrencyCode.MXN
          : (row.currency.trim() as CurrencyCode);
      const live = await this.transactions.listLiveLinks(transaction);
      if (
        incomes.some((income) =>
          live.some((item) => item.incomeId === income.id)
        )
      ) {
        throw validationError('That income is already linked to a bank transaction', 'mode');
      }
      const created = await this.incomes.createIncome(
        {
          total,
          currency,
          paymentDate: date,
        },
        transaction
      );
      await this.linkImported(row, { incomeId: created.id }, transaction);
    });
    return this.inbox.transaction(reviewed.id);
  }

  async confirmRefund(bankTransactionId: string, expenseId: string) {
    const reviewed = await this.reviewable(bankTransactionId);
    this.assertSuggestedRefund(reviewed, expenseId);
    await this.runLocked(reviewed.id, async (row, _members, transaction) => {
      this.assertSuggestedRefund(row, expenseId);
      await this.assertRefundRow(row);
      const refundCents = BigInt(row.amountCents);
      await this.assertRefundExpense(expenseId, row);
      await this.expenses.applyBankRefund(
        expenseId,
        refundCents,
        row.currency.trim() as CurrencyCode,
        row.postedOn as string,
        transaction
      );
      await this.transactions.update(
        row.id,
        {
          ...CLEARED_BANK_LINK,
          status: 'IMPORTED',
          confirmedAmountCents: String(row.amountCents),
        },
        transaction
      );
    });
    return this.inbox.transaction(reviewed.id);
  }

  private async reviewable(bankTransactionId: string): Promise<BankTransaction> {
    const row = await this.inbox.requireLiveRow(bankTransactionId);
    assertReviewableCreate(row);
    await this.inbox.persistSuggestions();
    return this.inbox.refreshReview(row.id);
  }

  private async runLocked<T>(
    id: string,
    work: (
      row: BankTransaction,
      members: BankTransaction[],
      transaction: Transaction
    ) => Promise<T>
  ): Promise<T> {
    const transaction = await (BankTransaction.sequelize as Sequelize).transaction();
    try {
      const current = await this.transactions.find(id, { transaction, lock: true });
      if (!current) {
        throw bankTransactionNotFound();
      }
      const members =
        current.pairId == null
          ? [current]
          : await this.transactions.listByPairId(current.pairId, { transaction, lock: true });
      const row = members.find((item) => item.id === id) ?? current;
      assertReviewableCreate(row);
      const result = await work(row, members, transaction);
      await transaction.commit();
      return result;
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }

  private async assertNoSuggestion(row: BankTransaction): Promise<void> {
    const current = await this.inbox.refreshReview(row.id);
    this.assertNoSuggestionOn(current);
  }

  private assertNoSuggestionOn(row: BankTransaction): void {
    if (hasLiveSuggestion(row)) {
      throw validationError(
        'Dismiss the match suggestion before recording this bank transaction',
        'bankTransactionId'
      );
    }
  }

  private assertSuggestedRefund(row: BankTransaction, expenseId: string): void {
    if (row.matchExpenseId != null && row.matchExpenseId !== expenseId) {
      throw validationError(
        'Confirm the suggested refund or dismiss it before choosing another expense',
        'expenseId'
      );
    }
  }

  private async assertRefundRow(row: BankTransaction): Promise<void> {
    if (row.postedOn == null) {
      throw validationError('postedOn is required', 'postedOn');
    }
    if (BigInt(row.amountCents) <= 0n) {
      throw validationError('A refund must be a credit-card inflow', 'amount');
    }
    const card = await this.cards.get(row.cardId as string);
    if (card.isDebit === true || row.suggestedKind !== 'REFUND') {
      throw validationError('Only a credit-card refund can be confirmed', 'bankTransactionId');
    }
  }

  private async assertRefundExpense(expenseId: string, row: BankTransaction): Promise<void> {
    const expense = await this.expenses.getExpenseState(expenseId);
    if (!expense) {
      throw validationError('Expense not found', 'expenseId');
    }
    if (expense.cardId !== row.cardId) {
      throw validationError('The refund must use the same credit card as the expense', 'expenseId');
    }
    const expenseDay = expensePostedOn(expense.payBefore);
    if (expenseDay > (row.postedOn as string)) {
      throw validationError('The expense must be dated on or before the refund', 'expenseId');
    }
    if (daysApart(expenseDay, row.postedOn as string) > REFUND_DAY_LIMIT) {
      throw validationError('The expense is more than 60 days before the refund', 'expenseId');
    }
  }

  private async assertExpenseCurrency(
    row: BankTransaction,
    input: CreateExpenseInput
  ): Promise<void> {
    const period = await this.periods.getPeriodBy({ date: input.payBefore });
    const book =
      (period && (await this.incomeRows.getCurrencyByPeriod(period.id))) ??
      (await this.settings.getDefaultCurrency());
    if (
      !sameCurrency(book, row.currency) &&
      (input.foreignAmount == null ||
        !sameCurrency(input.foreignAmount.currency, row.currency))
    ) {
      throw validationError(
        'A bank expense in another currency needs foreignAmount',
        'foreignAmount'
      );
    }
  }

  private async paymentCardId(row: BankTransaction, cardId: string): Promise<string> {
    const mapped = await this.cards.get(row.cardId as string);
    if (mapped.isDebit !== true) {
      if (cardId !== row.cardId) {
        throw validationError('cardId must be the mapped card of this bank transaction', 'cardId');
      }
      return row.cardId;
    }
    const creditCardId = await this.pairedCreditCardId(row);
    if (creditCardId != null && cardId !== creditCardId) {
      throw validationError('cardId must be the credit card of this payment pair', 'cardId');
    }
    return creditCardId ?? cardId;
  }

  private async pairedCreditCardId(row: BankTransaction): Promise<string | null> {
    if (row.pairId == null) {
      return null;
    }
    const pair = await this.transactions.listByPairId(row.pairId);
    const credit = pair.find((item) => item.cardId !== row.cardId);
    return credit?.cardId ?? null;
  }

  private paymentMembers(row: BankTransaction, members: BankTransaction[]): BankTransaction[] {
    if (row.pairId == null) {
      return [row];
    }
    return members.filter(
      (item) => item.status === 'TO_REVIEW' || item.status === 'NEEDS_DATE'
    );
  }

  private async incomeTotal(
    row: BankTransaction,
    mode: BankIncomeMode,
    convertedTotal?: number | null
  ): Promise<number> {
    if (mode !== 'CONVERT_TO_PERIOD_CURRENCY') {
      return dollarsFromCents(absCents(row.amountCents));
    }
    if (convertedTotal == null) {
      throw convertedTotalRequired();
    }
    const cents = parseAmount(convertedTotal, 'convertedTotal');
    if (cents <= 0n) {
      throw validationError('convertedTotal must be greater than zero', 'convertedTotal');
    }
    await exchangeRateService.getConversionRate(
      CurrencyCode.USD,
      CurrencyCode.MXN,
      row.postedOn as string
    );
    return dollarsFromCents(cents);
  }

  private async linkImported(
    row: BankTransaction,
    link: { expenseId?: string; cardPaymentId?: string; incomeId?: string },
    transaction: Transaction
  ): Promise<void> {
    await this.transactions.update(
      row.id,
      {
        ...CLEARED_BANK_LINK,
        status: 'IMPORTED',
        expenseId: link.expenseId ?? null,
        cardPaymentId: link.cardPaymentId ?? null,
        incomeId: link.incomeId ?? null,
        confirmedAmountCents: String(row.amountCents),
      },
      transaction
    );
  }
}
