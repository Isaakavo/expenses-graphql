import { CurrencyCode } from '../../../src/generated/graphql.js';
import { logger } from '../../../src/logger.js';
import { Category, Expense, Income, SubCategory } from '../../../src/models/index.js';
import { CategorySettings } from '../../../src/models/category-settings.js';
import { IncomeCategoryAllocation } from '../../../src/models/income-category-allocation.js';
import { IncomeRepository } from '../../../src/repository/income-repository.js';
import { postgresUrl, usePostgresModels } from './postgres-test-db.js';

vi.mock('../../../src/logger.js', () => ({
  logger: { info: vi.fn(), error: vi.fn() },
}));

const userA = '11111111-1111-4111-8111-111111111111';
const userB = '22222222-2222-4222-8222-222222222222';
const { MXN, USD } = CurrencyCode;

const day = (date: string) => new Date(`${date}T00:00:00Z`);

describe.skipIf(!postgresUrl)('IncomeRepository on Postgres', () => {
  const db = usePostgresModels('income_repository_test');
  let repoA: IncomeRepository;
  let repoB: IncomeRepository;

  const income = (repo: IncomeRepository, paymentDate: string, total = 1000, currency = MXN) =>
    repo.createIncome({ userId: repo.userId, total, currency, paymentDate: day(paymentDate) });

  beforeEach(() => {
    repoA = new IncomeRepository(userA, db());
    repoB = new IncomeRepository(userB, db());
    vi.mocked(logger.info).mockClear();
  });

  describe('getAllIncomes', () => {
    it('returns the incomes of the user with their period, newest first', async () => {
      const october = await income(repoA, '2026-10-01');
      const november = await income(repoA, '2026-11-01');
      await income(repoB, '2026-12-01');

      const incomes = await repoA.getAllIncomes();

      expect(incomes.map((row) => row.id)).toEqual([november.id, october.id]);
      expect(incomes[0].period.id).toBe(november.periodId);
    });
  });

  describe('getIncomeByPeriod', () => {
    it('filters by period id within the user', async () => {
      const october = await income(repoA, '2026-10-01');
      await income(repoA, '2026-11-01');

      const incomes = await repoA.getIncomeByPeriod(october.periodId);

      expect(incomes.map((row) => row.id)).toEqual([october.id]);
      await expect(repoB.getIncomeByPeriod(october.periodId)).resolves.toEqual([]);
    });

    it('filters by payment date range when there is no period id', async () => {
      await income(repoA, '2026-09-01');
      const october = await income(repoA, '2026-10-01');
      const lateOctober = await income(repoA, '2026-10-20');

      const incomes = await repoA.getIncomeByPeriod(undefined, day('2026-09-30'), day('2026-10-31'));

      expect(incomes.map((row) => row.id)).toEqual([lateOctober.id, october.id]);
    });

    it('returns every income of the user without a full range', async () => {
      await income(repoA, '2026-09-01');
      await income(repoA, '2026-10-01');
      await income(repoB, '2026-10-01');

      await expect(repoA.getIncomeByPeriod(undefined, day('2026-09-30'))).resolves.toHaveLength(2);
    });
  });

  describe('getIncomeByMonth', () => {
    it('groups the incomes of the user by month with formatted totals', async () => {
      await income(repoA, '2026-10-01', 1000);
      await income(repoA, '2026-10-20', 250.5);
      await income(repoA, '2026-11-03', 99);
      await income(repoB, '2026-10-05', 7777);

      const months = await repoA.getIncomeByMonth();

      expect(months.map(({ month, year, total }) => ({ month, year, total }))).toEqual([
        { month: 'November', year: '2026', total: '$99.00' },
        { month: 'October', year: '2026', total: '$1,250.50' },
      ]);
      expect(months[1].incomes.map((row) => [row.total, row.paymentDate.date])).toEqual([
        ['$250.50', '20 October'],
        ['$1,000.00', '01 October'],
      ]);
      expect(months[1].incomes[0].userId).toBe(userA);
      expect(months[1].incomes[0].period.startDate).toBe('15 October 2026');
      expect(logger.info).toHaveBeenCalledWith('returning 2 incomes');
    });
  });

  describe('getIncomeSumCategoryById', () => {
    it('returns the allocations of the income of the user', async () => {
      const category = await Category.create({ userId: null, name: 'Food' });
      await CategorySettings.create({ userId: userA, categoryId: category.id, percentage: 0.25 });
      const created = await income(repoA, '2026-10-01', 2000);

      const allocations = await repoA.getIncomeSumCategoryById(created.id);

      expect(allocations).toHaveLength(1);
      expect(allocations[0].category.name).toBe('Food');
      expect(allocations[0].income.id).toBe(created.id);
      expect(Number(allocations[0].amountAllocated)).toBe(500);
      await expect(repoB.getIncomeSumCategoryById(created.id)).resolves.toEqual([]);
    });
  });

  describe('createIncome', () => {
    it('saves the income for the repository user, whatever the input says', async () => {
      const created = await repoA.createIncome({ userId: userB, total: 1000, currency: MXN, paymentDate: day('2026-10-01') });

      expect((await Income.findByPk(created.id)).userId).toBe(userA);
    });

    it('updates an allocation whose amount no longer matches the income total', async () => {
      const category = await Category.create({ userId: null, name: 'Food' });
      await CategorySettings.create({ userId: userA, categoryId: category.id, percentage: 0.25 });
      const created = await income(repoA, '2026-10-01', 2000);
      await IncomeCategoryAllocation.update({ amountAllocated: 1 }, { where: { incomeId: created.id } });

      await income(repoA, '2026-10-01', 2000);

      const [allocation] = await IncomeCategoryAllocation.findAll({ where: { incomeId: created.id } });
      expect(Number(allocation.amountAllocated)).toBe(500);
      expect(logger.info).toHaveBeenCalledWith(
        'Income already exists for user 11111111-1111-4111-8111-111111111111 on date ' + day('2026-10-01')
      );
    });
  });

  describe('updateIncome', () => {
    it('throws when the income does not belong to the user and leaves it unchanged', async () => {
      const created = await income(repoA, '2026-10-01', 1000);

      await expect(repoB.updateIncome({ id: created.id, total: 1 })).rejects.toThrow(
        `Income with id ${created.id} not found for user ${userB}`
      );
      expect((await Income.findByPk(created.id)).total).toBe(1000);
    });

    it('updates the total in place without relabeling when period and currency stay', async () => {
      const created = await income(repoA, '2026-10-01', 1000, USD);
      const update = vi.spyOn(Income, 'update');

      const updated = await repoA.updateIncome({ id: created.id, total: 2000 });

      expect(updated).toMatchObject({ id: created.id, total: 2000, currency: USD });
      expect(update).toHaveBeenCalledTimes(1);
      expect(update.mock.calls[0][1].where).toEqual({ id: created.id, userId: userA });
      update.mockRestore();
    });

    it('moves the income to another period and relabels that period to its currency', async () => {
      const october = await income(repoA, '2026-10-01', 1000, USD);
      const november = await income(repoA, '2026-11-01', 500, MXN);
      const category = await Category.create({ userId: null, name: 'Home' });
      const sub = await SubCategory.create({ userId: null, categoryId: category.id, name: 'Rent' });
      await Expense.create({
        userId: userA,
        concept: 'rent',
        total: 10,
        payBefore: day('2026-11-02'),
        subCategoryId: sub.id,
        periodId: november.periodId,
        currency: MXN,
      });

      const updated = await repoA.updateIncome({ id: october.id, periodId: november.periodId });

      expect(updated.id).toBe(october.id);
      expect(updated.period.id).toBe(november.periodId);
      expect(updated.currency).toBe(USD);
      expect((await Expense.findOne({ where: { periodId: november.periodId } })).currency).toBe(USD);
      expect((await Income.findByPk(november.id)).currency).toBe(USD);
    });
  });

  describe('deleteIncomeById', () => {
    it('deletes only the income of the user', async () => {
      const created = await income(repoA, '2026-10-01');

      await expect(repoB.deleteIncomeById(created.id)).rejects.toThrow(
        `Income with id ${created.id} not found for user ${userB}`
      );
      expect(await Income.findByPk(created.id)).not.toBeNull();

      await expect(repoA.deleteIncomeById(created.id)).resolves.toBe(true);
      expect(await Income.findByPk(created.id)).toBeNull();
      expect(logger.info).toHaveBeenCalledWith(`Deleted income with id ${created.id} for user ${userA}`);
    });
  });

  describe('getIncomeByPK', () => {
    it('returns the income of the user with its period', async () => {
      const created = await income(repoA, '2026-10-01', 1000);

      await expect(repoA.getIncomeByPK(created.id)).resolves.toMatchObject({
        id: created.id,
        userId: userA,
        total: 1000,
        period: { id: created.periodId },
      });
    });

    it('throws for the income of another user', async () => {
      const created = await income(repoA, '2026-10-01');

      await expect(repoB.getIncomeByPK(created.id)).rejects.toThrow(
        `Income with id ${created.id} not found for user ${userB}`
      );
    });
  });
});
