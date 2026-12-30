import { bankSyncUnavailable } from './bank-errors.js';

export const bankSecretConfigured = (): boolean => {
  const encoded = process.env.BANK_SECRET_KEY;
  if (!encoded) {
    return false;
  }
  return Buffer.from(encoded, 'base64').length === 32;
};

export const realBankCallsAllowed = (): boolean =>
  process.env.NODE_ENV === 'production' || process.env.BANK_SYNC_ALLOW_REAL === 'true';

export const assertBankConnectAvailable = (): void => {
  if (!bankSecretConfigured() || !realBankCallsAllowed()) {
    throw bankSyncUnavailable();
  }
};
