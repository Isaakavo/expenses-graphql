import { civilWindows } from '../../../../src/clients/simplefin/simplefin-dates.js';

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
    expect(civilWindows('2026-01-01', '2026-04-15')).toEqual([
      { startOn: '2026-01-01', endOnExclusive: '2026-03-27' },
      { startOn: '2026-03-27', endOnExclusive: '2026-04-15' },
    ]);
  });

  it('keeps an exact multiple of 85 days as whole windows', () => {
    expect(civilWindows('2026-01-01', '2026-06-20')).toEqual([
      { startOn: '2026-01-01', endOnExclusive: '2026-03-27' },
      { startOn: '2026-03-27', endOnExclusive: '2026-06-20' },
    ]);
  });

  it('counts calendar days across the spring DST change', () => {
    expect(civilWindows('2026-03-01', '2026-06-01')).toEqual([
      { startOn: '2026-03-01', endOnExclusive: '2026-05-25' },
      { startOn: '2026-05-25', endOnExclusive: '2026-06-01' },
    ]);
  });

  it('counts calendar days across the autumn DST change', () => {
    expect(civilWindows('2026-10-20', '2026-11-10')).toEqual([
      { startOn: '2026-10-20', endOnExclusive: '2026-11-10' },
    ]);
  });

  it('includes a leap day in the civil range', () => {
    expect(civilWindows('2028-02-01', '2028-03-01')).toEqual([
      { startOn: '2028-02-01', endOnExclusive: '2028-03-01' },
    ]);
  });
});
