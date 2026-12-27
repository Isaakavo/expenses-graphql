import { describe, it, expect, vi, beforeEach } from 'vitest';
import { sequelizeClient } from '../../../../src/database/client.js';
import { PeriodService } from '../../../../src/service/period-service.js';
import { registerPeriodTools } from '../../../../src/mcp/tools/period-tools.js';
import { connectTools, resultJson, resultText } from '../mcp-test-client.js';

const service = vi.hoisted(() => ({ getAllPeriods: vi.fn() }));

vi.mock('../../../../src/database/client.js', () => ({ sequelizeClient: { name: 'test-client' } }));
vi.mock('../../../../src/service/period-service.js', () => ({
  PeriodService: vi.fn(function () {
    return service;
  }),
}));

const userId = 'user-1';

beforeEach(() => {
  vi.clearAllMocks();
});

describe('list-periods', () => {
  it('lists the periods of the user with formatted dates', async () => {
    service.getAllPeriods.mockResolvedValue([
      {
        id: 'p1',
        userId,
        startDate: new Date('2026-01-01T00:00:00Z'),
        endDate: new Date('2026-01-15T00:00:00Z'),
        createdAt: new Date('2026-01-01T00:00:00Z'),
        updatedAt: new Date('2026-01-02T00:00:00Z'),
      },
    ]);
    const client = await connectTools((server) => registerPeriodTools(server, userId));

    const result = await client.callTool({ name: 'list-periods' });

    expect(PeriodService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(resultJson(result)).toEqual([
      {
        id: 'p1',
        userId,
        startDate: '01 January 2026',
        endDate: '15 January 2026',
        createdAt: '01 January',
        updatedAt: '02 January',
      },
    ]);
  });

  it('returns an error response when the service fails', async () => {
    service.getAllPeriods.mockRejectedValue(new Error('boom'));
    const client = await connectTools((server) => registerPeriodTools(server, userId));

    const result = await client.callTool({ name: 'list-periods' });

    expect(result.isError).toBe(true);
    expect(resultText(result)).toBe('Error: boom');
  });
});
