import { createRequire } from 'module';
import { Sequelize } from 'sequelize';
import { uniqueDbName } from '../repository/postgres-test-db.js';

const url = process.env.CURRENCY_MIGRATION_TEST_URL;
const migration = createRequire(import.meta.url)('../../../migrations/20261227000001-budget-unbudgeted-categories.cjs');
const dbName = uniqueDbName('budget_unbudgeted_categories_migration_test');
const userId = '11111111-1111-4111-8111-111111111111';
const firstIncome = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const secondIncome = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

const initialSettings: [string, number][] = [
  ['HOUSEHOLD', 0.6], ['FINANCIAL', 0.3], ['ENTERTAINMENT', 0.05], ['STADIUM', 0.05],
];

describe.skipIf(!url)('budget-unbudgeted-categories migration', () => {
  let admin: Sequelize;
  let db: Sequelize;

  type Row = Record<string, string | number | null>;
  const rows = async (sql: string) => (await db.query(sql))[0] as Row[];
  const up = () => migration.up(db.getQueryInterface(), Sequelize);
  const down = () => migration.down(db.getQueryInterface(), Sequelize);

  const settings = () =>
    rows(`
      SELECT c.name, cs.percentage::float AS percentage
      FROM category_settings cs JOIN categories c ON c.id = cs.category_id
      ORDER BY c.name COLLATE "C"
    `);
  const allocations = (incomeId: string) =>
    rows(`
      SELECT c.name, a.percentage::float AS percentage, a.amount_allocated::float AS amount
      FROM income_category_allocation a JOIN categories c ON c.id = a.category_id
      WHERE a.income_id = '${incomeId}'
      ORDER BY c.name COLLATE "C"
    `);
  const allocationTotals = () =>
    rows(`
      SELECT income_id, SUM(percentage)::float AS percentage, SUM(amount_allocated)::float AS amount
      FROM income_category_allocation GROUP BY 1 ORDER BY 1
    `);
  const snapshot = async () => ({
    settings: await settings(),
    first: await allocations(firstIncome),
    second: await allocations(secondIncome),
  });

  beforeAll(async () => {
    admin = new Sequelize(url!, { logging: false });
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.query(`CREATE DATABASE ${dbName}`);
    db = new Sequelize(url!.replace(/\/[^/]*$/, `/${dbName}`), { logging: false });
  });

  afterAll(async () => {
    await db?.close();
    await admin?.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin?.close();
  });

  beforeEach(async () => {
    await db.query(`
      DROP TABLE IF EXISTS category_settings_backup_20261227, income_category_allocation_backup_20261227,
        income_category_allocation, category_settings, incomes, categories CASCADE;
      CREATE TABLE categories (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid,
        name varchar UNIQUE NOT NULL
      );
      CREATE TABLE incomes (
        id uuid PRIMARY KEY,
        user_id varchar(255) NOT NULL,
        total decimal(12, 2) NOT NULL
      );
      CREATE TABLE category_settings (
        id uuid PRIMARY KEY,
        user_id uuid NOT NULL,
        category_id uuid NOT NULL REFERENCES categories (id) ON DELETE CASCADE,
        percentage decimal(5, 2) NOT NULL,
        created_at timestamptz DEFAULT NOW(),
        updated_at timestamptz DEFAULT NOW(),
        UNIQUE (user_id, category_id)
      );
      CREATE TABLE income_category_allocation (
        id uuid PRIMARY KEY,
        user_id uuid NOT NULL,
        income_id uuid NOT NULL REFERENCES incomes (id),
        category_id uuid NOT NULL REFERENCES categories (id) ON DELETE CASCADE,
        percentage decimal(5, 2) NOT NULL,
        amount_allocated decimal(12, 2) NOT NULL,
        created_at timestamptz DEFAULT NOW(),
        updated_at timestamptz DEFAULT NOW(),
        UNIQUE (income_id, category_id)
      );

      INSERT INTO categories (name) VALUES
        ('HOUSEHOLD'), ('FINANCIAL'), ('ENTERTAINMENT'), ('STADIUM'), ('FAMILY'), ('PETS'), ('TRAVEL'), ('GIFTS'),
        ('TRANSPORTATION');
      INSERT INTO categories (name, user_id) VALUES ('OWN', '${userId}');
      INSERT INTO incomes (id, user_id, total) VALUES ('${firstIncome}', '${userId}', 1000), ('${secondIncome}', '${userId}', 2000);
      INSERT INTO category_settings (id, user_id, category_id, percentage)
        SELECT gen_random_uuid(), '${userId}', c.id, s.percentage
        FROM (VALUES ${initialSettings.map(([name, percentage]) => `('${name}', ${percentage})`).join(', ')}) AS s (name, percentage)
        JOIN categories c ON c.name = s.name;
      INSERT INTO income_category_allocation (id, user_id, income_id, category_id, percentage, amount_allocated)
        SELECT gen_random_uuid(), '${userId}', '${firstIncome}', cs.category_id, cs.percentage, 1000 * cs.percentage
        FROM category_settings cs;
      INSERT INTO income_category_allocation (id, user_id, income_id, category_id, percentage, amount_allocated)
        SELECT gen_random_uuid(), '${userId}', '${secondIncome}', cs.category_id, cs.percentage, 2000 * cs.percentage
        FROM category_settings cs JOIN categories c ON c.id = cs.category_id WHERE c.name <> 'STADIUM';
    `);
  });

  it('moves the new categories\' shares out of their source and keeps the settings at 100%', async () => {
    await up();

    expect(await settings()).toEqual([
      { name: 'ENTERTAINMENT', percentage: 0.02 },
      { name: 'FAMILY', percentage: 0.08 },
      { name: 'FINANCIAL', percentage: 0.3 },
      { name: 'GIFTS', percentage: 0.01 },
      { name: 'HOUSEHOLD', percentage: 0.5 },
      { name: 'PETS', percentage: 0.02 },
      { name: 'STADIUM', percentage: 0.05 },
      { name: 'TRANSPORTATION', percentage: 0 },
      { name: 'TRAVEL', percentage: 0.02 },
    ]);
  });

  it('applies the same shares to past incomes and fills missing allocations up to 100%', async () => {
    await up();

    expect(await allocations(secondIncome)).toEqual([
      { name: 'ENTERTAINMENT', percentage: 0.02, amount: 40 },
      { name: 'FAMILY', percentage: 0.08, amount: 160 },
      { name: 'FINANCIAL', percentage: 0.3, amount: 600 },
      { name: 'GIFTS', percentage: 0.01, amount: 20 },
      { name: 'HOUSEHOLD', percentage: 0.5, amount: 1000 },
      { name: 'PETS', percentage: 0.02, amount: 40 },
      { name: 'STADIUM', percentage: 0.05, amount: 100 },
      { name: 'TRANSPORTATION', percentage: 0, amount: 0 },
      { name: 'TRAVEL', percentage: 0.02, amount: 40 },
    ]);
    expect(await allocationTotals()).toEqual([
      { income_id: firstIncome, percentage: 1, amount: 1000 },
      { income_id: secondIncome, percentage: 1, amount: 2000 },
    ]);
  });

  it('takes only what the source has left', async () => {
    await db.query(`
      UPDATE category_settings SET percentage = 0.01
      WHERE category_id = (SELECT id FROM categories WHERE name = 'ENTERTAINMENT')
    `);

    await up();

    expect((await settings()).filter(({ name }) => ['ENTERTAINMENT', 'TRAVEL', 'GIFTS'].includes(String(name)))).toEqual([
      { name: 'ENTERTAINMENT', percentage: 0 },
      { name: 'GIFTS', percentage: 0 },
      { name: 'TRAVEL', percentage: 0.01 },
    ]);
  });

  it('gives a missing allocation 0% when the income already adds up to 100%', async () => {
    await db.query(`
      UPDATE income_category_allocation SET percentage = 0.35, amount_allocated = 700
      WHERE income_id = '${secondIncome}' AND category_id = (SELECT id FROM categories WHERE name = 'FINANCIAL')
    `);

    await up();

    expect((await allocations(secondIncome)).find(({ name }) => name === 'STADIUM')).toEqual({ name: 'STADIUM', percentage: 0, amount: 0 });
    expect((await allocationTotals())[1]).toEqual({ income_id: secondIncome, percentage: 1, amount: 2000 });
  });

  it('realigns every allocated amount with the income\'s current total', async () => {
    await db.query(`UPDATE incomes SET total = 1500 WHERE id = '${firstIncome}'`);

    await up();

    expect((await allocationTotals())[0]).toEqual({ income_id: firstIncome, percentage: 1, amount: 1500 });
    expect((await allocations(firstIncome)).find(({ name }) => name === 'FINANCIAL')).toEqual({ name: 'FINANCIAL', percentage: 0.3, amount: 450 });
  });

  it('can run twice without changing the result', async () => {
    await up();
    const once = await snapshot();

    await up();

    expect(await snapshot()).toEqual(once);
  });

  it('rolls back to the original budgets', async () => {
    const before = await snapshot();

    await up();
    await down();

    expect(await snapshot()).toEqual(before);
  });

  it('rolls back an income deleted after the migration and rebuilds one created after it from the old settings', async () => {
    const thirdIncome = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';
    await up();
    await db.query(`
      DELETE FROM income_category_allocation WHERE income_id = '${secondIncome}';
      DELETE FROM incomes WHERE id = '${secondIncome}';
      INSERT INTO incomes (id, user_id, total) VALUES ('${thirdIncome}', '${userId}', 3000);
      INSERT INTO income_category_allocation (id, user_id, income_id, category_id, percentage, amount_allocated)
        SELECT gen_random_uuid(), '${userId}', '${thirdIncome}', category_id, percentage, 3000 * percentage FROM category_settings;
    `);

    await down();

    expect(await allocationTotals()).toEqual([
      { income_id: firstIncome, percentage: 1, amount: 1000 },
      { income_id: thirdIncome, percentage: 1, amount: 3000 },
    ]);
    expect((await allocations(thirdIncome)).map(({ name }) => name)).toEqual(['ENTERTAINMENT', 'FINANCIAL', 'HOUSEHOLD', 'STADIUM']);
  });
});
