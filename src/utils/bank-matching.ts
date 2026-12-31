import { differenceInCalendarDays, parseISO } from 'date-fns';
import { BankSuggestedKind, DismissedMatch, DismissedMatchKind } from '../models/bank-transaction.js';
import { daysApart } from './bank-inbox.js';
import { AMOUNT_SCALE, parseDecimal } from './decimal.js';
import { isoDay } from './iso-date.js';

export const EXPENSE_DAYS_BEFORE = 3;
export const EXPENSE_DAYS_AFTER = 5;
export const PAYMENT_DAY_LIMIT = 3;
export const SAVINGS_DAY_LIMIT = 3;
export const REFUND_DAY_LIMIT = 60;

export type MatchExpense = {
  id: string;
  cardId: string | null;
  amountCents: bigint;
  currency: string;
  originalAmountCents: bigint | null;
  originalCurrency: string | null;
  postedOn: string;
  categoryKey: string | null;
};

export type MatchPayment = {
  id: string;
  cardId: string;
  amountCents: bigint;
  paidOn: string;
};

export type MatchIncome = {
  id: string;
};

export type BankMatchInput = {
  kind: BankSuggestedKind;
  cardId: string;
  isDebit: boolean;
  amountCents: bigint;
  currency: string;
  postedOn: string;
  dismissed: DismissedMatch[];
  expenses: MatchExpense[];
  payments: MatchPayment[];
  periodIncome: MatchIncome | null;
  linkedExpenseIds: readonly string[];
  linkedPaymentIds: readonly string[];
  linkedIncomeIds: readonly string[];
  creditCardIds: readonly string[];
  mateCardId: string | null;
};

export type BankMatchSuggestion = {
  matchExpenseId: string | null;
  matchCardPaymentId: string | null;
  matchIncomeId: string | null;
};

export const emptyBankMatch = (): BankMatchSuggestion => ({
  matchExpenseId: null,
  matchCardPaymentId: null,
  matchIncomeId: null,
});

export const clearedBankMatch = emptyBankMatch;

export const sameBankMatch = (
  row: BankMatchSuggestion,
  match: BankMatchSuggestion
): boolean =>
  row.matchExpenseId === match.matchExpenseId &&
  row.matchCardPaymentId === match.matchCardPaymentId &&
  row.matchIncomeId === match.matchIncomeId;

export const centsOf = (value: string | number): bigint => parseDecimal(value, AMOUNT_SCALE);

export const expensePostedOn = (payBefore: Date): string => isoDay(payBefore);

export const absCents = (amountCents: bigint | string): bigint => {
  const value = typeof amountCents === 'bigint' ? amountCents : BigInt(amountCents);
  return value < 0n ? -value : value;
};

const dismissedHas = (dismissed: DismissedMatch[], kind: DismissedMatchKind, id: string): boolean =>
  dismissed.some((item) => item.kind === kind && item.id === id);

export const readDismissedMatches = (value: unknown): DismissedMatch[] => {
  const parsed = typeof value === 'string' ? parseJson(value) : value;
  if (!Array.isArray(parsed)) {
    return [];
  }
  return parsed.flatMap((item) => {
    if (item == null || typeof item !== 'object') {
      return [];
    }
    const record = item as { kind?: unknown; id?: unknown };
    if (
      (record.kind === 'expense' || record.kind === 'card_payment' || record.kind === 'income') &&
      typeof record.id === 'string'
    ) {
      return [{ kind: record.kind, id: record.id }];
    }
    return [];
  });
};

const parseJson = (value: string): unknown => {
  try {
    return JSON.parse(value) as unknown;
  } catch {
    return [];
  }
};

export const amountInBankCurrency = (expense: MatchExpense, bankCurrency: string): bigint | null => {
  if (expense.originalCurrency === bankCurrency && expense.originalAmountCents != null) {
    return expense.originalAmountCents;
  }
  if (expense.currency === bankCurrency) {
    return expense.amountCents;
  }
  return null;
};

const expenseInWindow = (expenseOn: string, bankOn: string): boolean => {
  const offset = differenceInCalendarDays(parseISO(expenseOn), parseISO(bankOn));
  return offset >= -EXPENSE_DAYS_BEFORE && offset <= EXPENSE_DAYS_AFTER;
};

const closest = <T extends { id: string; days: number }>(items: T[]): T | null => {
  if (items.length === 0) {
    return null;
  }
  return [...items].sort((left, right) => {
    if (left.days !== right.days) {
      return left.days - right.days;
    }
    return left.id.localeCompare(right.id);
  })[0];
};

