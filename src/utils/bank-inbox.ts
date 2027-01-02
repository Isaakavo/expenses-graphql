import { differenceInCalendarDays, parseISO } from 'date-fns';
import { BankSuggestedKind, BankTransactionStatus } from '../models/bank-transaction.js';
import { shiftDays } from './business-days.js';
import { normalizeConcept } from './concept-match.js';
import { isoDay } from './iso-date.js';
import { periodEnd, PeriodDays } from './period-utils.js';

export type BankInboxFilter = {
  status?: BankTransactionStatus | null;
  periodId?: string | null;
  kind?: BankSuggestedKind | null;
};

export const REVIEW_BANK_STATUSES: BankTransactionStatus[] = ['TO_REVIEW', 'NEEDS_DATE'];

export const PAIR_DAY_LIMIT = 3;

export const periodRangeLabel = (start: string, end: string): string => `${start} - ${end}`;

export const projectedPeriodLabel = (start: string, end: string): string =>
  `Periodo nuevo ${periodRangeLabel(start, end)}`;

const civilUtc = (day: string): Date => parseISO(`${day}T00:00:00Z`);

export type ProjectedPeriod = {
  periodId: string | null;
  start: string;
  end: string;
  willBeCreated: boolean;
  startsBeforeFirstPeriod: boolean;
};

const coveringPeriod = (date: string, periods: PeriodDays[]): PeriodDays | undefined =>
  periods.find((period) => period.from <= date && period.to >= date);

const orderedPeriods = (periods: PeriodDays[]): PeriodDays[] =>
  [...periods].sort((left, right) => left.from.localeCompare(right.from));

const projectBeforeFirst = (date: string, firstStart: string): { start: string; end: string } => {
  const naturalEnd = isoDay(periodEnd(civilUtc(date)));
  const cap = shiftDays(firstStart, -1);
  return { start: date, end: naturalEnd < cap ? naturalEnd : cap };
};

const projectFromChain = (date: string, ordered: PeriodDays[]): { start: string; end: string } => {
  const earlier = ordered.filter((period) => period.to < date);
  const previous = earlier[earlier.length - 1];
  const next = ordered.find((period) => period.from > date);
  const walk = (currentStart: string): { start: string; end: string } => {
    const naturalEnd = isoDay(periodEnd(civilUtc(currentStart)));
    const end = next != null && next.from <= naturalEnd ? shiftDays(next.from, -1) : naturalEnd;
    return date >= currentStart && date <= end
      ? { start: currentStart, end }
      : walk(shiftDays(end, 1));
  };
  return walk(shiftDays(previous.to, 1));
};

export const projectPeriodForDate = (date: string, periods: PeriodDays[]): ProjectedPeriod => {
  const found = coveringPeriod(date, periods);
  if (found) {
    return {
      periodId: found.id,
      start: found.from,
      end: found.to,
      willBeCreated: false,
      startsBeforeFirstPeriod: false,
    };
  }
  const ordered = orderedPeriods(periods);
  const first = ordered[0];
  const startsBeforeFirstPeriod = first != null && date < first.from;
  if (ordered.length === 0) {
    return {
      periodId: null,
      start: date,
      end: isoDay(periodEnd(civilUtc(date))),
      willBeCreated: true,
      startsBeforeFirstPeriod: false,
    };
  }
  const span = startsBeforeFirstPeriod
    ? projectBeforeFirst(date, first.from)
    : projectFromChain(date, ordered);
  return {
    periodId: null,
    start: span.start,
    end: span.end,
    willBeCreated: true,
    startsBeforeFirstPeriod,
  };
};

export const periodLabelFor = (projected: ProjectedPeriod): string =>
  projected.willBeCreated
    ? projectedPeriodLabel(projected.start, projected.end)
    : periodRangeLabel(projected.start, projected.end);

export type BankInboxPeriodView = {
  periodId: string | null;
  periodLabel: string;
  periodWillBeCreated: boolean;
  startsBeforeFirstPeriod: boolean;
};

export const periodView = (postedOn: string | null, periods: PeriodDays[]): BankInboxPeriodView => {
  if (postedOn == null) {
    return {
      periodId: null,
      periodLabel: '',
      periodWillBeCreated: false,
      startsBeforeFirstPeriod: false,
    };
  }
  const projected = projectPeriodForDate(postedOn, periods);
  return {
    periodId: projected.willBeCreated ? null : projected.periodId,
    periodLabel: periodLabelFor(projected),
    periodWillBeCreated: projected.willBeCreated,
    startsBeforeFirstPeriod: projected.startsBeforeFirstPeriod,
  };
};

