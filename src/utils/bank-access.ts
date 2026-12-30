import { bankSyncUnavailable } from './bank-errors.js';
import { bankSecretConfigured } from './secret-box.js';

export const realBankCallsAllowed = (): boolean =>
  process.env.NODE_ENV === 'production' || process.env.BANK_SYNC_ALLOW_REAL === 'true';

export const assertBankConnectAvailable = (): void => {
  if (!bankSecretConfigured() || !realBankCallsAllowed()) {
    throw bankSyncUnavailable();
  }
};
