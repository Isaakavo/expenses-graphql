import { parseISO } from 'date-fns';
import { Sequelize } from 'sequelize';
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
import { CardPaymentRepository } from '../repository/card-payment-repository.js';
import { IncomeRepository } from '../repository/income-repository.js';
import { PeriodRepository } from '../repository/period-repository.js';
import {
  absCents,
  assertReviewableCreate,
  convertedTotalRequired,
  dollarsFromCents,
  hasLiveSuggestion,
  incomeModeFor,
  sameCurrency,
} from '../utils/bank-confirm.js';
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

const CLEARED_LINK = {
  matchExpenseId: null,
  matchCardPaymentId: null,
  matchIncomeId: null,
};

export class BankConfirmService {
  private inbox: BankInboxService;
  private transactions: BankTransactionRepository;
  private expenses: ExpensesService;
  private incomes: IncomeService;
  private incomeRows: IncomeRepository;
  private periods: PeriodRepository;
  private payments: CardPaymentService;
  private paymentRows: CardPaymentRepository;
  private cards: CardService;
  private settings: UserSettingsService;

  constructor(
    private userId: string,
    private sequelize: Sequelize
  ) {
    this.inbox = new BankInboxService(userId, sequelize);
    this.transactions = new BankTransactionRepository(userId);
    this.expenses = new ExpensesService(userId, sequelize);
    this.incomes = new IncomeService(userId, sequelize);
    this.incomeRows = new IncomeRepository(userId, sequelize);
    this.periods = new PeriodRepository(userId, sequelize);
    this.payments = new CardPaymentService(userId);
    this.paymentRows = new CardPaymentRepository(userId);
    this.cards = new CardService(userId);
    this.settings = new UserSettingsService(userId, sequelize);
  }

  async createExpense(input: CreateExpenseInput): Promise<ExpenseDTO> {
    const row = await this.reviewable(input.bankTransactionId as string);
    await this.assertNoSuggestion(row);
    await this.assertExpenseCurrency(row, input);
    const periodId =
      input.periodId ?? (await this.periods.createPeriod(input.payBefore)).id;
    const created = await this.expenses.createExpense({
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
    });
    await this.linkImported(row, { expenseId: created.id });
    return created;
  }

  async recordCardPayment(input: RecordCardPaymentInput): Promise<CardPayment> {
    if (input.periodId == null || input.periodId === '') {
      throw validationError('periodId is required', 'periodId');
    }
    const row = await this.reviewable(input.bankTransactionId as string);
    await this.assertNoSuggestion(row);
    const cardId = await this.paymentCardId(row, input.cardId);
    const card = await this.cards.get(cardId);
    if (!card.paymentMode) {
      throw cardNotTracked();
    }
    const payment = await this.payments.record({
      ...input,
      cardId,
      bankTransactionId: undefined,
    });
    const members = await this.paymentMembers(row);
    await members.reduce(async (previous, item) => {
      await previous;
      await this.linkImported(item, { cardPaymentId: payment.id });
    }, Promise.resolve());
    return (await this.paymentRows.find(payment.id)) as CardPayment;
  }

  async confirmIncome(
    bankTransactionId: string,
    mode: BankIncomeMode,
    convertedTotal?: number | null
  ) {
    const row = await this.reviewable(bankTransactionId);
    await this.assertNoSuggestion(row);
    if (row.postedOn == null) {
      throw validationError('postedOn is required', 'postedOn');
    }
    if (BigInt(row.amountCents) <= 0n) {
      throw validationError('Income amount must be greater than zero', 'amount');
    }
    const date = parseISO(row.postedOn);
    const period = await this.periods.getPeriodBy({ date });
    const incomes =
      period == null ? [] : await this.incomeRows.getIncomeByPeriod(period.id);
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
    const total = await this.incomeTotal(row, mode, convertedTotal);
    const currency =
      mode === 'CONVERT_TO_PERIOD_CURRENCY' ? CurrencyCode.MXN : (row.currency.trim() as CurrencyCode);
    const live = await this.transactions.listLiveLinks();
    if (
      incomes.some((income) =>
        live.some((item) => item.incomeId === income.id)
      )
    ) {
      throw validationError('That income is already linked to a bank transaction', 'mode');
    }
    const created = await this.incomes.createIncome({
      total,
      currency,
      paymentDate: date,
    });
    await this.linkImported(row, { incomeId: created.id });
    return this.inbox.present(row.id);
  }

  async confirmRefund(bankTransactionId: string, expenseId: string) {
    const row = await this.reviewable(bankTransactionId);
    await this.assertNoSuggestion(row);
    if (row.postedOn == null) {
      throw validationError('postedOn is required', 'postedOn');
    }
    const refundCents = absCents(row.amountCents);
    if (refundCents <= 0n) {
      throw validationError('The refund is larger than the expense', 'amount');
    }
    const transaction = await this.sequelize.transaction();
    try {
      await this.expenses.applyBankRefund(
        expenseId,
        refundCents,
        row.currency.trim() as CurrencyCode,
        row.postedOn,
        transaction
      );
      await this.transactions.update(
        row.id,
        {
          status: 'IMPORTED',
          confirmedAmountCents: String(row.amountCents),
          ...CLEARED_LINK,
        },
        transaction
      );
      await transaction.commit();
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
    return this.inbox.present(row.id);
  }

  private async reviewable(bankTransactionId: string): Promise<BankTransaction> {
    const row = await this.inbox.requireLiveRow(bankTransactionId);
    assertReviewableCreate(row);
    return this.inbox.refreshReview(row.id);
  }

  private async assertNoSuggestion(row: BankTransaction): Promise<void> {
    const current = await this.inbox.refreshReview(row.id);
    if (hasLiveSuggestion(current)) {
      throw validationError(
        'Dismiss the match suggestion before recording this bank transaction',
        'bankTransactionId'
      );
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

  private async paymentMembers(row: BankTransaction): Promise<BankTransaction[]> {
    if (row.pairId == null) {
      return [row];
    }
    return (await this.transactions.listByPairId(row.pairId)).filter(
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
    link: { expenseId?: string; cardPaymentId?: string; incomeId?: string }
  ): Promise<void> {
    await this.transactions.update(row.id, {
      status: 'IMPORTED',
      expenseId: link.expenseId ?? null,
      cardPaymentId: link.cardPaymentId ?? null,
      incomeId: link.incomeId ?? null,
      confirmedAmountCents: String(row.amountCents),
      ...CLEARED_LINK,
    });
  }
}
