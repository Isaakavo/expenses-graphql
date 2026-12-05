import { divideRounded, parseDecimal } from './decimal.js';

export type LedgerDirection = 'IN' | 'OUT';

export type LedgerLine = {
  date: string;
  direction: LedgerDirection;
  amount: bigint | null;
};

export type LedgerSummary = {
  balance: bigint;
  scheduled: bigint;
  pendingRateCount: number;
};

export type InterestPost = { periodMonth: string; date: string; amount: bigint };

const RATE_DIGITS = 6;
const MONTHS_PER_YEAR = 12n;

const signed = ({ direction, amount }: LedgerLine): bigint =>
  direction === 'IN' ? amount : -amount;

const priced = (lines: LedgerLine[]) => lines.filter((line) => line.amount != null);

export const balanceOn = (opening: bigint, lines: LedgerLine[], date: string): bigint =>
  priced(lines)
    .filter((line) => line.date <= date)
    .reduce((sum, line) => sum + signed(line), opening);

export const summarize = (
  opening: bigint,
  lines: LedgerLine[],
  today: string
): LedgerSummary => ({
  balance: balanceOn(opening, lines, today),
  scheduled: priced(lines)
    .filter((line) => line.date > today)
    .reduce((sum, line) => sum + signed(line), 0n),
  pendingRateCount: lines.length - priced(lines).length,
});

export const monthStart = (date: string): string => `${date.slice(0, 7)}-01`;

export const nextMonth = (month: string): string => {
  const date = new Date(`${monthStart(month)}T00:00:00Z`);
  date.setUTCMonth(date.getUTCMonth() + 1);
  return date.toISOString().slice(0, 10);
};

export const lastDayOf = (month: string): string => {
  const date = new Date(`${nextMonth(month)}T00:00:00Z`);
  date.setUTCDate(0);
  return date.toISOString().slice(0, 10);
};

export const closedMonthsSince = (from: string, today: string): string[] => {
  const month = monthStart(from);
  return nextMonth(month) > today ? [] : [month, ...closedMonthsSince(nextMonth(month), today)];
};

export const monthlyInterest = (balance: bigint, annualRate: string): bigint =>
  balance <= 0n
    ? 0n
    : divideRounded(
      balance * parseDecimal(annualRate, RATE_DIGITS),
      MONTHS_PER_YEAR * 10n ** BigInt(RATE_DIGITS)
    );

export const accrueInterest = (
  opening: bigint,
  lines: LedgerLine[],
  months: string[],
  annualRate: string
): InterestPost[] =>
  months.reduce<{ lines: LedgerLine[]; posts: InterestPost[] }>(
    (acc, month) => {
      const amount = monthlyInterest(balanceOn(opening, acc.lines, lastDayOf(month)), annualRate);
      if (amount <= 0n) {
        return acc;
      }
      const post = { periodMonth: month, date: nextMonth(month), amount };
      return {
        lines: [...acc.lines, { date: post.date, direction: 'IN', amount }],
        posts: [...acc.posts, post],
      };
    },
    { lines, posts: [] }
  ).posts;
