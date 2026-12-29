import { GoalRole } from '../generated/graphql.js';
import { Expense, ExpenseRecurrence } from '../models/index.js';
import type { SeriesTemplate } from '../service/expenses-service.js';
import type { ExpenseUpdate } from '../service/recurrence-service.js';
import { AMOUNT_SCALE, formatDecimal, parseDecimal } from './decimal.js';

export const centsOf = (value: string | number) => parseDecimal(value, AMOUNT_SCALE);

const toNumber = (cents: bigint) => Number(formatDecimal(cents, AMOUNT_SCALE));

export const seriesAmountOf = (expense: Expense) =>
  centsOf(expense.originalCurrency ? expense.originalTotal : expense.total);

export const withAmount = (template: SeriesTemplate, last: Expense, cents: bigint): SeriesTemplate => {
  const foreign = template.foreignAmount;
  if (!foreign) {
    return { ...template, total: toNumber(cents) };
  }
  const original = centsOf(last.originalTotal);
  const total = foreign.fixedRate
    ? toNumber((2n * cents * centsOf(last.total) + original) / (2n * original))
    : template.total;
  return { ...template, total, foreignAmount: { ...foreign, amount: toNumber(cents) } };
};

export const withoutAmount = (input: ExpenseUpdate): ExpenseUpdate =>
  Object.fromEntries(
    Object.entries(input).filter(([key]) => key !== 'total' && key !== 'foreignAmount')
  ) as ExpenseUpdate;

export const onlyRestatesAmount = (expense: Expense, input: ExpenseUpdate) => {
  const foreign = input.foreignAmount;
  if (foreign === null) return !expense.originalCurrency && sameCents(input.total, expense.total);
  if (foreign === undefined) {
    return (expense.originalCurrency && !expense.fixedRate) || sameCents(input.total, expense.total);
  }
  return (
    foreign.currency === expense.originalCurrency &&
    foreign.fixedRate === Boolean(expense.fixedRate) &&
    sameCents(foreign.amount, expense.originalTotal) &&
    (!foreign.fixedRate || sameCents(input.total, expense.total))
  );
};

const sameCents = (value: string | number | undefined | null, stored: string | number | null) =>
  value == null || (stored != null && centsOf(value) === centsOf(stored));

export const templateAmount = (template: SeriesTemplate) =>
  centsOf(template.foreignAmount?.amount ?? template.total);

export const versionOf = ({ recurrence, series }: { recurrence: ExpenseRecurrence; series: Expense[] }) =>
  [
    recurrence.frequency,
    ...series.map((expense) => `${expense.id}:${expense.recurrenceIndex}:${expense.updatedAt?.getTime()}`),
  ].join(',');

export const templateOf = (expense: Expense): SeriesTemplate => ({
  concept: expense.concept,
  total: Number(expense.total),
  cardId: expense.cardId ?? undefined,
  comment: expense.comments ?? undefined,
  categoryId: '',
  subCategoryId: expense.subCategoryId,
  goalId: expense.goalId,
  goalRole: expense.goalRole as GoalRole | null,
  savingsFundId: expense.savingsFundId ?? null,
  foreignAmount: expense.originalCurrency
    ? {
      amount: Number(expense.originalTotal),
      currency: expense.originalCurrency,
      fixedRate: expense.fixedRate,
    }
    : null,
});
