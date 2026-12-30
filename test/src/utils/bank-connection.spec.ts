import { BankProviderFailure } from '../../../src/clients/bank/errors.js';
import {
  isUniqueViolation,
  LIVE_BANK_CONNECTION_STATUSES,
  statusAfterBankFetch,
} from '../../../src/utils/bank-connection.js';

describe('bank connection helpers', () => {
  it('lists the statuses that count as a live connection', () => {
    expect([...LIVE_BANK_CONNECTION_STATUSES]).toEqual(['ACTIVE', 'NEEDS_ATTENTION', 'PAYMENT_REQUIRED']);
  });

  it('maps fetch failures onto connection status', () => {
    expect(statusAfterBankFetch('PAYMENT_REQUIRED')).toBe('PAYMENT_REQUIRED');
    expect(statusAfterBankFetch('ACCESS_REVOKED')).toBe('REVOKED');
    expect(statusAfterBankFetch('REQUEST_FAILED')).toBe('NEEDS_ATTENTION');
    expect(statusAfterBankFetch(new BankProviderFailure('REQUEST_FAILED', 'x').code)).toBe(
      'NEEDS_ATTENTION'
    );
  });

  it('recognizes a unique constraint error', () => {
    expect(isUniqueViolation({ name: 'SequelizeUniqueConstraintError' })).toBe(true);
    expect(isUniqueViolation({ name: 'Error' })).toBe(false);
    expect(isUniqueViolation(null)).toBe(false);
    expect(isUniqueViolation('nope')).toBe(false);
  });
});
