import { BankProviderFailure } from '../clients/bank/errors.js';
import { BankConnectionStatus } from '../models/bank-connection.js';
import { statusAfterBankFetch } from './bank-connection.js';
import { writeLastErrors } from './bank-last-errors.js';

export type BankFetchFailure = {
  failure: BankProviderFailure | null;
  status: BankConnectionStatus;
  lastErrors: string | null;
};

export const bankFetchFailure = (error: unknown): BankFetchFailure => {
  const failure = error instanceof BankProviderFailure ? error : null;
  return {
    failure,
    status: failure ? statusAfterBankFetch(failure.code) : 'NEEDS_ATTENTION',
    lastErrors: writeLastErrors([failure?.message ?? 'Bank request failed']),
  };
};
