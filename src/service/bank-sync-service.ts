import { GraphQLError } from 'graphql';
import { Sequelize } from 'sequelize';
import {
  BankAccountSet,
  BankDateWindow,
  BankProviderFailure,
  bankDayStart,
  bankToday,
  bankTomorrow,
  getBankProvider,
  syncRangeStart,
  unixAtBankMidnight,
} from '../clients/bank/index.js';
import { CurrencyCode } from '../generated/graphql.js';
import { logger } from '../logger.js';
import { BankAccount } from '../models/bank-account.js';
import { BankConnection } from '../models/bank-connection.js';
import { BankSyncRequestKind } from '../models/bank-sync-request.js';
import { BankTransaction } from '../models/bank-transaction.js';
import { BankAccountRepository } from '../repository/bank-account-repository.js';
import { BankConnectionRepository } from '../repository/bank-connection-repository.js';
import { BankSyncRequestRepository } from '../repository/bank-sync-request-repository.js';
import {
  BankTransactionRepository,
  BankTransactionUpdate,
} from '../repository/bank-transaction-repository.js';
import { BankInboxService } from './bank-inbox-service.js';
import { assertBankConnectAvailable } from '../utils/bank-access.js';
import { bankAccountKind, isSupportedBankCurrency } from '../utils/bank-account-kind.js';
import { LIVE_BANK_CONNECTION_STATUSES } from '../utils/bank-connection.js';
import { bankFetchFailure } from '../utils/bank-fetch-failure.js';
import {
  bankConnectionRevoked,
  bankNeedsAttention,
  bankNotConnected,
  bankPaymentRequired,
  bankSyncInProgress,
  bankSyncRateLimited,
  bankSyncUnavailable,
  graphqlErrorForBankFailure,
} from '../utils/bank-errors.js';
import { writeLastErrors } from '../utils/bank-last-errors.js';
import {
  DAILY_ACCOUNT_FETCH_LIMIT,
  MANUAL_SYNC_GAP_MS,
  MANUAL_SYNC_LIMIT,
  MAX_FETCHES_PER_CALL,
  SYNC_WORK_MS,
  continuationOpen,
  continuationUntil,
  fetchKindForCall,
  httpStatusForBankFailure,
  leaseUntil,
  outcomeForBankErrors,
  pendingMatchSince,
  restoredReviewStatus,
  skipsDailyBankSync,
  statusAfterBankRowUpdate,
  uniquePendingMatch,
} from '../utils/bank-sync.js';
import { absCents } from '../utils/bank-confirm.js';
import { normalizeConcept } from '../utils/concept-match.js';
import { openSecret } from '../utils/secret-box.js';
import { ExpensesService } from './expenses-service.js';

export type BankSyncOutcome = {
  connection: BankConnection;
  accounts: BankAccount[];
  moreRemaining: boolean;
};

export class BankSyncService {
  private connections: BankConnectionRepository;
  private accounts: BankAccountRepository;
  private transactions: BankTransactionRepository;
  private requests: BankSyncRequestRepository;
  private expenses: ExpensesService;
  private sequelize: Sequelize;

  constructor(
    private userId: string,
    sequelize?: Sequelize
  ) {
    this.connections = new BankConnectionRepository(userId);
    this.accounts = new BankAccountRepository(userId);
    this.transactions = new BankTransactionRepository(userId);
    this.requests = new BankSyncRequestRepository(userId);
    this.expenses = new ExpensesService(
      userId,
      sequelize ?? (BankTransaction.sequelize as Sequelize)
    );
    this.sequelize = sequelize as Sequelize;
  }

  private db(): Sequelize {
    return this.sequelize ?? BankTransaction.sequelize;
  }

  async syncNow(now: Date = new Date()): Promise<BankSyncOutcome> {
    assertBankConnectAvailable();
    const connection = await this.requireSyncable();
    const continuation = continuationOpen(connection.syncContinuationUntil, now);
    await this.assertBudget(now, continuation, true);

    const acquired = await this.connections.tryAcquireLease(
      connection.id,
      leaseUntil(now),
      now
    );
    if (!acquired) {
      throw bankSyncInProgress();
    }

    try {
      return await this.runSync(connection, continuation, now, 'MANUAL');
    } finally {
      await this.connections.clearLease(connection.id);
    }
  }

