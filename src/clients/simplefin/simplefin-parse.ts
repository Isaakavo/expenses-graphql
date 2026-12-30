import { AMOUNT_SCALE, parseDecimal } from '../../utils/decimal.js';
import { transactionCivilDate } from '../bank/dates.js';

export type SimplefinError = {
  code: string;
  message: string;
  connectionId: string | null;
  accountId: string | null;
};

export type SimplefinTransaction = {
  id: string;
  amountCents: bigint;
  description: string;
  posted: number;
  transactedAt: number | null;
  pending: boolean;
  civilDate: string | null;
};

export type SimplefinAccount = {
  id: string;
  name: string;
  connectionId: string;
  currency: string;
  balance: string;
  balanceDate: number;
  transactions: SimplefinTransaction[];
};

export type SimplefinAccountSet = {
  errors: SimplefinError[];
  accounts: SimplefinAccount[];
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const presentList = (value: unknown, label: string): unknown[] => {
  if (value === undefined) {
    return [];
  }
  if (!Array.isArray(value)) {
    throw new Error(`SimpleFIN ${label} is not an array`);
  }
  return value;
};

const asString = (value: unknown): string | null =>
  typeof value === 'string' ? value : null;

const asNumber = (value: unknown): number | null =>
  typeof value === 'number' && Number.isFinite(value) ? value : null;

const AMOUNT_PATTERN = /^[+-]?(\d+(\.\d*)?|\.\d+)$/;

export const sanitizeSimplefinMessage = (message: string): string =>
  message
    .replace(/https?:\/\/\S+/gi, '')
    .replace(/\S+@\S+/g, '')
    .replace(/\b(?:www\.)?(?:bridge|beta-bridge)\.simplefin\.org\S*/gi, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 200);

export const isSimplefinAmount = (amount: string): boolean =>
  AMOUNT_PATTERN.test(amount.trim());

export const amountToCents = (amount: string): bigint => {
  const trimmed = amount.trim();
  if (!isSimplefinAmount(trimmed)) {
    throw new Error('SimpleFIN amount is not a decimal');
  }
  const negative = trimmed.startsWith('-');
  const unsigned = negative || trimmed.startsWith('+') ? trimmed.slice(1) : trimmed;
  const cents = parseDecimal(unsigned, AMOUNT_SCALE);
  return negative ? -cents : cents;
};

const parseError = (value: unknown): SimplefinError | null => {
  if (!isRecord(value)) {
    return null;
  }
  const code = asString(value.code);
  const message = asString(value.msg);
  if (code == null || message == null) {
    return null;
  }
  return {
    code: sanitizeSimplefinMessage(code),
    message: sanitizeSimplefinMessage(message),
    connectionId: asString(value.conn_id),
    accountId: asString(value.account_id),
  };
};

const parseTransaction = (value: unknown): SimplefinTransaction | null => {
  if (!isRecord(value)) {
    return null;
  }
  const id = asString(value.id);
  const amount = asString(value.amount);
  const description = asString(value.description);
  const posted = asNumber(value.posted);
  if (
    id == null ||
    amount == null ||
    description == null ||
    posted == null ||
    !isSimplefinAmount(amount)
  ) {
    return null;
  }
  const transactedAt = asNumber(value.transacted_at);
  return {
    id,
    amountCents: amountToCents(amount),
    description,
    posted,
    transactedAt,
    pending: value.pending === true,
    civilDate: transactionCivilDate({
      posted,
      transactedAt: transactedAt ?? undefined,
    }),
  };
};

const parseAccount = (value: unknown): SimplefinAccount | null => {
  if (!isRecord(value)) {
    return null;
  }
  const id = asString(value.id);
  const name = asString(value.name);
  const connectionId = asString(value.conn_id);
  const currency = asString(value.currency);
  const balance = asString(value.balance);
  const balanceDate = asNumber(value['balance-date']);
  if (
    id == null ||
    name == null ||
    connectionId == null ||
    currency == null ||
    balance == null ||
    balanceDate == null ||
    !isSimplefinAmount(balance)
  ) {
    return null;
  }
  const rawTransactions = Array.isArray(value.transactions) ? value.transactions : [];
  return {
    id,
    name,
    connectionId,
    currency,
    balance,
    balanceDate,
    transactions: rawTransactions
      .map(parseTransaction)
      .filter((transaction): transaction is SimplefinTransaction => transaction != null),
  };
};

export const parseAccountSet = (value: unknown): SimplefinAccountSet => {
  if (!isRecord(value)) {
    throw new Error('SimpleFIN account set is not an object');
  }
  const rawErrors = presentList(value.errlist, 'errlist');
  const rawAccounts = presentList(value.accounts, 'accounts');
  return {
    errors: rawErrors
      .map(parseError)
      .filter((error): error is SimplefinError => error != null),
    accounts: rawAccounts
      .map(parseAccount)
      .filter((account): account is SimplefinAccount => account != null),
  };
};
