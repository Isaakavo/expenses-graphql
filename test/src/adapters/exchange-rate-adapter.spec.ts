import { adaptExchangeRate } from '../../../src/adapters/exchange-rate-adapter.js';
import { CurrencyCode } from '../../../src/generated/graphql.js';

describe('adaptExchangeRate', () => {
  it('keeps the rate fields and parses the rate date as UTC midnight', () => {
    expect(
      adaptExchangeRate({
        base: CurrencyCode.USD,
        quote: CurrencyCode.MXN,
        rateDate: '2026-10-09',
        rate: 18.4,
        source: 'BANXICO_FIX',
        stale: true,
      })
    ).toEqual({
      base: CurrencyCode.USD,
      quote: CurrencyCode.MXN,
      rateDate: new Date('2026-10-09T00:00:00.000Z'),
      rate: 18.4,
      source: 'BANXICO_FIX',
      stale: true,
    });
  });
});