  async syncIfStale(now: Date = new Date()): Promise<BankSyncOutcome> {
    assertBankConnectAvailable();
    const current = await this.connections.findCurrent();
    if (!current) {
      throw bankNotConnected();
    }
    const continuation = continuationOpen(current.syncContinuationUntil, now);
    const lastDaily = await this.requests.lastOfKind('DAILY');
    if (
      skipsDailyBankSync(
        current.status,
        current.lastSyncedAt,
        current.syncContinuationUntil,
        now,
        lastDaily?.requestedAt ?? null
      )
    ) {
      return this.idleOutcome(current, false);
    }

    const acquired = await this.connections.tryAcquireLease(
      current.id,
      leaseUntil(now),
      now
    );
    if (!acquired) {
      const latest = await this.connections.find(current.id);
      if (!latest) {
        throw bankNotConnected();
      }
      return this.idleOutcome(
        latest,
        continuationOpen(latest.syncContinuationUntil, now)
      );
    }

    try {
      await this.assertBudget(now, continuation, false);
      return await this.runSync(current, continuation, now, 'DAILY');
    } finally {
      await this.connections.clearLease(current.id);
    }
  }

  private async requireSyncable(): Promise<BankConnection> {
    const live = await this.connections.findLive();
    if (live) {
      return live;
    }
    const current = await this.connections.findCurrent();
    if (current?.status === 'REVOKED') {
      throw bankConnectionRevoked();
    }
    throw bankNotConnected();
  }

  private async assertBudget(
    now: Date,
    continuation: boolean,
    manual: boolean
  ): Promise<void> {
    const dayStart = bankDayStart(now);
    if ((await this.requests.countSince(dayStart)) >= DAILY_ACCOUNT_FETCH_LIMIT) {
      throw bankSyncRateLimited();
    }
    if (continuation || !manual) {
      return;
    }
    if ((await this.requests.countKindSince('MANUAL', dayStart)) >= MANUAL_SYNC_LIMIT) {
      throw bankSyncRateLimited();
    }
    const lastManual = await this.requests.lastOfKind('MANUAL');
    if (lastManual && now.getTime() - lastManual.requestedAt.getTime() < MANUAL_SYNC_GAP_MS) {
      throw bankSyncRateLimited();
    }
  }

  private async runSync(
    connection: BankConnection,
    continuation: boolean,
    startedAt: Date,
    startedKind: Extract<BankSyncRequestKind, 'MANUAL' | 'DAILY'>
  ): Promise<BankSyncOutcome> {
    const credential = this.openCredential(connection);
    const provider = getBankProvider();
    const endOnExclusive = bankTomorrow(startedAt);
    const windows = provider.planWindows(
      syncRangeStart(connection.importStartDate, connection.syncedThrough),
      endOnExclusive
    );
    const remainingBudget =
      DAILY_ACCOUNT_FETCH_LIMIT - (await this.requests.countSince(bankDayStart(startedAt)));
    const fetchLimit = Math.min(MAX_FETCHES_PER_CALL, Math.max(remainingBudget, 0), windows.length);

    const progress = await this.fetchWindows(
      connection,
      credential,
      windows,
      0,
      fetchLimit,
      continuation,
      startedAt,
      Date.now(),
      startedKind
    );

    const stored = await this.requireLiveConnection(connection.id);
    await this.persistInbox();
    if (progress.moreRemaining) {
      await this.connections.update(connection.id, {
        lastErrors: writeLastErrors(progress.messages),
        syncContinuationUntil: continuationUntil(startedAt),
      });
      return this.outcome(await this.requireLiveConnection(connection.id), true);
    }
    await this.connections.update(connection.id, {
      lastErrors: writeLastErrors(progress.messages),
      syncContinuationUntil: null,
      ...(progress.completed && { lastSyncedAt: startedAt }),
      status: progress.status ?? (progress.messages.length > 0 ? stored.status : 'ACTIVE'),
    });
    return this.outcome(await this.requireLiveConnection(connection.id), false);
  }

