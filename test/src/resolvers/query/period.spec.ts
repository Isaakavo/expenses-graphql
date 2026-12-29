import { PeriodService } from '../../../../src/service/period-service.js';
import { execute, sequelizeClient, userId } from '../graphql-test-server.js';
import { periodDto } from '../fixtures.js';

vi.mock('../../../../src/service/period-service.js');
vi.mock('../../../../src/logger.js', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));

const adaptedPeriod = {
  id: 'period-1',
  userId,
  startDate: '01 March 2026',
  endDate: '15 March 2026',
  createdAt: '01 March',
  updatedAt: '02 March',
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('periodsList query', () => {
  it('returns every period of the user with formatted dates', async () => {
    vi.mocked(PeriodService.prototype.getAllPeriods).mockResolvedValue([
      periodDto,
      { ...periodDto, id: 'period-2', startDate: '2026-03-16T00:00:00Z', endDate: '2026-03-31T00:00:00Z' },
    ]);

    const result = await execute('{ periodsList { id userId startDate endDate createdAt updatedAt } }');

    expect(PeriodService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(result.data).toEqual({
      periodsList: [
        adaptedPeriod,
        { ...adaptedPeriod, id: 'period-2', startDate: '16 March 2026', endDate: '31 March 2026' },
      ],
    });
  });
});

describe('period query', () => {
  it('looks the period up by start date and id', async () => {
    vi.mocked(PeriodService.prototype.getPeriodBy).mockResolvedValue(periodDto);

    const result = await execute(
      'query Period($input: FilterInput!) { period(input: $input) { id userId startDate endDate createdAt updatedAt } }',
      { input: { startDate: '2026-03-05', periodId: 'period-1' } }
    );

    expect(PeriodService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(PeriodService.prototype.getPeriodBy).toHaveBeenCalledWith(new Date('2026-03-05T00:00:00Z'), 'period-1');
    expect(result.data).toEqual({ period: adaptedPeriod });
  });

  it('returns null when the period does not exist', async () => {
    vi.mocked(PeriodService.prototype.getPeriodBy).mockResolvedValue(null);

    const result = await execute('query Period($input: FilterInput!) { period(input: $input) { id } }', {
      input: { periodId: 'missing' },
    });

    expect(result.errors).toBeUndefined();
    expect(result.data).toEqual({ period: null });
  });
});
