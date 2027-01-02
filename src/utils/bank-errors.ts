import { GraphQLError } from 'graphql';
import { BankFailureCode } from '../clients/bank/errors.js';

const bankError = (code: string, message: string, status: number) =>
  new GraphQLError(message, {
    extensions: { code, http: { status } },
  });

export const bankSyncUnavailable = () =>
  bankError('BANK_SYNC_UNAVAILABLE', 'Bank sync is unavailable', 503);

export const bankNotConnected = () =>
  bankError('BANK_NOT_CONNECTED', 'No bank is connected', 409);

export const bankAccountNotFound = () =>
  bankError('NOT_FOUND', 'Bank account not found', 404);

export const setupTokenRejected = () =>
  bankError(
    'SETUP_TOKEN_REJECTED',
    'The bank setup token was rejected. Revoke it in the Bridge and create another',
    409
  );

export const bankPaymentRequired = () =>
  bankError('BANK_PAYMENT_REQUIRED', 'Bank payment is required', 402);

export const bankConnectionRevoked = () =>
  bankError('BANK_CONNECTION_REVOKED', 'Bank access was revoked', 403);

export const bankNeedsAttention = () =>
  bankError('BANK_NEEDS_ATTENTION', 'The bank connection needs attention', 409);

export const bankSyncInProgress = () =>
  bankError('BANK_SYNC_IN_PROGRESS', 'A bank sync is already running', 409);

export const bankSyncRateLimited = () =>
  bankError('BANK_SYNC_RATE_LIMITED', 'Bank sync is rate limited', 429);

export const bankTransactionNotFound = () =>
  bankError('BANK_TRANSACTION_NOT_FOUND', 'Bank transaction not found', 404);

export const graphqlErrorForBankFailure = (
  code: Exclude<BankFailureCode, 'INVALID_CONNECT'>
): GraphQLError => {
  const byCode: Record<Exclude<BankFailureCode, 'INVALID_CONNECT'>, () => GraphQLError> = {
    SETUP_TOKEN_REJECTED: setupTokenRejected,
    PAYMENT_REQUIRED: bankPaymentRequired,
    ACCESS_REVOKED: bankConnectionRevoked,
    UNKNOWN_PROVIDER: bankSyncUnavailable,
    REQUEST_FAILED: bankNeedsAttention,
  };
  return byCode[code]();
};