  private async persistInbox(): Promise<void> {
    await new BankInboxService(
      this.userId,
      BankTransaction.sequelize as Sequelize
    ).persistSuggestions();
  }

  private async requireLiveConnection(id: string): Promise<BankConnection> {
    const stored = await this.connections.find(id);
    if (stored && this.isLive(stored)) {
      return stored;
    }
    throw stored?.status === 'REVOKED' ? bankConnectionRevoked() : bankNotConnected();
  }

  private isLive(connection: BankConnection): boolean {
    return LIVE_BANK_CONNECTION_STATUSES.some((status) => status === connection.status);
  }

  private async fetchWindows(
    connection: BankConnection,
    credential: string,
    windows: BankDateWindow[],
    index: number,
    fetchesLeft: number,
    continuation: boolean,
    now: Date,
    startedMs: number,
    startedKind: Extract<BankSyncRequestKind, 'MANUAL' | 'DAILY'>
  ): Promise<{
    moreRemaining: boolean;
    completed: boolean;
    messages: string[];
    status: BankConnection['status'] | null;
  }> {
    if (index >= windows.length) {
      return { moreRemaining: false, completed: true, messages: [], status: null };
    }
    if (fetchesLeft <= 0 || Date.now() - startedMs >= SYNC_WORK_MS) {
      return { moreRemaining: true, completed: false, messages: [], status: null };
    }

    const window = windows[index];
    const fetched = await this.fetchWindow(
      connection,
      credential,
      window,
      fetchKindForCall(continuation, index, startedKind),
      now
    );
    const outcome = outcomeForBankErrors(fetched.errors);
    if (outcome.logApiError) {
      logger.error('Bank provider reported a general API error');
    }
    const holdDelivery =
      outcome.status != null ||
      (await this.skippedMappedAccount(connection, outcome.skipAccountIds));
    await this.applyFetch(
      connection,
      fetched,
      outcome.skipAccountIds,
      window,
      now,
      outcome.status != null
    );
    await this.storeHistoryFrom(connection, fetched);
    if (outcome.status === 'REVOKED' || outcome.status === 'NEEDS_ATTENTION') {
      await this.connections.update(connection.id, {
        status: outcome.status,
        lastErrors: writeLastErrors(outcome.messages),
      });
    }
    if (outcome.status === 'REVOKED') {
      throw bankConnectionRevoked();
    }
    if (holdDelivery) {
      return {
        moreRemaining: false,
        completed: false,
        messages: outcome.messages,
        status: outcome.status,
      };
    }

    await this.connections.update(connection.id, { syncedThrough: window.endOnExclusive });
    const next = await this.fetchWindows(
      connection,
      credential,
      windows,
      index + 1,
      fetchesLeft - 1,
      continuation,
      now,
      startedMs,
      startedKind
    );
    return {
      moreRemaining: next.moreRemaining,
      completed: next.completed,
      messages: [...outcome.messages, ...next.messages],
      status: outcome.status ?? next.status,
    };
  }

  private async skippedMappedAccount(
    connection: BankConnection,
    skipAccountIds: string[]
  ): Promise<boolean> {
    const stored = await this.accounts.listForConnection(connection.id);
    return stored.some(
      (account) =>
        account.cardId != null &&
        account.importEnabled &&
        skipAccountIds.includes(account.providerAccountId)
    );
  }

