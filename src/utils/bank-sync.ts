import { BankAccountError, BankFailureCode, CivilDate } from '../clients/bank/index.js';
import { BankConnectionStatus } from '../models/bank-connection.js';
import { BankSyncRequestKind } from '../models/bank-sync-request.js';
import { BankTransactionStatus } from '../models/bank-transaction.js';
import { shiftDays } from './business-days.js';

export const SYNC_LEASE_MS = 30_000;
export const SYNC_WORK_MS = 20_000;
export const MAX_FETCHES_PER_CALL = 2;
export const DAILY_ACCOUNT_FETCH_LIMIT = 20;
export const MANUAL_SYNC_LIMIT = 15;
export const MANUAL_SYNC_GAP_MS = 30 * 60 * 1000;
export const PENDING_MATCH_DAYS = 7;
export const SYNC_CONTINUATION_MS = 5 * 60 * 1000;
export const DAILY_SYNC_STALE_MS = 24 * 60 * 60 * 1000;

export const leaseUntil = (now: Date): Date => new Date(now.getTime() + SYNC_LEASE_MS);

export const continuationUntil = (now: Date): Date =>
  new Date(now.getTime() + SYNC_CONTINUATION_MS);

export const continuationOpen = (until: Date | null, now: Date): boolean =>
  until != null && until.getTime() > now.getTime();

export const dailySyncIsStale = (lastSyncedAt: Date | null, now: Date): boolean =>
  lastSyncedAt == null || now.getTime() - lastSyncedAt.getTime() >= DAILY_SYNC_STALE_MS;

export const skipsDailyBankSync = (
  status: BankConnectionStatus,
  lastSyncedAt: Date | null,
  continuationUntil: Date | null,
  now: Date,
  lastDailyAt: Date | null = null
): boolean =>
  status === 'REVOKED' ||
  status === 'PAYMENT_REQUIRED' ||
  (!continuationOpen(continuationUntil, now) &&
    (!dailySyncIsStale(lastSyncedAt, now) ||
      (lastDailyAt != null && !dailySyncIsStale(lastDailyAt, now))));

export const pendingMatchSince = (today: CivilDate): CivilDate =>
  shiftDays(today, -PENDING_MATCH_DAYS);

export const httpStatusForBankFailure = (code: BankFailureCode): number | null => {
  if (code === 'PAYMENT_REQUIRED') {
    return 402;
  }
  if (code === 'ACCESS_REVOKED') {
    return 403;
  }
  return null;
};

export const fetchKindForCall = (
  continuation: boolean,
  fetchIndex: number,
  startedKind: Extract<BankSyncRequestKind, 'MANUAL' | 'DAILY'>
): BankSyncRequestKind => (!continuation && fetchIndex === 0 ? startedKind : 'BACKFILL');

export type BankRunErrorOutcome = {
  status: BankConnectionStatus | null;
  messages: string[];
  skipAccountIds: string[];
  logApiError: boolean;
};

export const outcomeForBankErrors = (errors: BankAccountError[]): BankRunErrorOutcome =>
  errors.reduce<BankRunErrorOutcome>(
    (outcome, error) => {
      if (error.code === 'gen.auth') {
        return {
          ...outcome,
          status: 'REVOKED',
          messages: [...outcome.messages, error.message],
        };
      }
      if (error.code === 'gen.api' || error.code.startsWith('gen.')) {
        return {
          ...outcome,
          status: outcome.status === 'REVOKED' ? 'REVOKED' : 'NEEDS_ATTENTION',
          messages: [...outcome.messages, error.message],
          logApiError: outcome.logApiError || error.code === 'gen.api',
        };
      }
      if (error.scope === 'connection' || error.code.startsWith('con.')) {
        return {
          ...outcome,
          status: outcome.status === 'REVOKED' ? 'REVOKED' : 'NEEDS_ATTENTION',
          messages: [...outcome.messages, error.message],
        };
      }
      if (error.scope === 'account' || error.code.startsWith('act.')) {
        return {
          ...outcome,
          messages: [...outcome.messages, error.message],
          skipAccountIds:
            error.accountId == null
              ? outcome.skipAccountIds
              : [...outcome.skipAccountIds, error.accountId],
        };
      }
      return {
        ...outcome,
        messages: [...outcome.messages, error.message],
      };
    },
    { status: null, messages: [], skipAccountIds: [], logApiError: false }
  );

export const uniquePendingMatch = <
  T extends {
    providerTransactionId: string;
    amountCents: string;
    normalizedDescription: string;
  },
>(
    pending: T[],
    incomingIds: string[],
    amountCents: string,
    normalizedDescription: string
  ): T | null => {
  const open = pending.filter(
    (row) =>
      !incomingIds.includes(row.providerTransactionId) &&
      row.normalizedDescription === normalizedDescription
  );
  const sameAmount = open.filter((row) => String(row.amountCents) === amountCents);
  if (sameAmount.length === 1) {
    return sameAmount[0];
  }
  if (sameAmount.length > 1) {
    return null;
  }
  const sameSign = open.filter(
    (row) => BigInt(row.amountCents) < 0n === BigInt(amountCents) < 0n
  );
  return sameSign.length === 1 ? sameSign[0] : null;
};

export const restoredReviewStatus = (
  postedOn: string | null
): BankTransactionStatus => (postedOn == null ? 'NEEDS_DATE' : 'TO_REVIEW');

export const statusAfterBankRowUpdate = (
  current: BankTransactionStatus,
  postedOn: string | null
): BankTransactionStatus => {
  if (current === 'REMOVED') {
    return restoredReviewStatus(postedOn);
  }
  if (current === 'NEEDS_DATE' && postedOn != null) {
    return 'TO_REVIEW';
  }
  if (current === 'TO_REVIEW' && postedOn == null) {
    return 'NEEDS_DATE';
  }
  return current;
};
