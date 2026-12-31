import {
  bankAccountNotFound,
  bankConnectionRevoked,
  bankNeedsAttention,
  bankNotConnected,
  bankPaymentRequired,
  bankSyncInProgress,
  bankSyncRateLimited,
  bankSyncUnavailable,
  bankTransactionNotFound,
  graphqlErrorForBankFailure,
  setupTokenRejected,
} from '../../../src/utils/bank-errors.js';

describe('bank errors', () => {
  it('uses the codes the app reads', () => {
    expect(bankSyncUnavailable().extensions.code).toBe('BANK_SYNC_UNAVAILABLE');
    expect(bankNotConnected().extensions.code).toBe('BANK_NOT_CONNECTED');
    expect(bankAccountNotFound().extensions.code).toBe('NOT_FOUND');
    expect(setupTokenRejected().extensions.code).toBe('SETUP_TOKEN_REJECTED');
    expect(bankPaymentRequired().extensions.code).toBe('BANK_PAYMENT_REQUIRED');
    expect(bankConnectionRevoked().extensions.code).toBe('BANK_CONNECTION_REVOKED');
    expect(bankNeedsAttention().extensions.code).toBe('BANK_NEEDS_ATTENTION');
    expect(bankSyncInProgress().extensions.code).toBe('BANK_SYNC_IN_PROGRESS');
    expect(bankSyncRateLimited().extensions.code).toBe('BANK_SYNC_RATE_LIMITED');
    expect(bankTransactionNotFound().extensions.code).toBe('BANK_TRANSACTION_NOT_FOUND');
  });

  it.each([
    ['SETUP_TOKEN_REJECTED', 'SETUP_TOKEN_REJECTED'],
    ['PAYMENT_REQUIRED', 'BANK_PAYMENT_REQUIRED'],
    ['ACCESS_REVOKED', 'BANK_CONNECTION_REVOKED'],
    ['UNKNOWN_PROVIDER', 'BANK_SYNC_UNAVAILABLE'],
    ['REQUEST_FAILED', 'BANK_NEEDS_ATTENTION'],
  ] as const)('maps %s to %s', (failure, code) => {
    expect(graphqlErrorForBankFailure(failure).extensions.code).toBe(code);
  });
});
