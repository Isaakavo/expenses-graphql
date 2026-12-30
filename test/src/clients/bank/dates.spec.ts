import {
  bankCivilDate,
  bankDayStart,
  bankToday,
  bankTomorrow,
  syncRangeStart,
  transactionCivilDate,
  unixAtBankMidnight,
} from '../../../../src/clients/bank/dates.js';

describe('bankCivilDate', () => {
  it('uses the Los Angeles civil day across the UTC boundary', () => {
    expect(bankCivilDate(Date.parse('2026-12-30T07:30:00Z') / 1000)).toBe('2026-12-29');
    expect(bankCivilDate(Date.parse('2026-12-30T08:30:00Z') / 1000)).toBe('2026-12-30');
    expect(bankCivilDate(Date.parse('2026-07-15T06:59:59Z') / 1000)).toBe('2026-07-14');
    expect(bankCivilDate(Date.parse('2026-07-15T07:00:00Z') / 1000)).toBe('2026-07-15');
  });
});

describe('transactionCivilDate', () => {
  it('prefers transacted_at, then posted, and returns null when neither is usable', () => {
    const posted = Date.parse('2026-12-30T20:00:00Z') / 1000;
    const transacted = Date.parse('2026-12-29T20:00:00Z') / 1000;
    expect(transactionCivilDate({ posted, transactedAt: transacted })).toBe('2026-12-29');
    expect(transactionCivilDate({ posted })).toBe('2026-12-30');
    expect(transactionCivilDate({ posted, transactedAt: 0 })).toBe('2026-12-30');
    expect(transactionCivilDate({ posted: 0 })).toBeNull();
  });
});

describe('syncRangeStart', () => {
  it('starts at the import date until a sync has finished', () => {
    expect(syncRangeStart('2026-01-01', null)).toBe('2026-01-01');
  });

  it('overlaps five days and never starts before the import date', () => {
    expect(syncRangeStart('2026-01-01', '2026-01-20')).toBe('2026-01-15');
    expect(syncRangeStart('2026-01-18', '2026-01-20')).toBe('2026-01-18');
  });
});

describe('bankToday', () => {
  it('uses the Los Angeles civil day and the next exclusive end', () => {
    const lateUtc = new Date('2026-12-30T07:30:00Z');
    expect(bankToday(lateUtc)).toBe('2026-12-29');
    expect(bankTomorrow(lateUtc)).toBe('2026-12-30');
    expect(bankDayStart(lateUtc).toISOString()).toBe('2026-12-29T08:00:00.000Z');
  });
});

describe('unixAtBankMidnight', () => {
  it('returns midnight in Los Angeles', () => {
    expect(unixAtBankMidnight('2026-12-30')).toBe(Date.parse('2026-12-30T08:00:00Z') / 1000);
  });

  it('uses a 23-hour day when Pacific time springs forward', () => {
    expect(unixAtBankMidnight('2026-03-08')).toBe(Date.parse('2026-03-08T08:00:00Z') / 1000);
    expect(unixAtBankMidnight('2026-03-09')).toBe(Date.parse('2026-03-09T07:00:00Z') / 1000);
    expect(unixAtBankMidnight('2026-03-09') - unixAtBankMidnight('2026-03-08')).toBe(23 * 60 * 60);
  });

  it('uses a 25-hour day when Pacific time falls back', () => {
    expect(unixAtBankMidnight('2026-11-01')).toBe(Date.parse('2026-11-01T07:00:00Z') / 1000);
    expect(unixAtBankMidnight('2026-11-02')).toBe(Date.parse('2026-11-02T08:00:00Z') / 1000);
    expect(unixAtBankMidnight('2026-11-02') - unixAtBankMidnight('2026-11-01')).toBe(25 * 60 * 60);
  });
});
