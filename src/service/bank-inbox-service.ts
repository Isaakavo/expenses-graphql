import { parseISO } from 'date-fns';
import { Sequelize, Transaction } from 'sequelize';
import { BankInboxView } from '../adapters/bank-adapter.js';
import { BankAccount } from '../models/bank-account.js';
import { BankConnection } from '../models/bank-connection.js';
import { BankSuggestedKind, BankTransaction } from '../models/bank-transaction.js';
import { Card } from '../models/card.js';
import { BankAccountRepository } from '../repository/bank-account-repository.js';
import { BankConnectionRepository } from '../repository/bank-connection-repository.js';
import { BankTransactionRepository } from '../repository/bank-transaction-repository.js';
import { CardPaymentRepository } from '../repository/card-payment-repository.js';
import { CardRepository } from '../repository/card-repository.js';
import { ExpenseRepository } from '../repository/expense-repository.js';
import { IncomeRepository } from '../repository/income-repository.js';
import { PeriodRepository } from '../repository/period-repository.js';
import { isUniqueViolation } from '../utils/bank-connection.js';
import { bankTransactionNotFound } from '../utils/bank-errors.js';
import {
  BankInboxFilter,
  REVIEW_BANK_STATUSES,
  cardPaymentPairIds,
  classifyInboxRow,
  datesWithinPairWindow,
  daysApart,
  pairedMateCardId,
  pairedTransactionIdFor,
  periodLabelFor,
  projectPeriodForDate,
  suggestedKindFor,
} from '../utils/bank-inbox.js';
import {
  BankMatchInput,
  BankMatchSuggestion,
  MatchExpense,
  MatchPayment,
  appendDismissedMatch,
  centsOf,
  clearedBankMatch,
  currentSuggestion,
  expenseMatchCandidates,
  expensePostedOn,
  paymentMatchCandidates,
  readDismissedMatches,
  sameBankMatch,
  suggestBankMatch,
} from '../utils/bank-matching.js';
import { badgeFor } from '../utils/bank-confirm.js';
import { restoredReviewStatus } from '../utils/bank-sync.js';
import { cardPaymentNotFound } from '../utils/card-errors.js';
import { isoDay } from '../utils/iso-date.js';
import { PeriodDays } from '../utils/period-utils.js';
import { validationError } from '../utils/validation-error.js';

type InboxAccount = {
  account: BankAccount;
  card: Card;
};

type MatchContext = {
  expenses: MatchExpense[];
  payments: MatchPayment[];
  incomesByPeriod: Map<string, { id: string; paymentDate: Date }[]>;
  linkedExpenseIds: string[];
  linkedPaymentIds: string[];
  linkedIncomeIds: string[];
  creditCardIds: string[];
};

export class BankInboxService {
  private connections: BankConnectionRepository;
  private accounts: BankAccountRepository;
  private transactions: BankTransactionRepository;
  private cards: CardRepository;
  private expenses: ExpenseRepository;
  private payments: CardPaymentRepository;
  private incomes: IncomeRepository;
  private periods: PeriodRepository;

  constructor(
    private userId: string,
    sequelize: Sequelize
  ) {
    this.connections = new BankConnectionRepository(userId);
    this.accounts = new BankAccountRepository(userId);
    this.transactions = new BankTransactionRepository(userId);
    this.cards = new CardRepository(userId);
    this.expenses = new ExpenseRepository(userId, sequelize);
    this.payments = new CardPaymentRepository(userId);
    this.incomes = new IncomeRepository(userId, sequelize);
    this.periods = new PeriodRepository(userId, sequelize);
  }

  async list(filter: BankInboxFilter = {}): Promise<BankInboxView[]> {
    const prepared = await this.prepareInbox();
    const statuses = filter.status ? [filter.status] : REVIEW_BANK_STATUSES;
    const period = filter.periodId ? await this.periods.getPeriodBy({ id: filter.periodId }) : null;
    if (filter.periodId && period == null) {
      return [];
    }
    return prepared.views.filter((view) => {
      if (!statuses.includes(view.status)) {
        return false;
      }
      if (filter.kind && view.suggestedKind !== filter.kind) {
        return false;
      }
      if (period == null) {
        return true;
      }
      if (view.postedOn == null) {
        return false;
      }
      const start = isoDay(new Date(period.startDate));
      const end = isoDay(new Date(period.endDate));
      return view.postedOn >= start && view.postedOn <= end;
    });
  }

