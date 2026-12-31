import { Category, Expense, SubCategory } from '../../../src/models/index.js';
import { ExpenseRepository } from '../../../src/repository/expense-repository.js';
import { useSqliteModels } from './sqlite-test-db.js';

const userA = '11111111-1111-4111-8111-111111111111';
const userB = '22222222-2222-4222-8222-222222222222';
const periodId = '44444444-4444-4444-8444-444444444444';

describe('ExpenseRepository.getLatestExpenseWithConcept', () => {
  const db = useSqliteModels();
  let transportId: string;
  let foodId: string;

  const newExpense = (userId: string, concept: string, subCategoryId: string, createdAt: string) =>
    Expense.create({
      userId,
      concept,
      total: 10,
      payBefore: new Date('2026-02-01'),
      subCategoryId,
      periodId,
      createdAt: new Date(createdAt),
    });

  beforeEach(async () => {
    await db().query('PRAGMA foreign_keys = OFF');
    const transportation = await Category.create({ userId: null, name: 'TRANSPORTATION' });
    const food = await Category.create({ userId: null, name: 'FOOD' });
    transportId = (await SubCategory.create({ userId: null, categoryId: transportation.id, name: 'RIDES' })).id;
    foodId = (await SubCategory.create({ userId: null, categoryId: food.id, name: 'DELIVERY' })).id;
  });

  it('returns the newest expense whose concept matches regardless of case, accents and spaces', async () => {
    await newExpense(userA, 'Uber', foodId, '2026-01-01T00:00:00Z');
    await newExpense(userA, ' UBER  ', transportId, '2026-02-01T00:00:00Z');

    const expense = await new ExpenseRepository(userA, db()).getLatestExpenseWithConcept('úber');

    expect(expense?.category.name).toBe('TRANSPORTATION');
    expect(expense?.category.subCategories).toEqual([expect.objectContaining({ id: transportId, name: 'RIDES' })]);
  });

  it('ignores concepts that only start with the typed one', async () => {
    await newExpense(userA, 'Uber Eats', foodId, '2026-02-01T00:00:00Z');

    await expect(new ExpenseRepository(userA, db()).getLatestExpenseWithConcept('Uber')).resolves.toBeNull();
  });

  it('only looks at the expenses of the user', async () => {
    await newExpense(userB, 'Uber', transportId, '2026-02-01T00:00:00Z');

    await expect(new ExpenseRepository(userA, db()).getLatestExpenseWithConcept('Uber')).resolves.toBeNull();
  });

  it('lists concept categories for the user only', async () => {
    await newExpense(userA, 'Uber', transportId, '2026-02-01T00:00:00Z');
    await newExpense(userB, 'Taxi', foodId, '2026-02-01T00:00:00Z');

    await expect(new ExpenseRepository(userA, db()).listConceptCategories()).resolves.toEqual([
      expect.objectContaining({ concept: 'Uber', subcategoryId: transportId }),
    ]);
  });

  it('skips expenses whose category cannot be loaded', async () => {
    await Expense.create({
      userId: userA,
      concept: 'Orphan',
      total: 10,
      payBefore: new Date('2026-02-01'),
      subCategoryId: '55555555-5555-4555-8555-555555555555',
      periodId,
    });

    await expect(new ExpenseRepository(userA, db()).listConceptCategories()).resolves.toEqual([]);
  });

  it('returns null for a blank concept without querying', async () => {
    const findAll = vi.spyOn(Expense, 'findAll');

    await expect(new ExpenseRepository(userA, db()).getLatestExpenseWithConcept('  ')).resolves.toBeNull();
    expect(findAll).not.toHaveBeenCalled();
    findAll.mockRestore();
  });
});
