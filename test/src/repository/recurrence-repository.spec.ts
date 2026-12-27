import { Transaction } from 'sequelize';
import { FixedExpenseFrequency } from '../../../src/generated/graphql.js';
import { ExpenseRecurrence } from '../../../src/models/index.js';
import { RecurrenceRepository } from '../../../src/repository/recurrence-repository.js';
import { useSqliteModels } from './sqlite-test-db.js';

const userA = '11111111-1111-4111-8111-111111111111';
const userB = '22222222-2222-4222-8222-222222222222';

describe('RecurrenceRepository', () => {
  const db = useSqliteModels();
  const repoA = new RecurrenceRepository(userA);
  const repoB = new RecurrenceRepository(userB);

  const stored = async (id: string) => ExpenseRecurrence.findByPk(id);

  afterEach(() => vi.restoreAllMocks());

  it('creates a series for its user', async () => {
    const series = await repoA.create(FixedExpenseFrequency.MONTHLY, 500);

    expect(series.userId).toBe(userA);
    expect(series.frequency).toBe(FixedExpenseFrequency.MONTHLY);
    expect(Number((await stored(series.id)).plannedTotal)).toBe(500);
  });

  it('finds a series only for its owner', async () => {
    const series = await repoA.create(FixedExpenseFrequency.BIWEEKLY, null);

    await expect(repoA.findById(series.id)).resolves.toMatchObject({ id: series.id });
    await expect(repoB.findById(series.id)).resolves.toBeNull();
  });

  it('locks the row for update only when asked to', async () => {
    const findOne = vi.spyOn(ExpenseRecurrence, 'findOne');
    const series = await repoA.create(FixedExpenseFrequency.MONTHLY, null);

    await db().transaction(async (transaction) => {
      await repoA.findById(series.id, { transaction, lock: true });
      await repoA.findById(series.id, { transaction });
    });

    expect(findOne.mock.calls[0][0]).toMatchObject({
      where: { id: series.id, userId: userA },
      lock: Transaction.LOCK.UPDATE,
    });
    expect(findOne.mock.calls[1][0].lock).toBeUndefined();
  });

  it('clears the planned total only of its own series', async () => {
    const series = await repoA.create(FixedExpenseFrequency.MONTHLY, 500);

    await repoB.clearPlannedTotal(series.id);
    expect(Number((await stored(series.id)).plannedTotal)).toBe(500);

    await repoA.clearPlannedTotal(series.id);
    expect((await stored(series.id)).plannedTotal).toBeNull();
  });

  it('changes the frequency only of its own series', async () => {
    const series = await repoA.create(FixedExpenseFrequency.MONTHLY, null);

    await repoB.updateFrequency(series.id, FixedExpenseFrequency.BIWEEKLY);
    expect((await stored(series.id)).frequency).toBe(FixedExpenseFrequency.MONTHLY);

    await repoA.updateFrequency(series.id, FixedExpenseFrequency.BIWEEKLY);
    expect((await stored(series.id)).frequency).toBe(FixedExpenseFrequency.BIWEEKLY);
  });

  it('deletes only its own series', async () => {
    const series = await repoA.create(FixedExpenseFrequency.MONTHLY, null);

    await repoB.delete(series.id);
    expect(await stored(series.id)).not.toBeNull();

    await repoA.delete(series.id);
    expect(await stored(series.id)).toBeNull();
  });
});