  async count(): Promise<number> {
    const prepared = await this.prepareInbox();
    return prepared.views.filter((view) => REVIEW_BANK_STATUSES.includes(view.status)).length;
  }

  async persistSuggestions(transaction?: Transaction): Promise<void> {
    const sequelize = BankTransaction.sequelize as Sequelize;
    const run = async (txn: Transaction): Promise<void> => {
      const live = await this.liveMappedAccounts();
      if (live.mapped.length === 0) {
        return;
      }
      const stored = await this.transactions.listForAccounts(live.accountIds, undefined, txn);
      const expenses = await this.expenses.listConceptCategories();
      const mapped = live.mapped.map((item) => ({
        accountId: item.account.id,
        isDebit: item.card.isDebit === true,
      }));
      const classified = stored.flatMap((row) => classifyInboxRow(row, mapped, expenses));
      const pairIds = cardPaymentPairIds(classified.map((item) => item.candidate));
      const context = await this.matchContext();
      const periods = await this.periodDays();
      await classified.reduce(async (previous, item) => {
        await previous;
        const pairId =
          item.row.status === 'TO_REVIEW' ? (pairIds.get(item.row.id) ?? null) : item.row.pairId;
        const match = this.suggestionFor(
          item.row,
          item.kind,
          item.candidate.isDebit,
          context,
          periods,
          pairedMateCardId(item.row, pairId, classified, pairIds)
        );
        if (
          item.row.suggestedKind !== item.kind ||
          item.row.suggestedCategoryId !== item.categoryId ||
          item.row.suggestedSubcategoryId !== item.subcategoryId ||
          item.row.pairId !== pairId ||
          !sameBankMatch(item.row, match)
        ) {
          await this.transactions.update(
            item.row.id,
            {
              suggestedKind: item.kind,
              suggestedCategoryId: item.categoryId,
              suggestedSubcategoryId: item.subcategoryId,
              pairId,
              ...match,
            },
            txn
          );
        }
      }, Promise.resolve());
    };
    if (transaction) {
      await run(transaction);
      return;
    }
    await sequelize.transaction(run);
  }

  async ignore(bankTransactionId: string): Promise<BankInboxView> {
    const row = await this.requireInboxRow(bankTransactionId);
    if (!REVIEW_BANK_STATUSES.includes(row.status)) {
      throw validationError('Only a reviewable bank transaction can be ignored', 'bankTransactionId');
    }
    const sequelize = BankTransaction.sequelize as Sequelize;
    await sequelize.transaction(async (transaction) => {
      await this.transactions.update(row.id, { status: 'IGNORED', pairId: null }, transaction);
      await this.persistSuggestions(transaction);
    });
    return this.viewAfterChange(row.id);
  }

  async restore(bankTransactionId: string): Promise<BankInboxView> {
    const row = await this.requireInboxRow(bankTransactionId);
    if (row.status !== 'IGNORED') {
      throw validationError('Only an ignored bank transaction can be restored', 'bankTransactionId');
    }
    const sequelize = BankTransaction.sequelize as Sequelize;
    await sequelize.transaction(async (transaction) => {
      await this.transactions.update(
        row.id,
        { status: restoredReviewStatus(row.postedOn) },
        transaction
      );
      await this.persistSuggestions(transaction);
    });
    return this.viewAfterChange(row.id);
  }

  async confirmMatch(
    bankTransactionId: string,
    expenseId?: string | null,
    cardPaymentId?: string | null
  ): Promise<BankInboxView> {
    const hasExpense = expenseId != null && expenseId !== '';
    const hasPayment = cardPaymentId != null && cardPaymentId !== '';
    if (hasExpense === hasPayment) {
      throw validationError('Pass exactly one of expenseId or cardPaymentId', 'expenseId');
    }
    try {
      const sequelize = BankTransaction.sequelize as Sequelize;
      await sequelize.transaction(async (transaction) => {
        const row = await this.lockInboxRow(bankTransactionId, transaction);
        if (row.status !== 'TO_REVIEW') {
          throw validationError(
            'Only a reviewable bank transaction can be confirmed',
            'bankTransactionId'
          );
        }
        if (hasExpense) {
          await this.confirmExpense(row, expenseId as string, transaction);
        } else {
          await this.confirmPayment(row, cardPaymentId as string, transaction);
        }
      });
    } catch (error) {
      if (isUniqueViolation(error)) {
        throw validationError(
          hasExpense
            ? 'That expense is already linked to a bank transaction'
            : 'That card payment is already linked to a bank transaction',
          hasExpense ? 'expenseId' : 'cardPaymentId'
        );
      }
      throw error;
    }
    await this.persistSuggestions();
    return this.viewAfterChange(bankTransactionId);
  }