const containsAny = (text: string, needles: string[]): boolean =>
  needles.some((needle) => text.includes(needle));

export const suggestedKindFor = (
  isDebit: boolean,
  amountCents: bigint,
  normalizedDescription: string
): BankSuggestedKind => {
  const cardPayment =
    ((!isDebit && amountCents > 0n) || (isDebit && amountCents < 0n)) &&
    containsAny(normalizedDescription, ['payment', 'pymt', 'thank you', 'pago']);
  if (cardPayment) {
    return 'CARD_PAYMENT';
  }
  if (
    isDebit &&
    amountCents > 0n &&
    containsAny(normalizedDescription, ['payroll', 'dir dep', 'direct dep', 'nomina'])
  ) {
    return 'INCOME';
  }
  if (!isDebit && amountCents > 0n) {
    return 'REFUND';
  }
  if (
    isDebit &&
    amountCents < 0n &&
    containsAny(normalizedDescription, ['transfer', 'savings', 'amex'])
  ) {
    return 'SAVINGS_TRANSFER';
  }
  if (isDebit && amountCents > 0n) {
    return 'OTHER_INFLOW';
  }
  return 'EXPENSE';
};

export type CategoryHint = {
  concept: string;
  categoryId: string;
  subcategoryId: string;
  createdAt: Date;
};

export const firstTwoWords = (normalized: string): string =>
  normalized
    .split(' ')
    .filter((word) => word !== '')
    .slice(0, 2)
    .join(' ');

export const suggestedCategoryFor = (
  normalizedDescription: string,
  expenses: CategoryHint[]
): { categoryId: string; subcategoryId: string } | null => {
  if (normalizedDescription === '') {
    return null;
  }
  const newestFirst = [...expenses].sort(
    (left, right) => right.createdAt.getTime() - left.createdAt.getTime()
  );
  const exact = newestFirst.find(
    (expense) => normalizeConcept(expense.concept) === normalizedDescription
  );
  if (exact) {
    return { categoryId: exact.categoryId, subcategoryId: exact.subcategoryId };
  }
  const prefix = firstTwoWords(normalizedDescription);
  const matches = expenses.filter(
    (expense) => firstTwoWords(normalizeConcept(expense.concept)) === prefix
  );
  if (matches.length === 0) {
    return null;
  }
  const counts = matches.reduce<
    Record<string, { count: number; latest: Date; categoryId: string; subcategoryId: string }>
  >((totals, expense) => {
    const current = totals[expense.subcategoryId];
    return {
      ...totals,
      [expense.subcategoryId]: {
        count: (current?.count ?? 0) + 1,
        latest:
          current != null && current.latest > expense.createdAt
            ? current.latest
            : expense.createdAt,
        categoryId: expense.categoryId,
        subcategoryId: expense.subcategoryId,
      },
    };
  }, {});
  const winner = Object.values(counts).reduce((best, item) => {
    if (item.count > best.count) {
      return item;
    }
    if (item.count === best.count && item.latest > best.latest) {
      return item;
    }
    return best;
  });
  return { categoryId: winner.categoryId, subcategoryId: winner.subcategoryId };
};

export const daysApart = (left: string, right: string): number =>
  Math.abs(differenceInCalendarDays(parseISO(left), parseISO(right)));

export const datesWithinPairWindow = (left: string, right: string): boolean =>
  daysApart(left, right) <= PAIR_DAY_LIMIT;

export type PairCandidate = {
  id: string;
  isDebit: boolean;
  amountCents: bigint;
  postedOn: string | null;
  status: BankTransactionStatus;
  pairId: string | null;
};

export type InboxMappedAccount = {
  accountId: string;
  isDebit: boolean;
};

export type SuggestedCategory = {
  categoryId: string | null;
  subcategoryId: string | null;
};

export const storedCategory = (row: {
  suggestedCategoryId: string | null;
  suggestedSubcategoryId: string | null;
}): SuggestedCategory => ({
  categoryId: row.suggestedCategoryId,
  subcategoryId: row.suggestedSubcategoryId,
});