  private async fetchWindow(
    connection: BankConnection,
    credential: string,
    window: BankDateWindow,
    kind: 'MANUAL' | 'BACKFILL' | 'DAILY',
    now: Date
  ): Promise<BankAccountSet> {
    await this.connections.renewLease(connection.id, leaseUntil(new Date(Date.now())));
    const recorded = await this.requests.create({
      connectionId: connection.id,
      kind,
      requestedAt: now,
    });
    try {
      const fetched = await getBankProvider().fetchAccounts(
        { credential },
        { mode: 'transactions', startOn: window.startOn, endOnExclusive: window.endOnExclusive }
      );
      await this.requests.updateHttpStatus(recorded.id, 200);
      return fetched;
    } catch (error) {
      const failure = error instanceof BankProviderFailure ? error : null;
      await this.requests.updateHttpStatus(
        recorded.id,
        failure ? httpStatusForBankFailure(failure.code) : null
      );
      await this.recordFetchFailure(connection.id, error);
      if (failure?.code === 'PAYMENT_REQUIRED') {
        throw bankPaymentRequired();
      }
      if (failure?.code === 'ACCESS_REVOKED') {
        throw bankConnectionRevoked();
      }
      if (failure?.code === 'UNKNOWN_PROVIDER') {
        throw graphqlErrorForBankFailure('UNKNOWN_PROVIDER');
      }
      throw bankNeedsAttention();
    }
  }

  private async applyFetch(
    connection: BankConnection,
    fetched: BankAccountSet,
    skipAccountIds: string[],
    window: BankDateWindow,
    now: Date,
    holdRemoval: boolean
  ): Promise<void> {
    const live = await this.connections.find(connection.id);
    if (!live || !this.isLive(live)) {
      return;
    }
    const stored = await this.accounts.listForConnection(connection.id);
    await fetched.accounts.reduce(async (previous, remote) => {
      await previous;
      if (!isSupportedBankCurrency(remote.currency) || bankAccountKind(remote.name) === 'savings') {
        return;
      }
      const existing = stored.find((account) => account.providerAccountId === remote.id);
      const account =
        existing ??
        (await this.accounts.create({
          connectionId: connection.id,
          providerAccountId: remote.id,
          name: remote.name,
          currency: 'USD',
          importEnabled: true,
        }));
      await this.accounts.update(account.id, {
        name: remote.name,
        balanceCents: remote.balanceCents.toString(),
        balanceAt: new Date(unixAtBankMidnight(remote.balanceOn) * 1000),
      });
      if (
        account.cardId == null ||
        !account.importEnabled ||
        skipAccountIds.includes(remote.id)
      ) {
        return;
      }
      await this.upsertAccountTransactions(
        account,
        remote.transactions,
        window,
        now,
        holdRemoval
      );
    }, Promise.resolve());
  }

  private async upsertAccountTransactions(
    account: BankAccount,
    incoming: BankAccountSet['accounts'][number]['transactions'],
    window: BankDateWindow,
    now: Date,
    holdRemoval: boolean
  ): Promise<void> {
    const incomingIds = incoming.map((remote) => remote.id);
    const seen = await incoming.reduce(async (previous, remote) => {
      const ids = await previous;
      const row = await this.upsertTransaction(account, remote, bankToday(now), incomingIds);
      return row ? [...ids, row.providerTransactionId] : ids;
    }, Promise.resolve([] as string[]));
    if (holdRemoval) {
      return;
    }

    const pending = await this.transactions.listPendingReviewInWindow(
      account.id,
      window.startOn,
      window.endOnExclusive
    );
    await pending.reduce(async (previous, row) => {
      await previous;
      if (!seen.includes(row.providerTransactionId)) {
        await this.transactions.update(row.id, { status: 'REMOVED' });
      }
    }, Promise.resolve());
  }

