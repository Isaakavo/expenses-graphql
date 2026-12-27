import { createRequire } from 'module';
import { Sequelize } from 'sequelize';

const url = process.env.CURRENCY_MIGRATION_TEST_URL;
const migration = createRequire(import.meta.url)('../../../migrations/20261227000001-budget-unbudgeted-categories.cjs');
const dbName = 'budget_unbudgeted_categories_migration_test';
const userId = '11111111-1111-4111-8111-111111111111';
const otherUserId = '22222222-2222-4222-8222-222222222222';
const firstIncome = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
const secondIncome = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';

describe.skipIf(!url)('budget-unbudgeted-categories migration', () => {
  let admin: Sequelize;
  let db: Sequelize;

  type Row = Record<string, string | number | null>;
  const rows = async (sql: string) => (await db.query(sql))[0] as Row[];
  const up = () => migration.up(db.getQueryInterface(), Sequelize);
  const down = () => migration.down(db.getQueryInterface(), Sequelize);

  const settings = () =>
    rows(`
      SELECT cs.user_id, c.name, cs.percentage::float AS percentage
      FROM category_settings cs JOIN categories c ON c.id = cs.category_id
      ORDER BY cs.user_id, c.name COLLATE "C"
    `);
  const allocations = () =>
    rows(`
      SELECT a.income_id, c.name, a.percentage::float AS percentage, a.amount_allocated::float AS amount
      FROM income_category_allocation a JOIN categories c ON c.id = a.category_id
      ORDER BY a.income_id, c.name COLLATE "C"
    `);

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
      DROP TABLE IF EXISTS income_category_allocation, category_settings, categories CASCADE;
      CREATE TABLE categories (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid,
        name varchar UNIQUE NOT NULL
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
        income_id uuid NOT NULL,
        category_id uuid NOT NULL REFERENCES categories (id) ON DELETE CASCADE,
        percentage decimal(5, 2) NOT NULL,
        amount_allocated decimal(12, 2) NOT NULL,
        created_at timestamptz DEFAULT NOW(),
        updated_at timestamptz DEFAULT NOW(),
        UNIQUE (income_id, category_id)
      );

      INSERT INTO categories (name) VALUES ('HOUSEHOLD'), ('ENTERTAINMENT'), ('PETS'), ('TRAVEL');
      INSERT INTO categories (name, user_id) VALUES ('OWN', '${userId}');
      INSERT INTO category_settings (id, user_id, category_id, percentage)
        SELECT gen_random_uuid(), '${userId}', id, CASE name WHEN 'HOUSEHOLD' THEN 0.6 ELSE 0.4 END
        FROM categories WHERE name IN ('HOUSEHOLD', 'ENTERTAINMENT');
      INSERT INTO income_category_allocation (id, user_id, income_id, category_id, percentage, amount_allocated)
        SELECT gen_random_uuid(), '${userId}', i.income_id::uuid, cs.category_id, cs.percentage, 1000 * cs.percentage
        FROM category_settings cs CROSS JOIN (VALUES ('${firstIncome}'), ('${secondIncome}')) AS i (income_id);
    `);
  });

  it('gives every system category without a budget a 0% setting and a 0% allocation on each income', async () => {
    await up();

    expect(await settings()).toEqual([
      { user_id: userId, name: 'ENTERTAINMENT', percentage: 0.4 },
      { user_id: userId, name: 'HOUSEHOLD', percentage: 0.6 },
      { user_id: userId, name: 'PETS', percentage: 0 },
      { user_id: userId, name: 'TRAVEL', percentage: 0 },
    ]);
    expect(await allocations()).toEqual(
      [firstIncome, secondIncome].flatMap((income) => [
        { income_id: income, name: 'ENTERTAINMENT', percentage: 0.4, amount: 400 },
        { income_id: income, name: 'HOUSEHOLD', percentage: 0.6, amount: 600 },
        { income_id: income, name: 'PETS', percentage: 0, amount: 0 },
        { income_id: income, name: 'TRAVEL', percentage: 0, amount: 0 },
      ])
    );
  });

  it('leaves users without settings alone and can run twice', async () => {
    await db.query(`
      INSERT INTO income_category_allocation (id, user_id, income_id, category_id, percentage, amount_allocated)
      SELECT gen_random_uuid(), '${otherUserId}', gen_random_uuid(), id, 1, 500 FROM categories WHERE name = 'HOUSEHOLD'
    `);

    await up();
    const once = { settings: await settings(), allocations: await allocations() };
    await up();

    expect({ settings: await settings(), allocations: await allocations() }).toEqual(once);
    expect(await rows(`SELECT COUNT(*)::int AS n FROM category_settings WHERE user_id = '${otherUserId}'`)).toEqual([{ n: 0 }]);
  });

  it('rolls back to the original budgets', async () => {
    const before = { settings: await settings(), allocations: await allocations() };

    await up();
    await down();

    expect({ settings: await settings(), allocations: await allocations() }).toEqual(before);
  });
});
