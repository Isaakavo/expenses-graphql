import { Sequelize } from 'sequelize';
import { associateModels } from '../../../src/models/associations.js';
import { initModels } from '../../../src/models/init-models.js';
import { Card, Category, Expense, SubCategory } from '../../../src/models/index.js';
import { Period } from '../../../src/models/periods.js';
import { CurrencyCode } from '../../../src/generated/graphql.js';
import { CardService } from '../../../src/service/card-service.js';
import { uniqueDbName } from '../repository/postgres-test-db.js';

vi.mock('../../../src/logger.js', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));

const url = process.env.CURRENCY_MIGRATION_TEST_URL;
const dbName = uniqueDbName('card_delete_postgres_test');
const userId = '11111111-1111-4111-8111-111111111111';

describe.skipIf(!url)('card delete against a concurrent expense', () => {
  let admin: Sequelize;
  let db: Sequelize;

  beforeAll(async () => {
    admin = new Sequelize(url!, { logging: false });
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.query(`CREATE DATABASE ${dbName}`);
    db = new Sequelize(url!.replace(/\/[^/]*$/, `/${dbName}`), { logging: false });
    initModels(db);
    associateModels();
    await db.sync({ force: true });
  });

  afterAll(async () => {
    await db?.close();
    await admin?.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin?.close();
  });

  it('waits for the uncommitted expense and keeps the card', async () => {
    const card = await Card.create({ userId, bank: 'BBVA' });
    const category = await Category.create({ name: 'Food' });
    const subCategory = await SubCategory.create({ name: 'Out', categoryId: category.id });
    const period = await Period.create({
      userId,
      type: 'FORTNIGHTLY',
      startDate: new Date('2026-12-01T00:00:00Z'),
      endDate: new Date('2026-12-14T00:00:00Z'),
    });
    const writer = await db.transaction();
    await Expense.create(
      {
        userId,
        cardId: card.id,
        periodId: period.id,
        concept: 'Lunch',
        total: 10,
        currency: CurrencyCode.MXN,
        payBefore: new Date('2026-12-01T00:00:00Z'),
        subCategoryId: subCategory.id,
      },
      { transaction: writer }
    );

    const deletion = expect(new CardService(userId).delete(card.id)).rejects.toMatchObject({
      extensions: { code: 'CARD_HAS_EXPENSES' },
    });
    await new Promise((resolve) => setTimeout(resolve, 200));
    await writer.commit();

    await deletion;
    await expect(Card.count()).resolves.toBe(1);
  });
});
