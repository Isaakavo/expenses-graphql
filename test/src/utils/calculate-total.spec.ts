import {
  calcualteTotalByMonth,
  calculateTotalByFortnight,
  totalsByCurrency,
} from '../../../src/utils/calculate-total.js';
import { Fortnight } from '../../../src/generated/graphql.js';

const local = (isoDate: string) => new Date(`${isoDate}T12:00:00`);

describe('calcualteTotalByMonth', () => {
  it('keeps the running total of each month, newest month first', () => {
    const totals = calcualteTotalByMonth([
      { paymentDate: local('2026-01-05'), total: 100 },
      { paymentDate: local('2026-01-20'), total: 50 },
      { paymentDate: local('2026-02-03'), total: 30 },
    ]);

    expect(totals).toEqual([
      { year: '2026', month: 'February', date: '2026-02-03', fortnight: false, total: 30 },
      { year: '2026', month: 'January', date: '2026-01-20', fortnight: false, total: 150 },
    ]);
  });

  it('uses payBefore when there is no paymentDate and starts over in a new year', () => {
    const totals = calcualteTotalByMonth([
      { payBefore: local('2025-12-10'), total: 70 },
      { payBefore: local('2026-12-01'), total: 5 },
    ]);

    expect(totals).toEqual([
      { year: '2026', month: 'December', date: '2026-12-01', fortnight: false, total: 5 },
      { year: '2025', month: 'December', date: '2025-12-10', fortnight: false, total: 70 },
    ]);
  });

  it('keeps the highest running total of a month when later amounts are negative', () => {
    const totals = calcualteTotalByMonth([
      { paymentDate: local('2026-03-01'), total: 80 },
      { paymentDate: local('2026-03-02'), total: -30 },
    ]);

    expect(totals).toEqual([
      { year: '2026', month: 'March', date: '2026-03-01', fortnight: false, total: 80 },
    ]);
  });

  it('returns nothing for an empty list', () => {
    expect(calcualteTotalByMonth([])).toEqual([]);
  });
});

describe('calculateTotalByFortnight', () => {
  it('totals each half of the month separately', () => {
    const totals = calculateTotalByFortnight([
      { paymentDate: local('2026-04-02'), total: 10 },
      { paymentDate: local('2026-04-15'), total: 20 },
      { paymentDate: local('2026-04-16'), total: 5 },
      { paymentDate: local('2026-04-30'), total: 7 },
    ]);

    expect(totals).toEqual([
      { year: '2026', month: 'April', date: '2026-04-30', fortnight: Fortnight.SECOND, total: 12 },
      { year: '2026', month: 'April', date: '2026-04-15', fortnight: Fortnight.FIRST, total: 30 },
    ]);
  });
});

describe('totalsByCurrency', () => {
  it('sums the picked amounts per currency', () => {
    const items = [
      { code: 'MXN', value: 10 },
      { code: 'USD', value: 2 },
      { code: 'MXN', value: 5.5 },
    ];

    expect(totalsByCurrency(items, (item) => ({ currency: item.code, amount: item.value }))).toEqual({
      MXN: 15.5,
      USD: 2,
    });
  });

  it('returns an empty record for no items', () => {
    expect(totalsByCurrency([], () => ({ currency: 'MXN', amount: 1 }))).toEqual({});
  });
});
