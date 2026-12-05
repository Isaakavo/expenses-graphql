import {
  accrueInterest,
  balanceOn,
  closedMonthsSince,
  lastDayOf,
  LedgerLine,
  monthlyInterest,
  nextMonth,
  summarize,
} from '../../../src/utils/savings-ledger.js';

const lines: LedgerLine[] = [
  { date: '2026-12-05', direction: 'IN', amount: 50000n },
  { date: '2026-12-10', direction: 'OUT', amount: 20000n },
  { date: '2026-12-12', direction: 'IN', amount: null },
  { date: '2026-12-20', direction: 'IN', amount: 10000n },
];

describe('savings ledger', () => {
  it('sums the priced movements up to a date', () => {
    expect(balanceOn(100000n, lines, '2026-12-11')).toBe(130000n);
    expect(balanceOn(100000n, lines, '2026-12-31')).toBe(140000n);
  });

  it('separates the balance of today from what is scheduled and counts missing rates', () => {
    expect(summarize(100000n, lines, '2026-12-15')).toEqual({
      balance: 130000n,
      scheduled: 10000n,
      pendingRateCount: 1,
    });
  });

  it('walks months across years', () => {
    expect(nextMonth('2026-12-01')).toBe('2027-01-01');
    expect(nextMonth('2026-01-31')).toBe('2026-02-01');
    expect(lastDayOf('2028-02-01')).toBe('2028-02-29');
    expect(closedMonthsSince('2026-11-05', '2027-01-31')).toEqual(['2026-11-01', '2026-12-01']);
    expect(closedMonthsSince('2026-12-05', '2027-01-01')).toEqual(['2026-12-01']);
    expect(closedMonthsSince('2026-12-05', '2026-12-31')).toEqual([]);
  });

  it('pays a twelfth of the annual rate on a positive balance, rounded to cents', () => {
    expect(monthlyInterest(1000000n, '0.120000')).toBe(10000n);
    expect(monthlyInterest(100001n, '0.105000')).toBe(875n);
    expect(monthlyInterest(-5000n, '0.120000')).toBe(0n);
  });

  it('compounds the interest of a month into the next closing balance', () => {
    const posts = accrueInterest(
      1000000n,
      [{ date: '2027-01-15', direction: 'OUT', amount: 500000n }],
      ['2026-12-01', '2027-01-01'],
      '0.120000'
    );

    expect(posts).toEqual([
      { periodMonth: '2026-12-01', date: '2027-01-01', amount: 10000n },
      { periodMonth: '2027-01-01', date: '2027-02-01', amount: 5100n },
    ]);
  });

  it('skips months without a positive balance', () => {
    expect(accrueInterest(0n, [], ['2026-12-01'], '0.120000')).toEqual([]);
  });
});
