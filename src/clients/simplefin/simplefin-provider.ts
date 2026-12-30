import { amountToCents, SimplefinAccountSet } from './simplefin-parse.js';
import {
  claimAccessUrl,
  fetchAccounts,
  SimplefinHttpError,
  SimplefinTransport,
} from './simplefin-client.js';
import { SimplefinUrlError } from './simplefin-url.js';
import { civilWindows } from './simplefin-dates.js';
import { unixAtBankMidnight, bankCivilDate } from '../bank/dates.js';
import { logger } from '../../logger.js';
import { BankProvider } from '../bank/bank-provider.js';
import { BankFailureCode, BankProviderFailure } from '../bank/errors.js';
import { toBankAccountError } from '../bank/normalize-error.js';
import {
  BankAccess,
  BankAccountSet,
  BankConnectRequest,
  BankFetchQuery,
} from '../bank/types.js';

const logFailure = (code: BankFailureCode, status?: number): void => {
  logger.error(
    status == null
      ? `Bank provider failure ${code}`
      : `Bank provider failure ${code} HTTP ${status}`
  );
};

const asFailure = (error: unknown, claim: boolean): never => {
  if (error instanceof BankProviderFailure) {
    logFailure(error.code);
    throw error;
  }
  if (error instanceof SimplefinUrlError) {
    logFailure('INVALID_CONNECT');
    throw new BankProviderFailure('INVALID_CONNECT', 'Bank connection request is not valid');
  }
  if (error instanceof SimplefinHttpError) {
    const code: BankFailureCode =
      claim && error.status === 403
        ? 'SETUP_TOKEN_REJECTED'
        : !claim && error.status === 402
          ? 'PAYMENT_REQUIRED'
          : !claim && error.status === 403
            ? 'ACCESS_REVOKED'
            : 'REQUEST_FAILED';
    const message =
      code === 'SETUP_TOKEN_REJECTED'
        ? 'Bank setup token was rejected'
        : code === 'PAYMENT_REQUIRED'
          ? 'Bank payment is required'
          : code === 'ACCESS_REVOKED'
            ? 'Bank access was revoked'
            : 'Bank request failed';
    logFailure(code, error.status);
    throw new BankProviderFailure(code, message);
  }
  logFailure('REQUEST_FAILED');
  throw new BankProviderFailure('REQUEST_FAILED', 'Bank request failed');
};

export const normalizeAccountSet = (parsed: SimplefinAccountSet): BankAccountSet => ({
  errors: parsed.errors.map(toBankAccountError),
  accounts: parsed.accounts.map((account) => ({
    id: account.id,
    connectionId: account.connectionId,
    name: account.name,
    currency: account.currency,
    balanceCents: amountToCents(account.balance),
    balanceOn: bankCivilDate(account.balanceDate),
    transactions: account.transactions.map((transaction) => ({
      id: transaction.id,
      amountCents: transaction.amountCents,
      description: transaction.description,
      civilDate: transaction.civilDate,
      pending: transaction.pending,
    })),
  })),
});

export const createSimplefinProvider = (
  transport?: SimplefinTransport
): BankProvider => ({
  id: 'simplefin',
  connect: async (request: BankConnectRequest): Promise<BankAccess> => {
    try {
      if (request.provider !== 'simplefin') {
        throw new BankProviderFailure(
          'INVALID_CONNECT',
          'This provider expects a SimpleFIN setup token'
        );
      }
      const credential = await claimAccessUrl(request.setupToken, transport);
      return { credential };
    } catch (error) {
      return asFailure(error, true);
    }
  },
  fetchAccounts: async (
    access: BankAccess,
    query: BankFetchQuery
  ): Promise<BankAccountSet> => {
    try {
      const window = query.mode === 'balances' ? null : {
        startDate: unixAtBankMidnight(query.startOn),
        endDate: unixAtBankMidnight(query.endOnExclusive),
      };
      const parsed = await fetchAccounts(access.credential, window, transport);
      return normalizeAccountSet(parsed);
    } catch (error) {
      return asFailure(error, false);
    }
  },
  planWindows: (startOn, endOnExclusive) => civilWindows(startOn, endOnExclusive),
});
