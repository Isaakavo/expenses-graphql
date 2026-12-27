vi.mock('../../../src/logger.js', () => ({
  logger: { info: vi.fn(), error: vi.fn() },
}));

import { adaptPeriod, adaptPeriodDTO } from '../../../src/adapters/period-adapter.js';
import { logger } from '../../../src/logger.js';
import { periodDto } from './adapter-fixtures.js';

describe('adaptPeriod', () => {
  it('formats the dates in UTC', () => {
    expect(
      adaptPeriod(periodDto({ endDate: '2026-10-15T23:30:00.000Z', updatedAt: '2026-10-02T05:00:00.000Z' }))
    ).toEqual({
      id: 'period-1',
      userId: 'user-1',
      startDate: '01 October 2026',
      endDate: '15 October 2026',
      createdAt: '30 September',
      updatedAt: '02 October',
    });
  });
});

describe('adaptPeriodDTO', () => {
  it('maps a period row without a type', () => {
    expect(adaptPeriodDTO({ ...periodDto(), type: 'MONTHLY', extra: true })).toEqual(periodDto());
  });

  it('logs and returns null for a missing row', () => {
    expect(adaptPeriodDTO(null)).toBeNull();
    expect(logger.error).toHaveBeenCalledWith(
      expect.stringMatching(/^Error adapting Period to PeriodDTO: Cannot read properties of null/)
    );
  });
});
