import { CurrencyCode } from '../../../src/generated/graphql.js';
import {
  applyRates,
  ConvertibleAmount,
  lacksRates,
  resolveRates,
} from '../../../src/service/currency-conversion.js';
import { ExchangeRateService } from '../../../src/service/exchange-rate-service.js';

const { MXN, USD } = CurrencyCode;

const item = (values: Partial<ConvertibleAmount>): ConvertibleAmount => ({
  key: 'a',
  amount: '100.00',
  currency: MXN,
  originalAmount: null,
  originalCurrency: null,
  date: '2026-12-10',
  target: USD,
  ...values,
});

const ratesFrom = (getConversionRate: ExchangeRateService['getConversionRate']) =>
  ({ getConversionRate }) as unknown as ExchangeRateService;

describe('currency conversion', () => {
  it('resolves each distinct rate once and keeps a failed one as null', async () => {
    const getConversionRate = vi.fn<ExchangeRateService['getConversionRate']>(async (_, __, date) => {
      if (date === '2026-12-11') {
        throw new Error('down');
      }
      return { rate: '0.0500000000', rateDate: date };
    });

    const rates = await resolveRates(ratesFrom(getConversionRate), [
      item({ key: 'a' }),
      item({ key: 'b' }),
      item({ key: 'c', date: '2026-12-11' }),
      item({ key: 'd', currency: USD }),
    ]);

    expect(getConversionRate).toHaveBeenCalledTimes(2);
    expect([...rates.values()]).toEqual([500000000n, null]);
  });

  it('applies resolved rates and needs none for the target currency or its original amount', () => {
    const items = [
      item({ key: 'a' }),
      item({ key: 'b', currency: USD, amount: '7.00' }),
      item({ key: 'c', originalCurrency: USD, originalAmount: '4.50' }),
      item({ key: 'd', date: '2026-12-11' }),
    ];
    const rates = new Map([
      ['MXN:USD:2026-12-10', 500000000n],
      ['MXN:USD:2026-12-11', null],
    ]);

    expect([...applyRates(items, rates)]).toEqual([
      ['a', 500n],
      ['b', 700n],
      ['c', 450n],
      ['d', null],
    ]);
  });

  it('tells when an amount needs a rate that was not resolved', () => {
    const rates = new Map([['MXN:USD:2026-12-10', null]]);

    expect(lacksRates([item({}), item({ currency: USD })], rates)).toBe(false);
    expect(lacksRates([item({ date: '2026-12-12' })], rates)).toBe(true);
  });
});