  async dismissMatch(bankTransactionId: string): Promise<BankInboxView> {
    const row = await this.requireInboxRow(bankTransactionId);
    if (row.status !== 'TO_REVIEW') {
      throw validationError('Only a reviewable bank transaction can dismiss a match', 'bankTransactionId');
    }
    await this.persistSuggestions();
    const current = await this.transactions.find(row.id);
    if (current == null) {
      throw bankTransactionNotFound();
    }
    const suggestion = currentSuggestion(current);
    if (suggestion == null) {
      throw validationError('This bank transaction has no match to dismiss', 'bankTransactionId');
    }
    await this.transactions.update(current.id, {
      dismissedMatches: appendDismissedMatch(readDismissedMatches(current.dismissedMatches), suggestion),
      ...clearedBankMatch(),
    });
    await this.persistSuggestions();
    return this.viewAfterChange(current.id);
  }

  async unlink(bankTransactionId: string): Promise<BankInboxView> {
    const sequelize = BankTransaction.sequelize as Sequelize;
    await sequelize.transaction(async (transaction) => {
      const row = await this.lockInboxRow(bankTransactionId, transaction);
      if (row.status !== 'LINKED' && row.status !== 'IMPORTED') {
        throw validationError('Only a linked bank transaction can be unlinked', 'bankTransactionId');
      }
      if (
        row.status === 'IMPORTED' &&
        row.expenseId == null &&
        row.cardPaymentId == null &&
        row.incomeId == null
      ) {
        throw validationError('A confirmed refund cannot be unlinked', 'bankTransactionId');
      }
      const members =
        row.pairId != null && row.cardPaymentId != null
          ? (await this.transactions.listByPairId(row.pairId, { transaction, lock: true })).filter(
            (item) =>
              item.cardPaymentId === row.cardPaymentId &&
              (item.status === 'LINKED' || item.status === 'IMPORTED')
          )
          : [row];
      await members.reduce(async (previous, item) => {
        await previous;
        await this.transactions.update(
          item.id,
          {
            status: restoredReviewStatus(item.postedOn),
            expenseId: null,
            cardPaymentId: null,
            incomeId: null,
            confirmedAmountCents: null,
            ...clearedBankMatch(),
          },
          transaction
        );
      }, Promise.resolve());
    });
    await this.persistSuggestions();
    return this.viewAfterChange(bankTransactionId);
  }

  private async confirmExpense(
    row: BankTransaction,
    expenseId: string,
    transaction: Transaction
  ): Promise<void> {
    const expense = await this.expenses.getExpenseByPK(expenseId, { transaction });
    if (expense == null) {
      throw validationError('Expense not found', 'expenseId');
    }
    const live = await this.transactions.listLiveLinks(transaction);
    if (live.some((item) => item.expenseId === expenseId && item.id !== row.id)) {
      throw validationError('That expense is already linked to a bank transaction', 'expenseId');
    }
    const input = await this.matchInputFor(row, transaction);
    if (input.kind === 'REFUND') {
      throw validationError('A refund is confirmed separately', 'expenseId');
    }
    if (!expenseMatchCandidates(input).some((candidate) => candidate.id === expenseId)) {
      throw validationError('That expense is not a match for this bank transaction', 'expenseId');
    }
    await this.transactions.update(
      row.id,
      {
        status: 'LINKED',
        expenseId,
        cardPaymentId: null,
        incomeId: null,
        confirmedAmountCents: String(row.amountCents),
        ...clearedBankMatch(),
      },
      transaction
    );
  }

