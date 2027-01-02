import { GraphQLError } from 'graphql';
import { BankIncomeMode, CurrencyCode } from '../generated/graphql.js';
import { BankTransaction, BankTransactionStatus } from '../models/bank-transaction.js';
import { formatCurrency } from '../adapters/income-adapter.js';
import { AMOUNT_SCALE, formatDecimal } from './decimal.js';
import { MAX_COMMENT_LENGTH } from './input-validation.js';
import { emptyBankMatch } from './bank-matching.js';
import { validationError } from './validation-error.js';

export { absCents } from './bank-matching.js';

export const UPDATED_BADGE = 'UPDATED';

export const CONFIRMED_BANK_STATUSES: BankTransactionStatus[] = ['LINKED', 'IMPORTED'];

export const REVIEWABLE_CREATE_STATUSES: BankTransactionStatus[] = ['TO_REVIEW', 'NEEDS_DATE'];

export const CLEARED_BANK_LINK = {
  expenseId: null,
  cardPaymentId: null,
  incomeId: null,
  confirmedAmountCents: null,
  ...emptyBankMatch(),
};

export const dollarsFromCents = (cents: bigint): number =>
  Number(formatDecimal(cents, AMOUNT_SCALE));

export const badgeFor = (row: {
  status: BankTransactionStatus;
  pending: boolean;
  expenseId: string | null;
  amountCents: string;
  confirmedAmountCents: string | null;
}): string | null =>
  CONFIRMED_BANK_STATUSES.includes(row.status) &&
  !row.pending &&
  row.expenseId != null &&
  row.confirmedAmountCents != null &&
  String(row.amountCents) !== String(row.confirmedAmountCents)
    ? UPDATED_BADGE
    : null;

export const refundNote = (amountCents: bigint, postedOn: string): string =>
  `Devolución ${formatCurrency(dollarsFromCents(amountCents))} el ${postedOn}`;

export const appendRefundComment = (
  current: string | null | undefined,
  note: string
): string => {
  const earlier = current?.trim() ?? '';
  if (earlier === '') {
    return note;
  }
  const combined = `${earlier} ${note}`;
  if (combined.length <= MAX_COMMENT_LENGTH) {
    return combined;
  }
  const budget = MAX_COMMENT_LENGTH - note.length - 1;
  return budget <= 0 ? note.slice(-MAX_COMMENT_LENGTH) : `${earlier.slice(0, budget)} ${note}`;
};

export const hasLiveSuggestion = (row: {
  matchExpenseId: string | null;
  matchCardPaymentId: string | null;
  matchIncomeId: string | null;
}): boolean =>
  row.matchExpenseId != null || row.matchCardPaymentId != null || row.matchIncomeId != null;

export const assertReviewableCreate = (row: BankTransaction): void => {
  if (!REVIEWABLE_CREATE_STATUSES.includes(row.status)) {
    throw validationError('Only a reviewable bank transaction can be recorded', 'bankTransactionId');
  }
  if (row.expenseId != null || row.cardPaymentId != null || row.incomeId != null) {
    throw validationError('This bank transaction is already linked', 'bankTransactionId');
  }
};

export const sameCurrency = (left: string, right: string): boolean =>
  left.trim() === right.trim();

export const periodCurrencyMismatch = (): GraphQLError =>
  validationError('The bank currency does not match the period currency', 'currency');

export const convertedTotalRequired = (): GraphQLError =>
  validationError('convertedTotal is required to convert into the period currency', 'convertedTotal');

export const incomeModeFor = (
  mode: BankIncomeMode,
  covering: boolean,
  hasIncome: boolean,
  periodCurrency: CurrencyCode | null,
  bankCurrency: string
): void => {
  if (mode === 'CREATE') {
    if (covering && hasIncome) {
      throw validationError('That period already has an income', 'mode');
    }
    if (
      covering &&
      periodCurrency != null &&
      !sameCurrency(periodCurrency, bankCurrency)
    ) {
      throw periodCurrencyMismatch();
    }
    return;
  }
  if (!covering) {
    throw validationError('No period covers that date', 'mode');
  }
  if (mode === 'UPDATE_EXISTING') {
    if (!hasIncome) {
      throw validationError('That period has no income to update', 'mode');
    }
    if (periodCurrency != null && !sameCurrency(periodCurrency, bankCurrency)) {
      throw periodCurrencyMismatch();
    }
    return;
  }
  if (bankCurrency.trim() !== 'USD' || periodCurrency !== 'MXN') {
    throw periodCurrencyMismatch();
  }
};
