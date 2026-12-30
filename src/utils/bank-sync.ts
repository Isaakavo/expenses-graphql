import { BankAccountError } from '../clients/bank/types.js';
import { BankConnectionStatus } from '../models/bank-connection.js';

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
