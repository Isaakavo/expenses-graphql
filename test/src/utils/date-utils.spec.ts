import {
  calculateFortnight,
  calculateNumberOfBiWeeklyWeeks,
  calculateNumberOfMonthWeeks,
  fifteenthDayOfMonth,
} from '../../../src/utils/date-utils.js';
import { Fortnight } from '../../../src/generated/graphql.js';

describe('calculateFortnight', () => {
  it.each([
    [new Date(2026, 1, 1, 0, 0), Fortnight.FIRST],
    [new Date(2026, 1, 15, 23, 59), Fortnight.FIRST],
    [new Date(2026, 1, 16, 0, 0), Fortnight.SECOND],
    [new Date(2026, 1, 28, 12, 0), Fortnight.SECOND],
  ])('puts %s in the %s fortnight', (date, fortnight) => {
    expect(calculateFortnight(date)).toBe(fortnight);
  });
});

describe('fifteenthDayOfMonth', () => {
  it('returns the end of the 15th of the same month as a timestamp', () => {
    expect(fifteenthDayOfMonth(new Date(2026, 6, 3, 9, 0))).toBe(
      new Date(2026, 6, 15, 23, 59, 59, 999).getTime()
    );
  });
});

describe('calculateNumberOfBiWeeklyWeeks', () => {
  it('adds the frequency in weeks', () => {
    expect(calculateNumberOfBiWeeklyWeeks(new Date(2026, 0, 1), 2)).toEqual(new Date(2026, 0, 15));
  });
});

describe('calculateNumberOfMonthWeeks', () => {
  it('adds the frequency in months, clamping to the end of a shorter month', () => {
    expect(calculateNumberOfMonthWeeks(new Date(2026, 0, 31), 1)).toEqual(new Date(2026, 1, 28));
  });
});
