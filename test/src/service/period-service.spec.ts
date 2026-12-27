import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Sequelize } from 'sequelize';
import { PeriodRepository } from '../../../src/repository/period-repository.js';
import { PeriodService } from '../../../src/service/period-service.js';

type PeriodRow = Awaited<ReturnType<PeriodRepository['getAllPeriods']>>[number];
type FoundPeriod = Awaited<ReturnType<PeriodRepository['getPeriodBy']>>;

const userId = 'test-user';
let service: PeriodService;
let mockRepo: Pick<PeriodRepository, 'getAllPeriods' | 'getPeriodBy'>;

const periodRow = {
  id: 'period-1',
  userId,
  type: 'FORTNIGHTLY',
  startDate: '2026-04-01',
  endDate: '2026-04-14',
  createdAt: '2026-04-01T00:00:00Z',
  updatedAt: '2026-04-02T00:00:00Z',
};

beforeEach(() => {
  mockRepo = { getAllPeriods: vi.fn(), getPeriodBy: vi.fn() };
  service = new PeriodService(userId, new Sequelize('sqlite::memory:', { logging: false }));
  Object.assign(service, { periodRepository: mockRepo });
});

describe('PeriodService', () => {
  it('adapts every period of the repository to a DTO', async () => {
    vi.mocked(mockRepo.getAllPeriods).mockResolvedValue([periodRow as unknown as PeriodRow]);

    const result = await service.getAllPeriods();

    expect(result).toEqual([
      {
        id: 'period-1',
        userId,
        type: null,
        startDate: '2026-04-01',
        endDate: '2026-04-14',
        createdAt: '2026-04-01T00:00:00Z',
        updatedAt: '2026-04-02T00:00:00Z',
      },
    ]);
  });

  it('looks a period up by date and id', async () => {
    const found = { id: 'period-1' } as FoundPeriod;
    vi.mocked(mockRepo.getPeriodBy).mockResolvedValue(found);
    const date = new Date('2026-04-05T00:00:00Z');

    await expect(service.getPeriodBy(date, 'period-1')).resolves.toBe(found);
    expect(mockRepo.getPeriodBy).toHaveBeenCalledWith({ date, id: 'period-1' });
  });
});