  private async confirmPayment(
    row: BankTransaction,
    cardPaymentId: string,
    transaction: Transaction
  ): Promise<void> {
    if (row.pairId == null) {
      throw validationError(
        'A card payment with only one side cannot be confirmed',
        'cardPaymentId'
      );
    }
    const pair = await this.transactions.listByPairId(row.pairId, { transaction, lock: true });
    const sides = await this.livePairSides(pair);
    if (sides == null) {
      throw validationError(
        'A card payment with only one side cannot be confirmed',
        'cardPaymentId'
      );
    }
    const payment = await this.payments.find(cardPaymentId, transaction);
    if (payment == null) {
      throw cardPaymentNotFound();
    }
    if (payment.cardId !== sides.credit.cardId) {
      throw validationError('That card payment is not a match for this bank transaction', 'cardPaymentId');
    }
    const live = await this.transactions.listLiveLinks(transaction);
    const pairIds = sides.members.map((item) => item.id);
    if (
      live.some(
        (item) => item.cardPaymentId === cardPaymentId && !pairIds.includes(item.id)
      )
    ) {
      throw validationError('That card payment is already linked to a bank transaction', 'cardPaymentId');
    }
    const input = await this.matchInputFor(row, transaction);
    if (!paymentMatchCandidates(input).some((candidate) => candidate.id === cardPaymentId)) {
      throw validationError('That card payment is not a match for this bank transaction', 'cardPaymentId');
    }
    await sides.members.reduce(async (previous, item) => {
      await previous;
      await this.transactions.update(
        item.id,
        {
          status: 'LINKED',
          expenseId: null,
          cardPaymentId,
          incomeId: null,
          confirmedAmountCents: String(item.amountCents),
          ...clearedBankMatch(),
        },
        transaction
      );
    }, Promise.resolve());
  }

  private async livePairSides(
    pair: BankTransaction[]
  ): Promise<{ members: BankTransaction[]; credit: BankTransaction } | null> {
    const live = pair.filter((item) => item.status === 'TO_REVIEW');
    if (live.length !== 2) {
      return null;
    }
    const sides = await live.reduce<
      Promise<{ item: BankTransaction; isDebit: boolean }[]>
    >(async (previous, item) => {
      const sidesSoFar = await previous;
      if (item.cardId == null || item.postedOn == null) {
        return sidesSoFar;
      }
      const card = await this.cards.find(item.cardId);
      return card == null ? sidesSoFar : [...sidesSoFar, { item, isDebit: card.isDebit === true }];
    }, Promise.resolve([]));
    const debit = sides.find((side) => side.isDebit);
    const credit = sides.find((side) => !side.isDebit);
    if (
      debit == null ||
      credit == null ||
      debit.item.postedOn == null ||
      credit.item.postedOn == null ||
      BigInt(debit.item.amountCents) >= 0n ||
      BigInt(credit.item.amountCents) <= 0n ||
      BigInt(credit.item.amountCents) !== -BigInt(debit.item.amountCents) ||
      !datesWithinPairWindow(debit.item.postedOn, credit.item.postedOn)
    ) {
      return null;
    }
    return { members: live, credit: credit.item };
  }

  private async matchInputFor(
    row: BankTransaction,
    transaction?: Transaction
  ): Promise<BankMatchInput> {
    const live = await this.liveMappedAccounts();
    const mapped = live.mapped.find((item) => item.account.id === row.accountId);
    if (mapped == null || row.cardId == null || row.postedOn == null) {
      throw validationError('This bank transaction cannot be matched', 'bankTransactionId');
    }
    const kind = suggestedKindFor(
      mapped.card.isDebit === true,
      BigInt(row.amountCents),
      row.normalizedDescription
    );
    const context = await this.matchContext(transaction);
    const periods = await this.periodDays();
    const mateCardId = await this.mateCardId(row, transaction);
    return this.buildMatchInput(
      row,
      kind,
      mapped.card.isDebit === true,
      context,
      periods,
      mateCardId
    );
  }

  private async mateCardId(
    row: BankTransaction,
    transaction?: Transaction
  ): Promise<string | null> {
    if (row.pairId == null) {
      return null;
    }
    const pair = await this.transactions.listByPairId(row.pairId, { transaction });
    const mate = pair.find((item) => item.id !== row.id && item.status === 'TO_REVIEW');
    return mate?.cardId ?? null;
  }

  async requireLiveRow(id: string): Promise<BankTransaction> {
    return this.requireInboxRow(id);
  }

  async present(id: string): Promise<BankInboxView> {
    return this.viewAfterChange(id);
  }

  async refreshReview(id: string): Promise<BankTransaction> {
    await this.prepareInbox();
    return this.requireInboxRow(id);
  }

  private async viewAfterChange(id: string): Promise<BankInboxView> {
    const prepared = await this.prepareInbox();
    const view = prepared.views.find((item) => item.id === id);
    if (!view) {
      throw bankTransactionNotFound();
    }
    return view;
  }

