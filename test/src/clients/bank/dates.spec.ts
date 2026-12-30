import {
  bankCivilDate,
  syncRangeStart,
  transactionCivilDate,
  unixAtBankMidnight,
} from '../../../../src/clients/bank/dates.js';

describe('bankCivilDate', () => {
  it('uses the Los Angeles civil day across the UTC boundary', () => {
    // 2026-12-30 07:30 UTC is still 2026-12-29 in Los Angeles (UTC-8).
    expect(bankCivilDate(Date.parse('2026-12-30T07:30:00Z') / 1000)).toBe('2026-12-29');
    expect(bankCivilDate(Date.parse('2026-12-30T08:30:00Z') / 1000)).toBe('2026-12-30');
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

describe('unixAtBankMidnight', () => {
  it('returns midnight in Los Angeles', () => {
    expect(unixAtBankMidnight('2026-12-30')).toBe(Date.parse('2026-12-30T08:00:00Z') / 1000);
  });
});
