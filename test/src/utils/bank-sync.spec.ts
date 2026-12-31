import { BankAccountError } from '../../../src/clients/bank/types.js';
import {
  continuationOpen,
  continuationUntil,
  fetchKindForCall,
  httpStatusForBankFailure,
  leaseUntil,
  outcomeForBankErrors,
  pendingMatchSince,
  restoredReviewStatus,
  statusAfterBankRowUpdate,
} from '../../../src/utils/bank-sync.js';

const error = (
  code: string,
  scope: BankAccountError['scope'],
  accountId: string | null = null
): BankAccountError => ({
  scope,
  code,
  message: code,
  connectionId: null,
  accountId,
});

describe('outcomeForBankErrors', () => {
  it('maps gen.auth to REVOKED and keeps a later attention error from replacing it', () => {
    expect(
      outcomeForBankErrors([error('gen.auth', 'general'), error('con.auth', 'connection')])
    ).toEqual({
      status: 'REVOKED',
      messages: ['gen.auth', 'con.auth'],
      skipAccountIds: [],
      logApiError: false,
    });
    expect(
      outcomeForBankErrors([error('gen.auth', 'general'), error('gen.api', 'general')])
    ).toMatchObject({ status: 'REVOKED', logApiError: true });
  });

  it('marks gen.api and other general errors for attention and logs gen.api', () => {
    expect(outcomeForBankErrors([error('gen.api', 'general')])).toMatchObject({
      status: 'NEEDS_ATTENTION',
      logApiError: true,
    });
    expect(outcomeForBankErrors([error('gen.', 'general')])).toMatchObject({
      status: 'NEEDS_ATTENTION',
      logApiError: false,
    });
  });

  it('marks connection errors for attention', () => {
    expect(outcomeForBankErrors([error('con.auth', 'connection')]).status).toBe('NEEDS_ATTENTION');
    expect(outcomeForBankErrors([error('con.auth', 'general')]).status).toBe('NEEDS_ATTENTION');
    expect(
      outcomeForBankErrors([error('gen.auth', 'general'), error('con.auth', 'general')]).status
    ).toBe('REVOKED');
  });

  it('keeps account errors as warnings and skips the named account', () => {
    expect(outcomeForBankErrors([error('act.failed', 'account', 'acct-1')])).toEqual({
      status: null,
      messages: ['act.failed'],
      skipAccountIds: ['acct-1'],
      logApiError: false,
    });
    expect(outcomeForBankErrors([error('act.failed', 'account')]).skipAccountIds).toEqual([]);
    expect(outcomeForBankErrors([error('act.failed', 'general', 'acct-2')]).skipAccountIds).toEqual([
      'acct-2',
    ]);
  });

  it('records an unrecognized error without changing status', () => {
    expect(outcomeForBankErrors([error('other', 'general')])).toEqual({
      status: null,
      messages: ['other'],
      skipAccountIds: [],
      logApiError: false,
    });
  });
});

describe('bank sync helpers', () => {
  it('renews the lease 30 seconds ahead', () => {
    expect(leaseUntil(new Date('2026-12-30T20:00:00Z')).toISOString()).toBe(
      '2026-12-30T20:00:30.000Z'
    );
  });

  it('keeps a continuation open for five minutes', () => {
    const now = new Date('2026-12-30T20:00:00Z');
    expect(continuationUntil(now).toISOString()).toBe('2026-12-30T20:05:00.000Z');
    expect(continuationOpen(continuationUntil(now), new Date('2026-12-30T20:04:59Z'))).toBe(true);
    expect(continuationOpen(continuationUntil(now), new Date('2026-12-30T20:05:00Z'))).toBe(false);
    expect(continuationOpen(null, now)).toBe(false);
  });

  it('looks back seven days for a pending match', () => {
    expect(pendingMatchSince('2026-12-30')).toBe('2026-12-23');
  });

  it('maps payment and revoke failures to HTTP status', () => {
    expect(httpStatusForBankFailure('PAYMENT_REQUIRED')).toBe(402);
    expect(httpStatusForBankFailure('ACCESS_REVOKED')).toBe(403);
    expect(httpStatusForBankFailure('REQUEST_FAILED')).toBeNull();
  });

  it('records only the first fetch of a new manual sync as MANUAL', () => {
    expect(fetchKindForCall(false, 0)).toBe('MANUAL');
    expect(fetchKindForCall(false, 1)).toBe('BACKFILL');
    expect(fetchKindForCall(true, 0)).toBe('BACKFILL');
  });

  it('restores review status from the posted date', () => {
    expect(restoredReviewStatus(null)).toBe('NEEDS_DATE');
    expect(restoredReviewStatus('2026-12-30')).toBe('TO_REVIEW');
    expect(statusAfterBankRowUpdate('REMOVED', '2026-12-30')).toBe('TO_REVIEW');
    expect(statusAfterBankRowUpdate('REMOVED', null)).toBe('NEEDS_DATE');
    expect(statusAfterBankRowUpdate('NEEDS_DATE', '2026-12-30')).toBe('TO_REVIEW');
    expect(statusAfterBankRowUpdate('TO_REVIEW', null)).toBe('NEEDS_DATE');
    expect(statusAfterBankRowUpdate('LINKED', '2026-12-30')).toBe('LINKED');
    expect(statusAfterBankRowUpdate('NEEDS_DATE', null)).toBe('NEEDS_DATE');
    expect(statusAfterBankRowUpdate('TO_REVIEW', '2026-12-30')).toBe('TO_REVIEW');
  });
});
