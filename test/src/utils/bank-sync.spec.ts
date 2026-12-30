import { BankAccountError } from '../../../src/clients/bank/types.js';
import { outcomeForBankErrors } from '../../../src/utils/bank-sync.js';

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
