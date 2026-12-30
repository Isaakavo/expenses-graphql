import {
  accountWindows,
  civilWindows,
} from '../../../../src/clients/simplefin/simplefin-dates.js';
import { unixAtBankMidnight } from '../../../../src/clients/bank/dates.js';

describe('accountWindows', () => {
  it('returns no window when the range is empty', () => {
    expect(accountWindows(100, 100)).toEqual([]);
  });

  it('splits a long range into 85-day windows with an exclusive end', () => {
    const start = unixAtBankMidnight('2026-01-01');
    const end = unixAtBankMidnight('2026-04-15');
    const windows = accountWindows(start, end);
    expect(windows.length).toBeGreaterThan(1);
    expect(windows[0].startDate).toBe(start);
    expect(windows[windows.length - 1].endDate).toBe(end);
    expect(windows[0].endDate - windows[0].startDate).toBe(85 * 24 * 60 * 60);
    expect(windows[1].startDate).toBe(windows[0].endDate);
  });
});

describe('civilWindows', () => {
  it('returns no window when the range is empty', () => {
    expect(civilWindows('2026-01-10', '2026-01-10')).toEqual([]);
    expect(civilWindows('2026-01-11', '2026-01-10')).toEqual([]);
  });

  it('keeps a short range in one window', () => {
    expect(civilWindows('2026-01-01', '2026-01-20')).toEqual([
      { startOn: '2026-01-01', endOnExclusive: '2026-01-20' },
    ]);
  });

  it('splits a long range into 85-day civil windows', () => {
    const windows = civilWindows('2026-01-01', '2026-04-15');
    expect(windows.length).toBeGreaterThan(1);
    expect(windows[0]).toEqual({ startOn: '2026-01-01', endOnExclusive: '2026-03-27' });
    expect(windows[windows.length - 1].endOnExclusive).toBe('2026-04-15');
    expect(windows[1].startOn).toBe(windows[0].endOnExclusive);
  });
});
