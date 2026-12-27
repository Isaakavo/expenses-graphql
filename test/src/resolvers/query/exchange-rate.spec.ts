import { GraphQLError } from 'graphql';
import { exchangeRateService } from '../../../../src/service/exchange-rate-service.js';
import { CurrencyCode } from '../../../../src/generated/graphql.js';
import { execute } from '../graphql-test-server.js';

vi.mock('../../../../src/logger.js', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));

const rate = (rateDate: string, value: number) => ({
  base: CurrencyCode.USD,
  quote: CurrencyCode.MXN,
  rateDate,
  rate: value,
  source: 'BANXICO_FIX',
  stale: false,
});

beforeEach(() => {
  vi.restoreAllMocks();
});

describe('latestExchangeRate query', () => {
  it('asks the service for today rate and returns the rate date as a UTC date', async () => {
    vi.spyOn(exchangeRateService, 'today').mockReturnValue('2026-12-27');
    const getRate = vi.spyOn(exchangeRateService, 'getRate').mockResolvedValue({ ...rate('2026-12-24', 17.25), stale: true });

    const result = await execute(
      'query Latest($base: CurrencyCode!, $quote: CurrencyCode!) { latestExchangeRate(base: $base, quote: $quote) { base quote rate rateDate source stale } }',
      { base: 'USD', quote: 'MXN' }
    );

    expect(getRate).toHaveBeenCalledWith('USD', 'MXN', '2026-12-27');
    expect(result.data).toEqual({
      latestExchangeRate: {
        base: 'USD',
        quote: 'MXN',
        rate: 17.25,
        rateDate: new Date('2026-12-24T00:00:00Z'),
        source: 'BANXICO_FIX',
        stale: true,
      },
    });
  });

  it('surfaces EXCHANGE_RATE_UNAVAILABLE from the service', async () => {
    vi.spyOn(exchangeRateService, 'today').mockReturnValue('2026-12-27');
    vi.spyOn(exchangeRateService, 'getRate').mockRejectedValue(
      new GraphQLError('No rate', { extensions: { code: 'EXCHANGE_RATE_UNAVAILABLE' } })
    );

    const result = await execute(
      'query Latest($base: CurrencyCode!, $quote: CurrencyCode!) { latestExchangeRate(base: $base, quote: $quote) { rate } }',
      { base: 'USD', quote: 'MXN' }
    );

    expect(result.errors?.[0]).toMatchObject({
      path: ['latestExchangeRate'],
      extensions: { code: 'EXCHANGE_RATE_UNAVAILABLE' },
    });
  });
});

describe('exchangeRates query', () => {
  it('passes the range as ISO days and returns every rate', async () => {
    const getRates = vi
      .spyOn(exchangeRateService, 'getRates')
      .mockResolvedValue([rate('2026-03-02', 17.1), rate('2026-03-03', 17.2)]);

    const result = await execute(
      `query Rates($base: CurrencyCode!, $quote: CurrencyCode!, $startDate: Date!, $endDate: Date!) {
        exchangeRates(base: $base, quote: $quote, startDate: $startDate, endDate: $endDate) { rate rateDate }
      }`,
      { base: 'USD', quote: 'MXN', startDate: '2026-03-02', endDate: '2026-03-03' }
    );

    expect(getRates).toHaveBeenCalledWith('USD', 'MXN', '2026-03-02', '2026-03-03');
    expect(result.data).toEqual({
      exchangeRates: [
        { rate: 17.1, rateDate: new Date('2026-03-02T00:00:00Z') },
        { rate: 17.2, rateDate: new Date('2026-03-03T00:00:00Z') },
      ],
    });
  });
});