export type ClassifiedInboxRow<T> = {
  row: T;
  kind: BankSuggestedKind;
  categoryId: string | null;
  subcategoryId: string | null;
  candidate: PairCandidate;
};

export const classifyInboxRow = <
  T extends {
    id: string;
    accountId: string | null;
    cardId: string | null;
    amountCents: string;
    normalizedDescription: string;
    postedOn: string | null;
    status: BankTransactionStatus;
    pairId: string | null;
  },
>(
    row: T,
    mapped: InboxMappedAccount[],
    categoryFor: (row: T) => SuggestedCategory | null
  ): ClassifiedInboxRow<T>[] => {
  if (row.accountId == null || row.cardId == null) {
    return [];
  }
  const mappedAccount = mapped.find((item) => item.accountId === row.accountId);
  if (!mappedAccount) {
    return [];
  }
  const kind = suggestedKindFor(
    mappedAccount.isDebit,
    BigInt(row.amountCents),
    row.normalizedDescription
  );
  const category = categoryFor(row);
  return [
    {
      row,
      kind,
      categoryId: category?.categoryId ?? null,
      subcategoryId: category?.subcategoryId ?? null,
      candidate: {
        id: row.id,
        isDebit: mappedAccount.isDebit,
        amountCents: BigInt(row.amountCents),
        postedOn: row.postedOn,
        status: row.status,
        pairId: row.pairId,
      },
    },
  ];
};

const pairable = (row: PairCandidate): boolean =>
  row.status === 'TO_REVIEW' &&
  row.postedOn != null &&
  ((row.isDebit && row.amountCents < 0n) || (!row.isDebit && row.amountCents > 0n));

export const cardPaymentPairIds = (rows: PairCandidate[]): Map<string, string | null> => {
  const eligible = rows.filter(pairable);
  const debits = eligible.filter((row) => row.isDebit);
  const credits = eligible.filter((row) => !row.isDebit);
  const ranked = debits
    .flatMap((debit) =>
      credits
        .filter(
          (credit) =>
            debit.postedOn != null &&
            credit.postedOn != null &&
            credit.amountCents === -debit.amountCents &&
            datesWithinPairWindow(debit.postedOn, credit.postedOn)
        )
        .map((credit) => ({
          debit,
          credit,
          days: daysApart(debit.postedOn as string, credit.postedOn as string),
        }))
    )
    .sort((left, right) => {
      if (left.days !== right.days) {
        return left.days - right.days;
      }
      const debitOrder = left.debit.id.localeCompare(right.debit.id);
      return debitOrder !== 0 ? debitOrder : left.credit.id.localeCompare(right.credit.id);
    });
  const assigned = ranked.reduce<{
    used: Set<string>;
    pairs: { leftId: string; rightId: string; pairId: string }[];
  }>(
    (state, candidate) => {
      if (state.used.has(candidate.debit.id) || state.used.has(candidate.credit.id)) {
        return state;
      }
      const kept =
        candidate.debit.pairId != null && candidate.debit.pairId === candidate.credit.pairId
          ? candidate.debit.pairId
          : crypto.randomUUID();
      state.used.add(candidate.debit.id);
      state.used.add(candidate.credit.id);
      return {
        used: state.used,
        pairs: [...state.pairs, { leftId: candidate.debit.id, rightId: candidate.credit.id, pairId: kept }],
      };
    },
    { used: new Set<string>(), pairs: [] }
  );
  return rows.reduce((map, row) => {
    const pair = assigned.pairs.find((item) => item.leftId === row.id || item.rightId === row.id);
    map.set(row.id, pair?.pairId ?? null);
    return map;
  }, new Map<string, string | null>());
};

export const pairedMateCardId = (
  row: { id: string; status: BankTransactionStatus },
  pairId: string | null,
  classified: { row: { id: string; cardId: string | null } }[],
  pairIds: Map<string, string | null>
): string | null => {
  if (pairId == null || row.status !== 'TO_REVIEW') {
    return null;
  }
  const mate = classified.find(
    (item) => item.row.id !== row.id && pairIds.get(item.row.id) === pairId
  );
  return mate?.row.cardId ?? null;
};

export const pairedTransactionIdFor = (
  rowId: string,
  pairId: string | null,
  rows: { id: string; pairId: string | null }[]
): string | null => {
  if (pairId == null) {
    return null;
  }
  return rows.find((row) => row.pairId === pairId && row.id !== rowId)?.id ?? null;
};
