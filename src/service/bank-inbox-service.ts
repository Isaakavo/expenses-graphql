import { Sequelize, Transaction } from 'sequelize';
import { BankInboxView } from '../adapters/bank-adapter.js';
import { BankAccount } from '../models/bank-account.js';
import { BankConnection } from '../models/bank-connection.js';
import { BankTransaction } from '../models/bank-transaction.js';
import { Card } from '../models/card.js';
import { BankAccountRepository } from '../repository/bank-account-repository.js';
import { BankConnectionRepository } from '../repository/bank-connection-repository.js';
import { BankTransactionRepository } from '../repository/bank-transaction-repository.js';
import { CardRepository } from '../repository/card-repository.js';
import { ExpenseRepository } from '../repository/expense-repository.js';
import { PeriodRepository } from '../repository/period-repository.js';
import { bankTransactionNotFound } from '../utils/bank-errors.js';
import {
  BankInboxFilter,
  REVIEW_BANK_STATUSES,
  cardPaymentPairIds,
  classifyInboxRow,
  pairedTransactionIdFor,
  periodView,
  storedCategory,
  suggestedCategoryFor,
} from '../utils/bank-inbox.js';
import { restoredReviewStatus } from '../utils/bank-sync.js';
import { isoDay } from '../utils/iso-date.js';
import { PeriodDays } from '../utils/period-utils.js';
import { validationError } from '../utils/validation-error.js';

type InboxAccount = {
  account: BankAccount;
  card: Card;
};

export class BankInboxService {
  private connections: BankConnectionRepository;
  private accounts: BankAccountRepository;
  private transactions: BankTransactionRepository;
  private cards: CardRepository;
  private expenses: ExpenseRepository;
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
    this.periods = new PeriodRepository(userId, sequelize);
  }

  async list(filter: BankInboxFilter = {}): Promise<BankInboxView[]> {
    const statuses = filter.status ? [filter.status] : REVIEW_BANK_STATUSES;
    const prepared = await this.prepareInbox((row) => statuses.includes(row.status));
    const period = filter.periodId ? await this.periods.getPeriodBy({ id: filter.periodId }) : null;
    if (filter.periodId && period == null) {
      return [];
    }
    return prepared.views.filter((view) => {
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
    const prepared = await this.prepareInbox((row) => REVIEW_BANK_STATUSES.includes(row.status));
    return prepared.views.length;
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
      const classified = stored.flatMap((row) =>
        classifyInboxRow(row, mapped, (item) => suggestedCategoryFor(item.normalizedDescription, expenses))
      );
      const pairIds = cardPaymentPairIds(classified.map((item) => item.candidate));
      await classified.reduce(async (previous, item) => {
        await previous;
        const pairId =
          item.row.status === 'TO_REVIEW' ? (pairIds.get(item.row.id) ?? null) : item.row.pairId;
        if (
          item.row.suggestedKind !== item.kind ||
          item.row.suggestedCategoryId !== item.categoryId ||
          item.row.suggestedSubcategoryId !== item.subcategoryId ||
          item.row.pairId !== pairId
        ) {
          await this.transactions.update(
            item.row.id,
            {
              suggestedKind: item.kind,
              suggestedCategoryId: item.categoryId,
              suggestedSubcategoryId: item.subcategoryId,
              pairId,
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

  async transaction(id: string): Promise<BankInboxView> {
    return this.viewAfterChange(id);
  }

  private async viewAfterChange(id: string): Promise<BankInboxView> {
    const prepared = await this.prepareInbox((row) => row.id === id);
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

  private async prepareInbox(
    includes: (row: BankTransaction) => boolean
  ): Promise<{ views: BankInboxView[] }> {
    const live = await this.liveMappedAccounts();
    if (live.mapped.length === 0) {
      return { views: [] };
    }
    const stored = await this.transactions.listForAccounts(live.accountIds);
    const periods = await this.periodDays();
    const mapped = live.mapped.map((item) => ({
      accountId: item.account.id,
      isDebit: item.card.isDebit === true,
    }));
    const classified = stored.flatMap((row) => classifyInboxRow(row, mapped, (item) => storedCategory(item)));
    const paired = classified.map((item) => ({
      id: item.row.id,
      pairId: item.row.pairId,
    }));
    const views = classified
      .filter((item) => includes(item.row))
      .map((item) => {
        const period = periodView(item.row.postedOn, periods);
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
          ...period,
        };
      });
    return { views };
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
