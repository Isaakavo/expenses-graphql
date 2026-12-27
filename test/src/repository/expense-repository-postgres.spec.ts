import { Transaction } from 'sequelize';
import { CurrencyCode, FixedExpenseFrequency } from '../../../src/generated/graphql.js';
import { logger } from '../../../src/logger.js';
import { Card, Category, Expense, ExpenseRecurrence, SubCategory } from '../../../src/models/index.js';
import { ExpenseRepository } from '../../../src/repository/expense-repository.js';
import { postgresUrl, usePostgresModels } from './postgres-test-db.js';

vi.mock('../../../src/logger.js', () => ({
  logger: { info: vi.fn(), error: vi.fn() },
}));

const userA = '11111111-1111-4111-8111-111111111111';
const userB = '22222222-2222-4222-8222-222222222222';
const periodA = '44444444-4444-4444-8444-444444444444';
const periodB = '55555555-5555-4555-8555-555555555555';

const day = (date: string, time = '00:00:00') => new Date(`${date}T${time}Z`);

describe.skipIf(!postgresUrl)('ExpenseRepository on Postgres', () => {
  const db = usePostgresModels('expense_repository_test');
  let repoA: ExpenseRepository;
  let repoB: ExpenseRepository;
  let rentId: string;
  let foodId: string;
  let cardId: string;

  const expense = (values: Partial<Expense> & { concept: string }) =>
    Expense.create({
      userId: userA,
      total: 10,
      payBefore: day('2026-10-05'),
      subCategoryId: rentId,
      periodId: periodA,
      currency: CurrencyCode.MXN,
      ...values,
    });

  const concepts = (expenses: { concept: string }[]) => expenses.map((row) => row.concept);

  beforeEach(async () => {
    await db().query('ALTER TABLE expenses DROP CONSTRAINT IF EXISTS expenses_period_id_fkey');
    const home = await Category.create({ name: 'Home', userId: null });
    rentId = (await SubCategory.create({ name: 'Rent', userId: null, categoryId: home.id })).id;
    foodId = (await SubCategory.create({ name: 'Food', userId: null, categoryId: home.id })).id;
    cardId = (await Card.create({ userId: userA, bank: 'BBVA', alias: 'Main', isDebit: true, isDigital: false })).id;
    repoA = new ExpenseRepository(userA, db());
    repoB = new ExpenseRepository(userB, db());
    vi.mocked(logger.info).mockClear();
  });

  afterEach(() => vi.restoreAllMocks());

  describe('createExpense', () => {
    it('stores the expense for the repository user and returns it with its relations', async () => {
      const created = await repoA.createExpense({
        concept: 'Rent',
        total: 500,
        payBefore: day('2026-10-05'),
        periodId: periodA,
        categoryId: 'unused',
        subCategoryId: rentId,
        cardId,
        currency: CurrencyCode.MXN,
      });

      expect(created).toMatchObject({
        userId: userA,
        concept: 'Rent',
        total: 500,
        card: { id: cardId, bank: 'BBVA' },
        category: { name: 'Home', subCategories: [{ id: rentId, name: 'Rent' }] },
      });
    });
  });

  describe('updateExpense', () => {
    it('updates its own expense and returns it', async () => {
      const row = await expense({ concept: 'old', total: 10 });

      const updated = await repoA.updateExpense(row.id, { concept: 'new', total: 25 });

      expect(updated).toMatchObject({ id: row.id, concept: 'new', total: 25 });
      expect(logger.info).toHaveBeenCalledWith(`Updated expense id ${row.id} for user ${userA}`);
    });

    it('does not update the expense of another user', async () => {
      const row = await expense({ concept: 'mine' });

      await expect(repoB.updateExpense(row.id, { concept: 'stolen' })).rejects.toThrow('Expense id not found');
      expect((await Expense.findByPk(row.id)).concept).toBe('mine');
    });
  });

  describe('deleteExpense', () => {
    it('deletes only its own expense', async () => {
      const row = await expense({ concept: 'mine' });

      await expect(repoB.deleteExpense(row.id)).rejects.toThrow('Expense id not found');
      expect(await Expense.findByPk(row.id)).not.toBeNull();

      await expect(repoA.deleteExpense(row.id)).resolves.toBe(true);
      expect(await Expense.findByPk(row.id)).toBeNull();
    });
  });

  describe('getAllExpenses', () => {
    it('returns the expenses of the user newest first, up to the limit', async () => {
      await expense({ concept: 'first', payBefore: day('2026-10-01') });
      await expense({ concept: 'second', payBefore: day('2026-10-02') });
      await expense({ concept: 'third', payBefore: day('2026-10-03') });
      await expense({ concept: 'other user', userId: userB, payBefore: day('2026-10-04') });

      expect(concepts(await repoA.getAllExpenses({ limit: 2 }))).toEqual(['third', 'second']);
      expect(concepts(await repoA.getAllExpenses())).toEqual(['third', 'second', 'first']);
    });
  });

  describe('getExpensesByPeriod', () => {
    it('filters by pay date range when there is no period id', async () => {
      await expense({ concept: 'before', payBefore: day('2026-09-30') });
      await expense({ concept: 'inside', payBefore: day('2026-10-10') });
      await expense({ concept: 'after', payBefore: day('2026-11-01') });
      await expense({ concept: 'other user', userId: userB, payBefore: day('2026-10-10') });

      const expenses = await repoA.getExpensesByPeriod(undefined, day('2026-10-01'), day('2026-10-31'));

      expect(concepts(expenses)).toEqual(['inside']);
    });

    it('filters by sub categories', async () => {
      await expense({ concept: 'rent', subCategoryId: rentId });
      await expense({ concept: 'food', subCategoryId: foodId });

      expect(concepts(await repoA.getExpensesByPeriod(periodA, undefined, undefined, [foodId]))).toEqual([
        'food',
      ]);
    });

    it('returns every expense of the user without period or full range', async () => {
      await expense({ concept: 'a', periodId: periodA });
      await expense({ concept: 'b', periodId: periodB, payBefore: day('2026-10-20') });

      expect(concepts(await repoA.getExpensesByPeriod(undefined, day('2026-10-01')))).toEqual(['b', 'a']);
    });
  });

  describe('getGroupedExpenses', () => {
    it('groups the expenses of the user by day within the date range, newest day first', async () => {
      await expense({ concept: 'early', total: 5, payBefore: day('2026-10-04') });
      await expense({ concept: 'morning', total: 10.25, payBefore: day('2026-10-05', '08:00:00'), cardId });
      await expense({ concept: 'night', total: 20, payBefore: day('2026-10-05', '21:00:00') });
      await expense({ concept: 'next', total: 7, payBefore: day('2026-10-06') });
      await expense({ concept: 'late', total: 1, payBefore: day('2026-10-09') });
      await expense({ concept: 'other user', userId: userB, total: 99, payBefore: day('2026-10-05') });

      const groups = await repoA.getGroupedExpenses(undefined, day('2026-10-05'), day('2026-10-06', '23:59:59'));

      expect(groups.map(({ date, total }) => ({ date, total }))).toEqual([
        { date: day('2026-10-06'), total: 7 },
        { date: day('2026-10-05'), total: 30.25 },
      ]);
      expect(concepts(groups[1].expenses)).toEqual(['morning', 'night']);
      expect(groups[1].expenses[0]).toMatchObject({
        userId: userA,
        total: 10.25,
        card: { id: cardId, bank: 'BBVA' },
        category: { name: 'Home', subCategories: [{ id: rentId, name: 'Rent' }] },
      });
      expect(groups[1].expenses[1].card).toBeNull();
    });

    it('limits the number of days and filters by period', async () => {
      await expense({ concept: 'a', payBefore: day('2026-10-01') });
      await expense({ concept: 'b', payBefore: day('2026-10-02') });
      await expense({ concept: 'c', payBefore: day('2026-10-03') });
      await expense({ concept: 'elsewhere', periodId: periodB, payBefore: day('2026-10-04') });

      const groups = await repoA.getGroupedExpenses(periodA, undefined, undefined, 2);

      expect(groups.flatMap((group) => concepts(group.expenses))).toEqual(['c', 'b']);
    });
  });

  describe('getExpensesByCategory', () => {
    it('filters by date range, card and sub categories within the user', async () => {
      await expense({ concept: 'card rent', cardId, payBefore: day('2026-10-05') });
      await expense({ concept: 'card food', cardId, subCategoryId: foodId, payBefore: day('2026-10-06') });
      await expense({ concept: 'cash rent', payBefore: day('2026-10-07') });
      await expense({ concept: 'old card rent', cardId, payBefore: day('2026-09-01') });
      await expense({ concept: 'other user', userId: userB, cardId, payBefore: day('2026-10-05') });

      const byCard = await repoA.getExpensesByCategory(
        undefined,
        day('2026-10-01'),
        day('2026-10-31'),
        undefined,
        cardId
      );
      const byCardAndRent = await repoA.getExpensesByCategory(
        undefined,
        day('2026-10-01'),
        day('2026-10-31'),
        [rentId],
        cardId
      );

      expect(concepts(byCard)).toEqual(['card food', 'card rent']);
      expect(concepts(byCardAndRent)).toEqual(['card rent']);
    });
  });

  it('getExpensesByCategory filters by period, and only by user without period or full range', async () => {
    await expense({ concept: 'a', periodId: periodA, payBefore: day('2026-10-01') });
    await expense({ concept: 'b', periodId: periodB, payBefore: day('2026-10-02') });
    await expense({ concept: 'other user', userId: userB, periodId: periodA });

    expect(concepts(await repoA.getExpensesByCategory(periodA))).toEqual(['a']);
    expect(concepts(await repoA.getExpensesByCategory(undefined, day('2026-10-01')))).toEqual(['b', 'a']);
  });

  describe('getExpenseState', () => {
    it('reads its own row, locking it only when asked', async () => {
      const row = await expense({ concept: 'mine' });
      const findOne = vi.spyOn(Expense, 'findOne');

      await db().transaction(async (transaction) => {
        await expect(repoA.getExpenseState(row.id, { transaction, lock: true })).resolves.toMatchObject({
          id: row.id,
        });
        await expect(repoB.getExpenseState(row.id, { transaction })).resolves.toBeNull();
      });

      expect(findOne.mock.calls[0][0]).toMatchObject({
        where: { id: row.id, userId: userA },
        lock: Transaction.LOCK.UPDATE,
      });
      expect(findOne.mock.calls[1][0].lock).toBeUndefined();
    });
  });

  describe('series', () => {
    const series = async () => {
      const recurrence = await ExpenseRecurrence.create({
        userId: userA,
        frequency: FixedExpenseFrequency.MONTHLY,
        plannedTotal: 300,
      });
      const rows = await Promise.all(
        [2, 0, 1].map((recurrenceIndex) =>
          expense({
            concept: `month ${recurrenceIndex}`,
            recurrenceId: recurrence.id,
            recurrenceIndex,
          })
        )
      );
      return { recurrence, rows };
    };

    it('returns the expenses and states of its own series in index order', async () => {
      const { recurrence } = await series();

      expect(concepts(await repoA.getSeriesExpenses(recurrence.id))).toEqual(['month 0', 'month 1', 'month 2']);
      expect(concepts(await repoA.getSeriesStates(recurrence.id))).toEqual(['month 0', 'month 1', 'month 2']);
      await expect(repoB.getSeriesExpenses(recurrence.id)).resolves.toEqual([]);
      await expect(repoB.getSeriesStates(recurrence.id)).resolves.toEqual([]);
    });

    it('returns the position of each expense in its series', async () => {
      const { recurrence, rows } = await series();
      const [third, first] = rows;
      await expense({ concept: 'loose' });

      const positions = await repoA.getRecurrencePositions([first.id, third.id]);

      expect(positions.sort((a, b) => a.position - b.position)).toEqual([
        {
          expenseId: first.id,
          recurrenceId: recurrence.id,
          frequency: FixedExpenseFrequency.MONTHLY,
          position: 1,
          count: 3,
          plannedTotal: '300.00',
        },
        {
          expenseId: third.id,
          recurrenceId: recurrence.id,
          frequency: FixedExpenseFrequency.MONTHLY,
          position: 3,
          count: 3,
          plannedTotal: '300.00',
        },
      ]);
      await expect(repoB.getRecurrencePositions([first.id])).resolves.toEqual([]);
    });

    it('deletes only the expenses of the user from the list', async () => {
      const { rows } = await series();
      const foreign = await expense({ concept: 'other user', userId: userB });

      await expect(repoA.deleteExpenses([rows[0].id, rows[1].id, foreign.id])).resolves.toBe(2);
      expect(await Expense.findByPk(foreign.id)).not.toBeNull();
      expect(logger.info).toHaveBeenCalledWith(`Deleted 2 expenses for user ${userA}`);
    });
  });
});