  private async requireInboxRow(id: string): Promise<BankTransaction> {
    const live = await this.liveMappedAccounts();
    const row = await this.transactions.find(id);
    if (
      row == null ||
      row.accountId == null ||
      row.cardId == null ||
      !live.accountIds.includes(row.accountId)
    ) {
      throw bankTransactionNotFound();
    }
    return row;
  }

  private async lockInboxRow(id: string, transaction: Transaction): Promise<BankTransaction> {
    const live = await this.liveMappedAccounts();
    const row = await this.transactions.find(id, { transaction, lock: true });
    if (
      row == null ||
      row.accountId == null ||
      row.cardId == null ||
      !live.accountIds.includes(row.accountId)
    ) {
      throw bankTransactionNotFound();
    }
    return row;
  }

  private async prepareInbox(): Promise<{ views: BankInboxView[] }> {
    const live = await this.liveMappedAccounts();
    if (live.mapped.length === 0) {
      return { views: [] };
    }
    const stored = await this.transactions.listForAccounts(live.accountIds);
    const expenses = await this.expenses.listConceptCategories();
    const periods = await this.periodDays();
    const mapped = live.mapped.map((item) => ({
      accountId: item.account.id,
      isDebit: item.card.isDebit === true,
    }));
    const classified = stored.flatMap((row) => classifyInboxRow(row, mapped, expenses));
    const paired = classified.map((item) => ({
      id: item.row.id,
      pairId: item.row.pairId,
    }));
    const views = await Promise.all(
      classified.map(async (item) => {
        const period = await this.periodView(item.row.postedOn, periods);
        return {
          id: item.row.id,
          accountId: item.row.accountId,
          cardId: item.row.cardId,
          amountCents: String(item.row.amountCents),
          currency: item.row.currency,
          description: item.row.description,
          postedOn: item.row.postedOn,
          pending: item.row.pending,
          status: item.row.status,
          suggestedKind: item.kind,
          suggestedCategoryId: item.categoryId,
          suggestedSubcategoryId: item.subcategoryId,
          pairId: item.row.pairId,
          pairedTransactionId: pairedTransactionIdFor(item.row.id, item.row.pairId, paired),
          matchExpenseId: item.row.matchExpenseId,
          matchCardPaymentId: item.row.matchCardPaymentId,
          matchIncomeId: item.row.matchIncomeId,
          badge: badgeFor(item.row),
          ...period,
        };
      })
    );
    return { views };
  }

  private suggestionFor(
    row: BankTransaction,
    kind: BankSuggestedKind,
    isDebit: boolean,
    context: MatchContext,
    periods: PeriodDays[],
    mateCardId: string | null
  ): BankMatchSuggestion {
    if (row.status !== 'TO_REVIEW' || row.postedOn == null || row.cardId == null) {
      return {
        matchExpenseId: row.status === 'TO_REVIEW' ? null : row.matchExpenseId,
        matchCardPaymentId: row.status === 'TO_REVIEW' ? null : row.matchCardPaymentId,
        matchIncomeId: row.status === 'TO_REVIEW' ? null : row.matchIncomeId,
      };
    }
    return suggestBankMatch(
      this.buildMatchInput(row, kind, isDebit, context, periods, mateCardId)
    );
  }

  private buildMatchInput(
    row: BankTransaction,
    kind: BankSuggestedKind,
    isDebit: boolean,
    context: MatchContext,
    periods: PeriodDays[],
    mateCardId: string | null
  ): BankMatchInput {
    const postedOn = row.postedOn as string;
    const covering = periods.find((period) => period.from <= postedOn && period.to >= postedOn);
    const dismissed = readDismissedMatches(row.dismissedMatches);
    const periodIncomes = (covering == null ? [] : (context.incomesByPeriod.get(covering.id) ?? [])).filter(
      (income) =>
        !context.linkedIncomeIds.includes(income.id) &&
        !dismissed.some((item) => item.kind === 'income' && item.id === income.id)
    );
    const periodIncome =
      periodIncomes.length === 0
        ? null
        : [...periodIncomes].sort((left, right) => {
          const leftDays = daysApart(isoDay(left.paymentDate), postedOn);
          const rightDays = daysApart(isoDay(right.paymentDate), postedOn);
          return leftDays - rightDays || left.id.localeCompare(right.id);
        })[0];
    return {
      kind,
      cardId: row.cardId as string,
      isDebit,
      amountCents: BigInt(row.amountCents),
      currency: row.currency,
      postedOn,
      dismissed,
      expenses: context.expenses,
      payments: context.payments,
      periodIncome: periodIncome == null ? null : { id: periodIncome.id },
      linkedExpenseIds: context.linkedExpenseIds,
      linkedPaymentIds: context.linkedPaymentIds,
      linkedIncomeIds: context.linkedIncomeIds,
      creditCardIds: context.creditCardIds,
      mateCardId,
    };
  }

