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
import { logger } from '../logger.js';
import { BankAccount } from '../models/bank-account.js';
import { BankConnection } from '../models/bank-connection.js';
import { BankTransaction } from '../models/bank-transaction.js';
import { BankAccountRepository } from '../repository/bank-account-repository.js';
import { BankConnectionRepository } from '../repository/bank-connection-repository.js';
import { BankSyncRequestRepository } from '../repository/bank-sync-request-repository.js';
import { BankTransactionRepository } from '../repository/bank-transaction-repository.js';
import { assertBankConnectAvailable } from '../utils/bank-access.js';
import { bankAccountKind, isSupportedBankCurrency } from '../utils/bank-account-kind.js';
import { statusAfterBankFetch } from '../utils/bank-connection.js';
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
  fetchKindForCall,
  httpStatusForBankFailure,
  leaseUntil,
  outcomeForBankErrors,
  pendingMatchSince,
  restoredReviewStatus,
  statusAfterBankRowUpdate,
} from '../utils/bank-sync.js';
import { normalizeConcept } from '../utils/concept-match.js';
import { openSecret } from '../utils/secret-box.js';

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

  constructor(private userId: string) {
    this.connections = new BankConnectionRepository(userId);
    this.accounts = new BankAccountRepository(userId);
    this.transactions = new BankTransactionRepository(userId);
    this.requests = new BankSyncRequestRepository(userId);
  }

  async syncNow(now: Date = new Date()): Promise<BankSyncOutcome> {
    assertBankConnectAvailable();
    const connection = await this.requireSyncable();
    const continuation = await this.isContinuation(connection);
    await this.assertBudget(now, continuation);

    const acquired = await this.connections.tryAcquireLease(
      connection.id,
      leaseUntil(now),
      now
    );
    if (!acquired) {
      throw bankSyncInProgress();
    }

    try {
      return await this.runSync(connection, continuation, now);
    } finally {
      await this.connections.clearLease(connection.id);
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

  private async isContinuation(connection: BankConnection): Promise<boolean> {
    if (connection.lastSyncedAt != null) {
      return false;
    }
    if (connection.syncedThrough != null) {
      return true;
    }
    const lastManual = await this.requests.lastOfKind('MANUAL');
    return lastManual != null && lastManual.connectionId === connection.id;
  }

  private async assertBudget(now: Date, continuation: boolean): Promise<void> {
    const dayStart = bankDayStart(now);
    if ((await this.requests.countSince(dayStart)) >= DAILY_ACCOUNT_FETCH_LIMIT) {
      throw bankSyncRateLimited();
    }
    if (continuation) {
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
    startedAt: Date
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
      Date.now()
    );

    const stored = (await this.connections.find(connection.id)) ?? connection;
    if (progress.moreRemaining) {
      const partial = await this.connections.update(connection.id, {
        lastSyncedAt: null,
        lastErrors: writeLastErrors(progress.messages),
        ...(progress.status && { status: progress.status }),
      });
      return this.outcome(partial ?? stored, true);
    }
    const finished = await this.connections.update(connection.id, {
      lastSyncedAt: new Date(),
      lastErrors: writeLastErrors(progress.messages),
      status: progress.status ?? (progress.messages.length > 0 ? stored.status : 'ACTIVE'),
    });
    return this.outcome(finished ?? stored, false);
  }

  private async fetchWindows(
    connection: BankConnection,
    credential: string,
    windows: BankDateWindow[],
    index: number,
    fetchesLeft: number,
    continuation: boolean,
    startedMs: number
  ): Promise<{ moreRemaining: boolean; messages: string[]; status: BankConnection['status'] | null }> {
    if (index >= windows.length) {
      return { moreRemaining: false, messages: [], status: null };
    }
    if (fetchesLeft <= 0 || Date.now() - startedMs >= SYNC_WORK_MS) {
      return { moreRemaining: true, messages: [], status: null };
    }

    const window = windows[index];
    const fetched = await this.fetchWindow(
      connection,
      credential,
      window,
      fetchKindForCall(continuation, index)
    );
    const outcome = outcomeForBankErrors(fetched.errors);
    if (outcome.logApiError) {
      logger.error('Bank provider reported a general API error');
    }
    await this.applyFetch(connection, fetched, outcome.skipAccountIds, window);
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

    await this.connections.update(connection.id, { syncedThrough: window.endOnExclusive });
    const next = await this.fetchWindows(
      connection,
      credential,
      windows,
      index + 1,
      fetchesLeft - 1,
      continuation,
      startedMs
    );
    return {
      moreRemaining: next.moreRemaining,
      messages: [...outcome.messages, ...next.messages],
      status: outcome.status ?? next.status,
    };
  }

  private async fetchWindow(
    connection: BankConnection,
    credential: string,
    window: BankDateWindow,
    kind: 'MANUAL' | 'BACKFILL' | 'DAILY'
  ): Promise<BankAccountSet> {
    await this.connections.renewLease(connection.id, leaseUntil(new Date()));
    const recorded = await this.requests.create({
      connectionId: connection.id,
      kind,
      requestedAt: new Date(),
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
    window: BankDateWindow
  ): Promise<void> {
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
      await this.upsertAccountTransactions(account, remote.transactions, window);
    }, Promise.resolve());
  }

  private async upsertAccountTransactions(
    account: BankAccount,
    incoming: BankAccountSet['accounts'][number]['transactions'],
    window: BankDateWindow
  ): Promise<void> {
    const seen = await incoming.reduce(async (previous, remote) => {
      const ids = await previous;
      const row = await this.upsertTransaction(account, remote, bankToday());
      return row ? [...ids, row.providerTransactionId] : ids;
    }, Promise.resolve([] as string[]));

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
    today: string
  ): Promise<BankTransaction | null> {
    const normalized = normalizeConcept(remote.description);
    const amountCents = remote.amountCents.toString();
    const existing = await this.transactions.findByProviderTransactionId(account.id, remote.id);
    if (existing) {
      return this.transactions.update(existing.id, {
        amountCents,
        description: remote.description,
        normalizedDescription: normalized,
        postedOn: remote.civilDate,
        pending: remote.pending,
        status: statusAfterBankRowUpdate(existing.status, remote.civilDate),
      });
    }
    if (!remote.pending) {
      const match = await this.matchingPending(account.id, amountCents, normalized, today);
      if (match) {
        return this.transactions.update(match.id, {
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
    today: string
  ): Promise<BankTransaction | null> {
    const pending = (await this.transactions.listPendingReview(accountId, pendingMatchSince(today)))
      .filter(
        (row) =>
          String(row.amountCents) === amountCents &&
          row.normalizedDescription === normalizedDescription
      );
    return pending.length === 1 ? pending[0] : null;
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
    const failure = error instanceof BankProviderFailure ? error : null;
    await this.connections.update(connectionId, {
      status: failure ? statusAfterBankFetch(failure.code) : 'NEEDS_ATTENTION',
      lastErrors: writeLastErrors([failure?.message ?? 'Bank request failed']),
    });
    logger.error(
      failure ? `Bank sync failed ${failure.code}` : 'Bank sync failed'
    );
  }

  private async outcome(
    connection: BankConnection,
    moreRemaining: boolean
  ): Promise<BankSyncOutcome> {
    return {
      connection: (await this.connections.find(connection.id)) ?? connection,
      accounts: await this.accounts.listForConnection(connection.id),
      moreRemaining,
    };
  }
}
