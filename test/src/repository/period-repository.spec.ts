import { Sequelize } from 'sequelize';
import { initPeriodsModel } from 'models/periods.js';
import { Period } from 'models/periods';
import { PeriodRepository } from 'repository/period-repository.js';

let sequelize: Sequelize;
let periodRepository: PeriodRepository;

beforeEach(async () => {
  sequelize = new Sequelize('sqlite::memory:', { logging: false });
  initPeriodsModel(sequelize);
  await sequelize.sync({ force: true });
  periodRepository = new PeriodRepository('123', sequelize);
});

describe('Period Model', () => {
  it('Inserts a new period if not exists', async () => {
    const period = await periodRepository.createPeriod(new Date('2025-08-08'));
    expect(period).toBeDefined();
    expect(period.startDate.toISOString()).toBe('2025-08-08T00:00:00.000Z');
    expect(period.endDate.toISOString()).toBe('2025-08-21T00:00:00.000Z');
    const count = await Period.count();
    expect(count).toBe(1);
  });

  it('Inserts new periods with correct fortnightly dates', async () => {
    const period2 = await periodRepository.createPeriod(new Date('2025-07-25'));
    expect(period2).toBeDefined();
    expect(period2.startDate.toISOString()).toBe('2025-07-25T00:00:00.000Z');
    expect(period2.endDate.toISOString()).toBe('2025-08-07T00:00:00.000Z');

    const period = await periodRepository.createPeriod(new Date('2025-08-08'));
    expect(period).toBeDefined();
    expect(period.startDate.toISOString()).toBe('2025-08-08T00:00:00.000Z');
    expect(period.endDate.toISOString()).toBe('2025-08-21T00:00:00.000Z');

    const count = await Period.count();
    expect(count).toBe(2);
  });

  it('Returns the existing period when the date falls inside it', async () => {
    const original = await periodRepository.createPeriod(new Date('2025-08-08'));
    const sameRange = await periodRepository.createPeriod(new Date('2025-08-09'));

    expect(sameRange.id).toBe(original.id);
    expect(sameRange.startDate.toISOString()).toBe('2025-08-08T00:00:00.000Z');
    expect(sameRange.endDate.toISOString()).toBe('2025-08-21T00:00:00.000Z');
    expect(await Period.count()).toBe(1);
  });

  it('Fills the gap up to the new date with consecutive fortnightly periods', async () => {
    await periodRepository.createPeriod(new Date('2025-08-08'));
    const latest = await periodRepository.createPeriod(new Date('2025-09-08'));

    expect(latest.startDate.toISOString()).toBe('2025-09-05T00:00:00.000Z');
    expect(latest.endDate.toISOString()).toBe('2025-09-18T00:00:00.000Z');

    const periods = await Period.findAll({ order: [['startDate', 'ASC']] });
    expect(
      periods.map((p) => [p.startDate.toISOString(), p.endDate.toISOString()])
    ).toEqual([
      ['2025-08-08T00:00:00.000Z', '2025-08-21T00:00:00.000Z'],
      ['2025-08-22T00:00:00.000Z', '2025-09-04T00:00:00.000Z'],
      ['2025-09-05T00:00:00.000Z', '2025-09-18T00:00:00.000Z'],
    ]);
  });

  it('If a record is removed', async () => {
    const period1 = await periodRepository.createPeriod(
      new Date('2025-08-08'),
    );
    const period2 = await periodRepository.createPeriod(
      new Date('2025-09-08'),
    );
    await period1.destroy();
    const periods = await Period.findAll();
    expect(periods.length).toBe(2);
    expect(periods.map((p) => p.id)).not.toContain(period1.id);
    expect(periods.map((p) => p.id)).toContain(period2.id);
  });

  it('Creates the correct period for a date before the first period instead of returning the first one', async () => {
    const first = await periodRepository.createPeriod(new Date('2025-08-08'));
    const earlier = await periodRepository.createPeriod(new Date('2025-08-01'));

    expect(earlier.id).not.toBe(first.id);
    expect(earlier.startDate.toISOString()).toBe('2025-08-01T00:00:00.000Z');
    expect(earlier.endDate.toISOString()).toBe('2025-08-07T00:00:00.000Z');
    expect(await Period.count()).toBe(2);
  });

  it('Creates a full 14-day period before the first one when there is room', async () => {
    await periodRepository.createPeriod(new Date('2025-08-08'));
    const earlier = await periodRepository.createPeriod(new Date('2025-07-10'));

    expect(earlier.startDate.toISOString()).toBe('2025-07-10T00:00:00.000Z');
    expect(earlier.endDate.toISOString()).toBe('2025-07-23T00:00:00.000Z');
  });

  describe('getPeriodBy', () => {
    it('Finds the period at any time of its last day', async () => {
      const period = await periodRepository.createPeriod(new Date('2026-10-30'));

      const found = await periodRepository.getPeriodBy({
        date: new Date('2026-11-12T21:31:00.000Z'),
      });

      expect(found?.id).toBe(period.id);
    });

    it('Finds the next period on its first day', async () => {
      await periodRepository.createPeriod(new Date('2026-10-30'));
      const next = await periodRepository.createPeriod(new Date('2026-11-13'));

      const found = await periodRepository.getPeriodBy({
        date: new Date('2026-11-13T00:00:00.000Z'),
      });

      expect(found?.id).toBe(next.id);
    });

    it('Returns null for a date after the last period', async () => {
      await periodRepository.createPeriod(new Date('2026-10-30'));

      const found = await periodRepository.getPeriodBy({
        date: new Date('2026-11-13T06:00:00.000Z'),
      });

      expect(found).toBeNull();
    });
  });
});