const sameCardExpense = (expense: MatchExpense, input: BankMatchInput): boolean =>
  expense.cardId === input.cardId && !dismissedHas(input.dismissed, 'expense', expense.id);

const availableExpense = (expense: MatchExpense, input: BankMatchInput): boolean =>
  sameCardExpense(expense, input) && !input.linkedExpenseIds.includes(expense.id);

export const expenseMatchCandidates = (input: BankMatchInput): MatchExpense[] => {
  const bankCents = absCents(input.amountCents);
  if (input.kind === 'EXPENSE') {
    return input.expenses.filter(
      (expense) =>
        availableExpense(expense, input) &&
        amountInBankCurrency(expense, input.currency) === bankCents &&
        expenseInWindow(expense.postedOn, input.postedOn)
    );
  }
  if (input.kind === 'SAVINGS_TRANSFER') {
    return input.expenses.filter(
      (expense) =>
        availableExpense(expense, input) &&
        expense.categoryKey === 'SAVINGS' &&
        amountInBankCurrency(expense, input.currency) === bankCents &&
        daysApart(expense.postedOn, input.postedOn) <= SAVINGS_DAY_LIMIT
    );
  }
  if (input.kind === 'REFUND') {
    return input.expenses.filter((expense) => {
      const amount = amountInBankCurrency(expense, input.currency);
      if (!sameCardExpense(expense, input) || amount == null || amount < bankCents) {
        return false;
      }
      if (expense.postedOn > input.postedOn) {
        return false;
      }
      return daysApart(expense.postedOn, input.postedOn) <= REFUND_DAY_LIMIT;
    });
  }
  return [];
};

const paymentOnCard = (payment: MatchPayment, input: BankMatchInput): boolean => {
  if (!input.isDebit) {
    return payment.cardId === input.cardId;
  }
  if (input.mateCardId != null) {
    return payment.cardId === input.mateCardId;
  }
  return input.creditCardIds.includes(payment.cardId);
};

export const paymentMatchCandidates = (input: BankMatchInput): MatchPayment[] => {
  if (input.kind !== 'CARD_PAYMENT') {
    return [];
  }
  const bankCents = absCents(input.amountCents);
  return input.payments.filter(
    (payment) =>
      paymentOnCard(payment, input) &&
      payment.amountCents === bankCents &&
      daysApart(payment.paidOn, input.postedOn) <= PAYMENT_DAY_LIMIT &&
      !input.linkedPaymentIds.includes(payment.id) &&
      !dismissedHas(input.dismissed, 'card_payment', payment.id)
  );
};

export const incomeMatchCandidate = (input: BankMatchInput): MatchIncome | null => {
  if (input.kind !== 'INCOME' || input.periodIncome == null) {
    return null;
  }
  if (
    input.linkedIncomeIds.includes(input.periodIncome.id) ||
    dismissedHas(input.dismissed, 'income', input.periodIncome.id)
  ) {
    return null;
  }
  return input.periodIncome;
};

export const suggestBankMatch = (input: BankMatchInput): BankMatchSuggestion => {
  const expenses = expenseMatchCandidates(input).map((expense) => ({
    id: expense.id,
    days: daysApart(expense.postedOn, input.postedOn),
  }));
  const expense = closest(expenses);
  if (expense) {
    return { matchExpenseId: expense.id, matchCardPaymentId: null, matchIncomeId: null };
  }
  const payments = paymentMatchCandidates(input).map((payment) => ({
    id: payment.id,
    days: daysApart(payment.paidOn, input.postedOn),
  }));
  const payment = closest(payments);
  if (payment) {
    return { matchExpenseId: null, matchCardPaymentId: payment.id, matchIncomeId: null };
  }
  const income = incomeMatchCandidate(input);
  if (income) {
    return { matchExpenseId: null, matchCardPaymentId: null, matchIncomeId: income.id };
  }
  return emptyBankMatch();
};

export const currentSuggestion = (row: {
  matchExpenseId: string | null;
  matchCardPaymentId: string | null;
  matchIncomeId: string | null;
}): DismissedMatch | null => {
  if (row.matchExpenseId != null) {
    return { kind: 'expense', id: row.matchExpenseId };
  }
  if (row.matchCardPaymentId != null) {
    return { kind: 'card_payment', id: row.matchCardPaymentId };
  }
  if (row.matchIncomeId != null) {
    return { kind: 'income', id: row.matchIncomeId };
  }
  return null;
};

export const appendDismissedMatch = (
  dismissed: DismissedMatch[],
  suggestion: DismissedMatch
): DismissedMatch[] =>
  dismissedHas(dismissed, suggestion.kind, suggestion.id) ? dismissed : [...dismissed, suggestion];