  private async matchContext(transaction?: Transaction): Promise<MatchContext> {
    const expenses = (await this.expenses.listMatchCandidates()).map((expense) => ({
      id: expense.id,
      cardId: expense.cardId,
      amountCents: centsOf(expense.total),
      currency: expense.currency,
      originalAmountCents: expense.originalTotal == null ? null : centsOf(expense.originalTotal),
      originalCurrency: expense.originalCurrency,
      postedOn: expensePostedOn(expense.payBefore),
      categoryKey: expense.categoryKey,
    }));
    const payments = (await this.payments.list()).map((payment) => ({
      id: payment.id,
      cardId: payment.cardId,
      amountCents: centsOf(payment.amount),
      paidOn: payment.paidOn,
    }));
    const incomes = await this.incomes.getAllIncomes();
    const incomesByPeriod = incomes.reduce((map, income) => {
      const current = map.get(income.periodId) ?? [];
      map.set(income.periodId, [...current, { id: income.id, paymentDate: income.paymentDate }]);
      return map;
    }, new Map<string, { id: string; paymentDate: Date }[]>());
    const links = await this.transactions.listLiveLinks(transaction);
    const cards = await this.cards.list(true);
    return {
      expenses,
      payments,
      incomesByPeriod,
      linkedExpenseIds: links.flatMap((row) => (row.expenseId == null ? [] : [row.expenseId])),
      linkedPaymentIds: links.flatMap((row) => (row.cardPaymentId == null ? [] : [row.cardPaymentId])),
      linkedIncomeIds: links.flatMap((row) => (row.incomeId == null ? [] : [row.incomeId])),
      creditCardIds: cards.filter((card) => card.isDebit !== true).map((card) => card.id),
    };
  }

  private async periodView(
    postedOn: string | null,
    periods: PeriodDays[]
  ): Promise<{
    periodId: string | null;
    periodLabel: string;
    periodWillBeCreated: boolean;
    startsBeforeFirstPeriod: boolean;
  }> {
    if (postedOn == null) {
      return {
        periodId: null,
        periodLabel: '',
        periodWillBeCreated: false,
        startsBeforeFirstPeriod: false,
      };
    }
    const existing = await this.periods.getPeriodBy({ date: parseISO(postedOn) });
    if (existing) {
      const start = isoDay(new Date(existing.startDate));
      const end = isoDay(new Date(existing.endDate));
      return {
        periodId: existing.id,
        periodLabel: periodLabelFor({
          periodId: existing.id,
          start,
          end,
          willBeCreated: false,
          startsBeforeFirstPeriod: false,
        }),
        periodWillBeCreated: false,
        startsBeforeFirstPeriod: false,
      };
    }
    const projected = projectPeriodForDate(postedOn, periods);
    return {
      periodId: null,
      periodLabel: periodLabelFor(projected),
      periodWillBeCreated: true,
      startsBeforeFirstPeriod: projected.startsBeforeFirstPeriod,
    };
  }

  private async periodDays(): Promise<PeriodDays[]> {
    return (await this.periods.getAllPeriods()).map((period) => ({
      id: period.id,
      from: isoDay(new Date(period.startDate)),
      to: isoDay(new Date(period.endDate)),
    }));
  }

  private async liveMappedAccounts(): Promise<{
    connection: BankConnection | null;
    mapped: InboxAccount[];
    accountIds: string[];
  }> {
    const connection = await this.connections.findLive();
    if (!connection) {
      return { connection: null, mapped: [], accountIds: [] };
    }
    const accounts = await this.accounts.listForConnection(connection.id);
    const mapped = (
      await accounts.reduce<Promise<InboxAccount[]>>(async (previous, account) => {
        const mappedSoFar = await previous;
        if (account.cardId == null || !account.importEnabled) {
          return mappedSoFar;
        }
        const card = await this.cards.find(account.cardId);
        return card == null ? mappedSoFar : [...mappedSoFar, { account, card }];
      }, Promise.resolve([]))
    );
    return {
      connection,
      mapped,
      accountIds: mapped.map((item) => item.account.id),
    };
  }
}