describe('user scoping', () => {
  it('lists only the periods of the user, newest first', async () => {
    const first = await periodRepository.createPeriod(new Date('2026-10-01'));
    const second = await periodRepository.createPeriod(new Date('2026-10-15'));
    await new PeriodRepository('456', sequelize).createPeriod(new Date('2026-11-01'));

    const periods = await periodRepository.getAllPeriods();

    expect(periods.map((period) => period.id)).toEqual([second.id, first.id]);
  });

  it('finds a period by id only for its owner', async () => {
    const period = await periodRepository.createPeriod(new Date('2026-10-01'));

    await expect(periodRepository.getPeriodBy({ id: period.id })).resolves.toMatchObject({
      id: period.id,
    });
    await expect(new PeriodRepository('456', sequelize).getPeriodBy({ id: period.id })).resolves.toBeNull();
  });

  it('combines the id with the date', async () => {
    const period = await periodRepository.createPeriod(new Date('2026-10-01'));

    await expect(
      periodRepository.getPeriodBy({ id: period.id, date: new Date('2026-10-05T12:00:00Z') })
    ).resolves.toMatchObject({ id: period.id });
    await expect(
      periodRepository.getPeriodBy({ id: period.id, date: new Date('2026-12-01T12:00:00Z') })
    ).resolves.toBeNull();
  });

  it('creates periods only from the history of the user', async () => {
    const other = new PeriodRepository('456', sequelize);
    await other.createPeriod(new Date('2026-10-01'));

    const created = await periodRepository.createPeriod(new Date('2026-10-05'));

    expect(created.userId).toBe('123');
    expect(created.startDate).toEqual(new Date('2026-10-05T00:00:00.000Z'));
    expect(await Period.count({ where: { userId: '123' } })).toBe(1);
  });
});

describe('createPeriod when a period appears while filling a gap', () => {
  afterEach(() => vi.restoreAllMocks());

  it('reuses a period that already covers the start of the next slot', async () => {
    const concurrent = Period.build({
      id: '99999999-9999-4999-8999-999999999999',
      userId: '123',
      type: 'FORTNIGHTLY',
      startDate: new Date('2026-10-15T00:00:00.000Z'),
      endDate: new Date('2026-10-28T00:00:00.000Z'),
    });
    const latestBefore = Period.build({
      userId: '123',
      type: 'FORTNIGHTLY',
      startDate: new Date('2026-10-01T00:00:00.000Z'),
      endDate: new Date('2026-10-14T00:00:00.000Z'),
    });
    const findOne = vi
      .spyOn(Period, 'findOne')
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(latestBefore)
      .mockResolvedValueOnce(concurrent);
    const create = vi.spyOn(Period, 'create');

    const result = await periodRepository.createPeriod(new Date('2026-10-20'));

    expect(result).toBe(concurrent);
    expect(create).not.toHaveBeenCalled();
    expect(findOne).toHaveBeenCalledTimes(3);
    expect(findOne.mock.calls[2][0].where).toMatchObject({ userId: '123', type: 'FORTNIGHTLY' });
  });
});
