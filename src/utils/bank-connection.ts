import { BankProviderFailure } from '../clients/bank/errors.js';
import { BankConnectionStatus } from '../models/bank-connection.js';

export const LIVE_BANK_CONNECTION_STATUSES = ['ACTIVE', 'NEEDS_ATTENTION', 'PAYMENT_REQUIRED'] as const;

export const UNREVIEWED_BANK_STATUSES = ['TO_REVIEW', 'NEEDS_DATE', 'IGNORED'] as const;

export const isUniqueViolation = (error: unknown): boolean =>
  typeof error === 'object' &&
  error !== null &&
  'name' in error &&
  error.name === 'SequelizeUniqueConstraintError';

export const statusAfterBankFetch = (
  code: BankProviderFailure['code']
): BankConnectionStatus => {
  if (code === 'PAYMENT_REQUIRED') {
    return 'PAYMENT_REQUIRED';
  }
  if (code === 'ACCESS_REVOKED') {
    return 'REVOKED';
  }
  return 'NEEDS_ATTENTION';
};
