import { BankAccountError, BankErrorScope } from './types.js';

export const bankErrorScope = (code: string): BankErrorScope => {
  if (code.startsWith('con.')) {
    return 'connection';
  }
  if (code.startsWith('act.')) {
    return 'account';
  }
  return 'general';
};

export const toBankAccountError = (error: {
  code: string;
  message: string;
  connectionId: string | null;
  accountId: string | null;
}): BankAccountError => ({
  scope: bankErrorScope(error.code),
  code: error.code,
  message: error.message,
  connectionId: error.connectionId,
  accountId: error.accountId,
});
