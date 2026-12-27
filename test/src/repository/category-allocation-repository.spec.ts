import { Category, Income } from '../../../src/models/index.js';
import { IncomeCategoryAllocation } from '../../../src/models/income-category-allocation.js';
import { Period } from '../../../src/models/periods.js';
import { CategoryAllocationRepository } from '../../../src/repository/category-allocation-repository.js';
import { logger } from '../../../src/logger.js';
import { postgresUrl, usePostgresModels } from './postgres-test-db.js';

vi.mock('../../../src/logger.js', () => ({
  logger: { info: vi.fn(), error: vi.fn() },
}));

const userA = '11111111-1111-4111-8111-111111111111';
const userB = '22222222-2222-4222-8222-222222222222';
const sharedCategoryId = '33333333-3333-4333-8333-333333333333';
const otherUserCategoryId = '44444444-4444-4444-8444-444444444444';

describe.skipIf(!postgresUrl)('CategoryAllocationRepository on Postgres', () => {
  const db = usePostgresModels('category_allocation_repository_test');
  let repoA: CategoryAllocationRepository;
  let repoB: CategoryAllocationRepository;
  let incomeId: string;

  const newIncome = async (userId: string) => {
    const period = await Period.create({
      userId,
      type: 'FORTNIGHTLY',
      startDate: new Date('2026-10-01T00:00:00Z'),
      endDate: new Date('2026-10-15T00:00:00Z'),
    });
    return Income.create({
      userId,
      total: 10000,
      paymentDate: new Date('2026-10-01T00:00:00Z'),
      periodId: period.id,
    });
  };

  const newAllocation = (userId: string, income: string, categoryId: string, percentage = 0.3) =>
    IncomeCategoryAllocation.create({
      userId,
      incomeId: income,
      categoryId,
      percentage,
      amountAllocated: 10000 * percentage,
    });

  beforeEach(async () => {
    await Category.bulkCreate([
      { id: sharedCategoryId, userId: null, name: 'Food' },
      { id: otherUserCategoryId, userId: userB, name: 'Secret' },
    ]);
    incomeId = (await newIncome(userA)).id;
    repoA = new CategoryAllocationRepository(userA, db());
    repoB = new CategoryAllocationRepository(userB, db());
    vi.mocked(logger.info).mockClear();
  });

  afterEach(() => vi.restoreAllMocks());

  describe('getCategoryAllocation', () => {
    it('returns the allocations of the income with category and income', async () => {
      const allocation = await newAllocation(userA, incomeId, sharedCategoryId);

      const allocations = await repoA.getCategoryAllocation(incomeId);

      expect(allocations).toHaveLength(1);
      expect(allocations[0]).toMatchObject({
        id: allocation.id,
        category: { id: sharedCategoryId, name: 'Food' },
        income: { id: incomeId, userId: userA, total: 10000 },
      });
      expect(Number(allocations[0].percentage)).toBe(0.3);
      expect(Number(allocations[0].amountAllocated)).toBe(3000);
    });

    it('returns nothing for the income of another user', async () => {
      await newAllocation(userA, incomeId, sharedCategoryId);

      await expect(repoB.getCategoryAllocation(incomeId)).resolves.toEqual([]);
    });

    it('skips allocations to a category owned by another user', async () => {
      await newAllocation(userA, incomeId, otherUserCategoryId);

      await expect(repoA.getCategoryAllocation(incomeId)).resolves.toEqual([]);
    });
  });

  describe('updateCategoryAllocation', () => {
    it('updates its own allocation and returns it with its relations', async () => {
      const allocation = await newAllocation(userA, incomeId, sharedCategoryId);

      const updated = await repoA.updateCategoryAllocation(allocation.id, 0.5, 5000);

      expect(updated).toMatchObject({
        id: allocation.id,
        category: { id: sharedCategoryId },
        income: { id: incomeId },
      });
      expect(Number(updated.percentage)).toBe(0.5);
      expect(Number(updated.amountAllocated)).toBe(5000);
      expect(logger.info).toHaveBeenCalledWith(
        `Updated income category allocation id ${allocation.id} for user ${userA}`
      );
    });

    it('runs the update and the read inside the given transaction', async () => {
      const allocation = await newAllocation(userA, incomeId, sharedCategoryId);
      const update = vi.spyOn(IncomeCategoryAllocation, 'update');
      const findOne = vi.spyOn(IncomeCategoryAllocation, 'findOne');

      await db().transaction(async (transaction) => {
        await repoA.updateCategoryAllocation(allocation.id, 0.4, 4000, { transaction });

        expect(update.mock.calls[0][1]).toMatchObject({
          where: { userId: userA, id: allocation.id },
          transaction,
        });
        expect(findOne.mock.calls[0][0]).toMatchObject({
          where: { id: allocation.id, userId: userA },
          transaction,
        });
      });
    });

    it('does not update the allocation of another user', async () => {
      const allocation = await newAllocation(userA, incomeId, sharedCategoryId);

      await expect(repoB.updateCategoryAllocation(allocation.id, 0.9, 9000)).rejects.toThrow(
        'Income category allocation id not found'
      );
      expect(Number((await IncomeCategoryAllocation.findByPk(allocation.id)).amountAllocated)).toBe(
        3000
      );
    });
  });

  describe('getCategoryAllocationByPk', () => {
    it('returns its own allocation', async () => {
      const allocation = await newAllocation(userA, incomeId, sharedCategoryId);

      await expect(repoA.getCategoryAllocationByPk(allocation.id)).resolves.toMatchObject({
        id: allocation.id,
        income: { id: incomeId },
      });
    });

    it('fails for the allocation of another user', async () => {
      const allocation = await newAllocation(userA, incomeId, sharedCategoryId);

      await expect(repoB.getCategoryAllocationByPk(allocation.id)).rejects.toThrow(TypeError);
    });
  });
});
