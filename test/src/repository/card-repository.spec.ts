import { Card } from '../../../src/models/card.js';
import { CardRepository } from '../../../src/repository/card-repository.js';
import { useSqliteModels } from './sqlite-test-db.js';
import { Category, Expense, SubCategory } from '../../../src/models/index.js';

const userA = 'user-a';
const userB = 'user-b';
const periodId = '44444444-4444-4444-8444-444444444444';
const owner = new CardRepository(userA);
const stranger = new CardRepository(userB);

const daysAgo = (days: number) => new Date(Date.now() - days * 24 * 60 * 60 * 1000);

describe('CardRepository', () => {
  const db = useSqliteModels();
  let subCategoryId: string;

  beforeEach(async () => {
    await db().query('PRAGMA foreign_keys = OFF');
    const category = await Category.create({ name: 'Home', userId: null });
    const subCategory = await SubCategory.create({ name: 'Rent', userId: null, categoryId: category.id });
    subCategoryId = subCategory.id;
  });

  const createCard = (bank = 'BBVA') => owner.create({ bank, isDebit: true, isDigital: false });

  const createExpense = (userId: string, cardId: string, payBefore: Date) =>
    Expense.create({
      userId,
      concept: 'concept',
      total: 10,
      cardId,
      payBefore,
      subCategoryId,
      periodId,
      goalId: null,
      goalRole: null,
    });

  it('lists only the cards of the user, most used in the last 30 days first', async () => {
    const bbva = await createCard('BBVA');
    const nu = await createCard('Nu');

    await createExpense(userA, bbva.id, daysAgo(3));
    await createExpense(userA, bbva.id, daysAgo(31));
    await createExpense(userA, bbva.id, daysAgo(-5));
    await createExpense(userA, bbva.id, daysAgo(-10));
    await createExpense(userA, bbva.id, daysAgo(90));
    await createExpense(userB, bbva.id, daysAgo(2));
    await createExpense(userB, bbva.id, daysAgo(2));
    await createExpense(userA, nu.id, daysAgo(1));
    await createExpense(userA, nu.id, daysAgo(5));

    expect((await owner.list()).map((card) => card.bank)).toEqual(['Nu', 'BBVA']);
    await expect(stranger.list()).resolves.toEqual([]);
  });

  it('finds and owns a card only for its owner', async () => {
    const card = await createCard();

    await expect(owner.find(card.id)).resolves.toMatchObject({ id: card.id, userId: 'user-a' });
    await expect(owner.ownsCard(card.id)).resolves.toBe(true);
    await expect(stranger.find(card.id)).resolves.toBeNull();
    await expect(stranger.ownsCard(card.id)).resolves.toBe(false);
  });

  it('deletes a card only for its owner', async () => {
    const card = await createCard();

    await expect(stranger.delete(card.id)).resolves.toBe(0);
    await expect(owner.delete(card.id)).resolves.toBe(1);
    await expect(Card.count()).resolves.toBe(0);
  });
});