  private async upsertTransaction(
    account: BankAccount,
    remote: BankAccountSet['accounts'][number]['transactions'][number],
    today: string,
    incomingIds: string[]
  ): Promise<BankTransaction | null> {
    const normalized = normalizeConcept(remote.description);
    const amountCents = remote.amountCents.toString();
    const existing = await this.transactions.findByProviderTransactionId(account.id, remote.id);
    if (existing) {
      return this.applyPostedOrUpdate(existing, {
        cardId: account.cardId,
        amountCents,
        description: remote.description,
        normalizedDescription: normalized,
        postedOn: remote.civilDate,
        pending: remote.pending,
        status: statusAfterBankRowUpdate(existing.status, remote.civilDate),
      });
    }
    if (!remote.pending) {
      const match = await this.matchingPending(
        account.id,
        amountCents,
        normalized,
        today,
        incomingIds
      );
      if (match) {
        return this.applyPostedOrUpdate(match, {
          cardId: account.cardId,
          providerTransactionId: remote.id,
          amountCents,
          description: remote.description,
          normalizedDescription: normalized,
          postedOn: remote.civilDate,
          pending: false,
          status: statusAfterBankRowUpdate(match.status, remote.civilDate),
        });
      }
    }
    return this.transactions.create({
      accountId: account.id,
      cardId: account.cardId,
      providerTransactionId: remote.id,
      amountCents,
      currency: account.currency,
      description: remote.description,
      normalizedDescription: normalized,
      postedOn: remote.civilDate,
      pending: remote.pending,
      status: restoredReviewStatus(remote.civilDate),
    });
  }

  private async matchingPending(
    accountId: string,
    amountCents: string,
    normalizedDescription: string,
    today: string,
    incomingIds: string[]
  ): Promise<BankTransaction | null> {
    return uniquePendingMatch(
      await this.transactions.listPendingReview(accountId, pendingMatchSince(today)),
      incomingIds,
      amountCents,
      normalizedDescription
    );
  }

  private async applyPostedOrUpdate(
    row: BankTransaction,
    fields: BankTransactionUpdate
  ): Promise<BankTransaction | null> {
    const postedChange =
      row.pending &&
      fields.pending === false &&
      (row.status === 'LINKED' || row.status === 'IMPORTED') &&
      row.expenseId != null &&
      String(row.amountCents) !== String(fields.amountCents);
    if (!postedChange) {
      return this.transactions.update(row.id, fields);
    }
    return this.db().transaction(async (transaction) => {
      try {
        await this.expenses.applyPostedBankAmount(
          row.expenseId as string,
          absCents(fields.amountCents as string),
          row.currency.trim() as CurrencyCode,
          transaction
        );
        return this.transactions.update(row.id, fields, transaction);
      } catch (error) {
        if (!(error instanceof GraphQLError) || error.extensions.code !== 'VALIDATION_ERROR') {
          throw error;
        }
        return this.transactions.update(
          row.id,
          {
            ...fields,
            status: 'TO_REVIEW',
            expenseId: null,
            cardPaymentId: null,
            incomeId: null,
            confirmedAmountCents: null,
            matchExpenseId: null,
            matchCardPaymentId: null,
            matchIncomeId: null,
          },
          transaction
        );
      }
    });
  }

  private async storeHistoryFrom(
    connection: BankConnection,
    fetched: BankAccountSet
  ): Promise<void> {
    const historyFrom = fetched.historyFrom;
    if (historyFrom != null && historyFrom > connection.importStartDate) {
      await this.connections.update(connection.id, { historyDeliveredFrom: historyFrom });
    }
  }

  private openCredential(connection: BankConnection): string {
    try {
      return openSecret({
        ciphertext: connection.credentialCiphertext,
        iv: connection.credentialIv,
        authTag: connection.credentialAuthTag,
        keyVersion: connection.keyVersion,
      });
    } catch {
      throw bankSyncUnavailable();
    }
  }

  private async recordFetchFailure(connectionId: string, error: unknown): Promise<void> {
    const recorded = bankFetchFailure(error);
    await this.connections.update(connectionId, {
      status: recorded.status,
      lastErrors: recorded.lastErrors,
    });
    logger.error(recorded.failure ? `Bank sync failed ${recorded.failure.code}` : 'Bank sync failed');
  }

  private async outcome(
    connection: BankConnection,
    moreRemaining: boolean
  ): Promise<BankSyncOutcome> {
    return {
      connection: await this.requireLiveConnection(connection.id),
      accounts: await this.accounts.listForConnection(connection.id),
      moreRemaining,
    };
  }

  private async idleOutcome(
    connection: BankConnection,
    moreRemaining: boolean
  ): Promise<BankSyncOutcome> {
    return {
      connection,
      accounts: await this.accounts.listForConnection(connection.id),
      moreRemaining,
    };
  }
}
