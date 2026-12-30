import {
  BankAccount as GraphqlBankAccount,
  BankConnection as GraphqlBankConnection,
  BankConnectionStatus,
  BankSyncResult,
  CurrencyCode,
} from '../generated/graphql.js';
import { bankCivilDate } from '../clients/bank/dates.js';
import { BankAccount } from '../models/bank-account.js';
import { BankConnection } from '../models/bank-connection.js';
import { AMOUNT_SCALE, formatDecimal } from '../utils/decimal.js';
import { readLastErrors } from '../utils/bank-last-errors.js';
import { formatCurrency } from './income-adapter.js';

const formatBankCents = (cents: bigint): string => {
  const negative = cents < 0n;
  const amount = formatCurrency(Number(formatDecimal(negative ? -cents : cents, AMOUNT_SCALE)));
  return negative ? `-${amount}` : amount;
};

export const adaptBankAccount = (account: BankAccount): GraphqlBankAccount => ({
  id: account.id,
  name: account.name,
  currency: account.currency.trim() as CurrencyCode,
  cardId: account.cardId,
  balance: account.balanceCents == null ? null : formatBankCents(BigInt(account.balanceCents)),
  balanceAt:
    account.balanceAt == null
      ? null
      : bankCivilDate(Math.floor(account.balanceAt.getTime() / 1000)),
  importEnabled: account.importEnabled,
});

export const adaptBankConnection = (
  connection: BankConnection,
  accounts: BankAccount[]
): GraphqlBankConnection => ({
  status: connection.status as BankConnectionStatus,
  importStartDate: connection.importStartDate,
  syncedThrough: connection.syncedThrough,
  historyDeliveredFrom: connection.historyDeliveredFrom,
  lastSyncedAt: connection.lastSyncedAt,
  lastErrors: readLastErrors(connection.lastErrors),
  accounts: accounts.map(adaptBankAccount),
});

export const adaptBankSyncResult = (
  connection: BankConnection,
  accounts: BankAccount[],
  moreRemaining: boolean
): BankSyncResult => ({
  connection: adaptBankConnection(connection, accounts),
  moreRemaining,
});
