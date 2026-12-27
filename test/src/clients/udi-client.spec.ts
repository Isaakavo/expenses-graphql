const { get, create } = vi.hoisted(() => {
  const get = vi.fn();
  return { get, create: vi.fn(() => ({ get })) };
});

vi.mock('axios', () => ({ default: { create } }));

import { fetchTodayUdiValue } from '../../../src/clients/banxico/udi-client.js';

const createCalls = create.mock.calls.map((args) => [...args]);

const udiResponse = {
  bmx: { series: [{ datos: [{ fecha: '15/10/2026', dato: '8.512345' }] }] },
};

afterEach(() => vi.useRealTimers());

describe('fetchTodayUdiValue', () => {
  it('creates a Banxico client for the UDI series', () => {
    expect(createCalls).toEqual([
      [
        {
          baseURL: 'https://www.banxico.org.mx/SieAPIRest/service/v1/series//SP68257',
          timeout: 5000,
          headers: { 'Bmx-Token': process.env.BMX_TOKEN },
        },
      ],
    ]);
  });

  it('requests the value of the current UTC day and returns the response body', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-10-15T23:30:00-06:00'));
    get.mockResolvedValueOnce({ data: udiResponse });

    const result = await fetchTodayUdiValue();

    expect(get).toHaveBeenCalledExactlyOnceWith('/datos/2026-10-16/2026-10-16');
    expect(result).toBe(udiResponse);
  });

  it('propagates request failures', async () => {
    get.mockRejectedValueOnce(new Error('timeout'));

    await expect(fetchTodayUdiValue()).rejects.toThrow('timeout');
  });
});
