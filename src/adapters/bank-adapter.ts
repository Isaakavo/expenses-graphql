import {
  BankAccount as GraphqlBankAccount,
  BankConnection as GraphqlBankConnection,
  BankConnectionStatus,
  BankSuggestedKind as GraphqlBankSuggestedKind,
  BankSyncResult,
  BankTransaction as GraphqlBankTransaction,
  BankTransactionStatus as GraphqlBankTransactionStatus,
  CurrencyCode,
} from '../generated/graphql.js';
import { BankSuggestedKind, BankTransactionStatus } from '../models/bank-transaction.js';
import { bankCivilDate } from '../clients/bank/dates.js';
import { BankAccount } from '../models/bank-account.js';
import { BankConnection } from '../models/bank-connection.js';
import { AMOUNT_SCALE, formatDecimal } from '../utils/decimal.js';
import { readLastErrors } from '../utils/bank-last-errors.js';
import { formatCurrency } from './income-adapter.js';

export const formatBankCents = (cents: bigint): string => {
  const negative = cents < 0n;
  const amount = formatCurrency(Number(formatDecimal(negative ? -cents : cents, AMOUNT_SCALE)));
  return negative ? `-${amount}` : amount;
};

export type BankInboxView = {
  id: string;
  accountId: string | null;
  cardId: string | null;
  amountCents: string;
  currency: string;
  description: string;
  postedOn: string | null;
  pending: boolean;
  status: BankTransactionStatus;
  suggestedKind: BankSuggestedKind;
  suggestedCategoryId: string | null;
  suggestedSubcategoryId: string | null;
  pairId: string | null;
  pairedTransactionId: string | null;
  matchExpenseId: string | null;
  matchCardPaymentId: string | null;
  matchIncomeId: string | null;
  periodId: string | null;
  periodLabel: string;
  periodWillBeCreated: boolean;
  startsBeforeFirstPeriod: boolean;
  badge: string | null;
};

export const adaptBankTransaction = (row: BankInboxView): GraphqlBankTransaction => ({
  id: row.id,
  accountId: row.accountId,
  cardId: row.cardId,
  amount: formatBankCents(BigInt(row.amountCents)),
  currency: row.currency.trim() as CurrencyCode,
  description: row.description,
  postedOn: row.postedOn,
  pending: row.pending,
  status: row.status as GraphqlBankTransactionStatus,
  suggestedKind: row.suggestedKind as GraphqlBankSuggestedKind,
  suggestedCategoryId: row.suggestedCategoryId,
  suggestedSubcategoryId: row.suggestedSubcategoryId,
  pairId: row.pairId,
  pairedTransactionId: row.pairedTransactionId,
  matchExpenseId: row.matchExpenseId,
  matchCardPaymentId: row.matchCardPaymentId,
  matchIncomeId: row.matchIncomeId,
  periodId: row.periodId,
  periodLabel: row.periodLabel,
  periodWillBeCreated: row.periodWillBeCreated,
  startsBeforeFirstPeriod: row.startsBeforeFirstPeriod,
  badge: row.badge,
});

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
