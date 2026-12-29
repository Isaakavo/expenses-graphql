import { describe, it, expect, vi, beforeEach } from 'vitest';
import { CurrencyCode } from '../../../../src/generated/graphql.js';
import { exchangeRateService } from '../../../../src/service/exchange-rate-service.js';
import { registerExchangeRateTools } from '../../../../src/mcp/tools/exchange-rate-tools.js';
import { connectTools, resultJson, resultText } from '../mcp-test-client.js';

vi.mock('../../../../src/service/exchange-rate-service.js', () => ({
  exchangeRateService: { getRate: vi.fn(), today: vi.fn() },
}));

const getRate = vi.mocked(exchangeRateService.getRate);
const today = vi.mocked(exchangeRateService.today);
const rate = {
  base: CurrencyCode.USD,
  quote: CurrencyCode.MXN,
  rateDate: '2026-03-06',
  rate: 17.1234,
  source: 'BANXICO_FIX',
  stale: false,
};

const connect = () => connectTools((server) => registerExchangeRateTools(server));

beforeEach(() => {
  vi.clearAllMocks();
  today.mockReturnValue('2026-03-10');
});

describe('get-exchange-rate', () => {
  it('returns the rate for the requested date', async () => {
    getRate.mockResolvedValue(rate);
    const client = await connect();

    const result = await client.callTool({
      name: 'get-exchange-rate',
      arguments: { base: 'USD', quote: 'MXN', date: '2026-03-08' },
    });

    expect(getRate).toHaveBeenCalledWith(CurrencyCode.USD, CurrencyCode.MXN, '2026-03-08');
    expect(today).not.toHaveBeenCalled();
    expect(resultJson(result)).toEqual(rate);
  });

  it('uses today when no date is given', async () => {
    getRate.mockResolvedValue(rate);
    const client = await connect();

    await client.callTool({ name: 'get-exchange-rate', arguments: { base: 'USD', quote: 'MXN' } });

    expect(getRate).toHaveBeenCalledWith(CurrencyCode.USD, CurrencyCode.MXN, '2026-03-10');
  });

  it('rejects a date that is not in ISO format without calling the service', async () => {
    const client = await connect();

    const result = await client.callTool({
      name: 'get-exchange-rate',
      arguments: { base: 'USD', quote: 'MXN', date: '08/03/2026' },
    });

    expect(result.isError).toBe(true);
    expect(resultText(result)).toContain('Not a valid calendar date');
    expect(resultText(result)).not.toContain('Invalid time value');
    expect(getRate).not.toHaveBeenCalled();
  });

  it('rejects a calendar date that does not exist without calling the service', async () => {
    const client = await connect();

    const result = await client.callTool({
      name: 'get-exchange-rate',
      arguments: { base: 'USD', quote: 'MXN', date: '2026-02-30' },
    });

    expect(result.isError).toBe(true);
    expect(resultText(result)).toContain('Input validation error');
    expect(resultText(result)).toContain('Not a valid calendar date');
    expect(getRate).not.toHaveBeenCalled();
  });

  it('rejects an unknown currency', async () => {
    const client = await connect();

    const result = await client.callTool({
      name: 'get-exchange-rate',
      arguments: { base: 'XYZ', quote: 'MXN' },
    });

    expect(result.isError).toBe(true);
    expect(getRate).not.toHaveBeenCalled();
  });

  it('returns an error response when the rate is unavailable', async () => {
    getRate.mockRejectedValue(new Error('No exchange rate available'));
    const client = await connect();

    const result = await client.callTool({
      name: 'get-exchange-rate',
      arguments: { base: 'USD', quote: 'MXN', date: '2026-03-08' },
    });

    expect(result.isError).toBe(true);
    expect(resultText(result)).toBe('Error: No exchange rate available');
  });
});
