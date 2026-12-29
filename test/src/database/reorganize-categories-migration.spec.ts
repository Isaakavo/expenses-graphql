import { createRequire } from 'module';
import { Sequelize } from 'sequelize';
import { uniqueDbName } from '../repository/postgres-test-db.js';

const url = process.env.CURRENCY_MIGRATION_TEST_URL;
const migration = createRequire(import.meta.url)('../../../migrations/20261227000000-reorganize-categories.cjs');
const dbName = uniqueDbName('reorganize_categories_migration_test');
const userId = '11111111-1111-4111-8111-111111111111';

const originalTree: Record<string, string[]> = {
  HOUSEHOLD: ['BILLS', 'RENT', 'MORTGAGE', 'SUPERMARKET', 'SUPER_MARKET', 'FOOD', 'UTILITIES', 'HOME_MAINTENANCE', 'HOME_INSURANCE', 'HOUSE'],
  FOOD_AND_DRINKS: ['GROCERIES', 'DINING_OUT', 'COFFEE', 'DELIVERY', 'SNACKS', 'EATING_OUT'],
  TRANSPORTATION: ['CAR', 'FUEL', 'PUBLIC_TRANSPORT', 'TAXI_RIDES', 'CAR_MAINTENANCE', 'CAR_INSURANCE', 'TOLLS_PARKING', 'TRANSPORT'],
  COMMUNICATION_SUBSCRIPTIONS: ['COMMUNICATION', 'MOBILE_PHONE', 'INTERNET', 'STREAMING_SERVICES', 'SUBSCRIPTION', 'OTHER_SUBSCRIPTIONS'],
  FINANCIAL: ['SAVINGS', 'INVESTMENTS', 'LOANS_DEBTS', 'CREDIT_PAYMENTS', 'TAXES', 'INSURANCE'],
  HEALTH_WELLNESS: ['DOCTOR', 'MEDICATION', 'HEALTH_INSURANCE', 'GYM_FITNESS', 'PETS', 'HEALTH'],
  LIFESTYLE: ['CLOTHES', 'ENTERTAINMENT', 'SOCIAL_OUTINGS', 'GIFTS', 'TRAVEL', 'HANG_OUT', 'CONCERTS'],
  STADIUM: ['BASEBALL', 'HOCKEY', 'NFL', 'SOCCER'],
  EDUCATION_DEVELOPMENT: ['COURSES', 'BOOKS', 'ACADEMIC_MATERIALS', 'EDUCATIONAL_SOFTWARE'],
  OTHERS: ['DONATIONS', 'UNEXPECTED_EXPENSES', 'MISC', 'MONTHS_WITHOUT_INTEREST', 'FIXED_EXPENSE'],
  GENERIC: ['GENERIC'],
};

const expensesPerSubCategory: Record<string, number> = {
  BILLS: 3, SUPER_MARKET: 2, SUPERMARKET: 1, FOOD: 1, HOUSE: 2, RENT: 1,
  EATING_OUT: 2, DINING_OUT: 1,
  CAR: 2, TRANSPORT: 2, TAXI_RIDES: 1,
  COMMUNICATION: 1, SUBSCRIPTION: 2,
  SAVINGS: 2, INSURANCE: 1,
  DOCTOR: 1, HEALTH: 1, PETS: 2,
  ENTERTAINMENT: 2, GIFTS: 2, TRAVEL: 1, HANG_OUT: 1, SOCIAL_OUTINGS: 1,
  BASEBALL: 1, MONTHS_WITHOUT_INTEREST: 1, MISC: 1,
};

const totalExpenses = Object.values(expensesPerSubCategory).reduce((sum, n) => sum + n, 0);

type CountRow = { category: string; sub_category: string; n: number };
const byTreeOrder = (a: CountRow, b: CountRow) =>
  a.category === b.category ? (a.sub_category < b.sub_category ? -1 : 1) : a.category < b.category ? -1 : 1;

const afterUp = [
  { category: 'COMMUNICATION_SUBSCRIPTIONS', sub_category: 'INTERNET', n: 0 },
  { category: 'COMMUNICATION_SUBSCRIPTIONS', sub_category: 'MOBILE_PHONE', n: 1 },
  { category: 'COMMUNICATION_SUBSCRIPTIONS', sub_category: 'STREAMING_SERVICES', n: 0 },
  { category: 'COMMUNICATION_SUBSCRIPTIONS', sub_category: 'SUBSCRIPTION', n: 2 },
  { category: 'EDUCATION_DEVELOPMENT', sub_category: 'ACADEMIC_MATERIALS', n: 0 },
  { category: 'EDUCATION_DEVELOPMENT', sub_category: 'BOOKS', n: 0 },
  { category: 'EDUCATION_DEVELOPMENT', sub_category: 'COURSES', n: 0 },
  { category: 'ENTERTAINMENT', sub_category: 'CLOTHES', n: 0 },
  { category: 'ENTERTAINMENT', sub_category: 'CONCERTS', n: 0 },
  { category: 'ENTERTAINMENT', sub_category: 'LEISURE_BOOKS', n: 0 },
  { category: 'ENTERTAINMENT', sub_category: 'MOVIES', n: 2 },
  { category: 'ENTERTAINMENT', sub_category: 'SOCIAL_OUTINGS', n: 2 },
  { category: 'ENTERTAINMENT', sub_category: 'VIDEO_GAMES', n: 0 },
  { category: 'FAMILY', sub_category: 'FAMILY_SUPPORT', n: 0 },
  { category: 'FAMILY', sub_category: 'PARTNER', n: 0 },
  { category: 'FINANCIAL', sub_category: 'BANK_FEES', n: 0 },
  { category: 'FINANCIAL', sub_category: 'CASH_WITHDRAWAL', n: 0 },
  { category: 'FINANCIAL', sub_category: 'CREDIT_PAYMENTS', n: 0 },
  { category: 'FINANCIAL', sub_category: 'INSURANCE', n: 1 },
  { category: 'FINANCIAL', sub_category: 'INVESTMENTS', n: 0 },
  { category: 'FINANCIAL', sub_category: 'LOANS_DEBTS', n: 0 },
  { category: 'FINANCIAL', sub_category: 'RETIREMENT', n: 0 },
  { category: 'FINANCIAL', sub_category: 'SAVINGS', n: 2 },
  { category: 'FINANCIAL', sub_category: 'TAXES', n: 0 },
  { category: 'FOOD_AND_DRINKS', sub_category: 'COFFEE', n: 0 },
  { category: 'FOOD_AND_DRINKS', sub_category: 'DELIVERY', n: 0 },
  { category: 'FOOD_AND_DRINKS', sub_category: 'EATING_OUT', n: 3 },
  { category: 'FOOD_AND_DRINKS', sub_category: 'SNACKS', n: 0 },
  { category: 'GIFTS', sub_category: 'GIFTS', n: 2 },
  { category: 'GIFTS', sub_category: 'GIFTS_FAMILY', n: 0 },
  { category: 'GIFTS', sub_category: 'GIFTS_FRIENDS', n: 0 },
  { category: 'GIFTS', sub_category: 'GIFTS_GATHERINGS', n: 0 },
  { category: 'GIFTS', sub_category: 'GIFTS_PARTNER', n: 0 },
  { category: 'HEALTH_WELLNESS', sub_category: 'GYM_FITNESS', n: 0 },
  { category: 'HEALTH_WELLNESS', sub_category: 'HEALTH', n: 2 },
  { category: 'HEALTH_WELLNESS', sub_category: 'HEALTH_INSURANCE', n: 0 },
  { category: 'HEALTH_WELLNESS', sub_category: 'MEDICATION', n: 0 },
  { category: 'HOUSEHOLD', sub_category: 'HOME_INSURANCE', n: 0 },
  { category: 'HOUSEHOLD', sub_category: 'HOME_MAINTENANCE', n: 0 },
  { category: 'HOUSEHOLD', sub_category: 'HOUSE', n: 2 },
  { category: 'HOUSEHOLD', sub_category: 'MORTGAGE', n: 0 },
  { category: 'HOUSEHOLD', sub_category: 'RENT', n: 1 },
  { category: 'HOUSEHOLD', sub_category: 'SUPER_MARKET', n: 4 },
  { category: 'HOUSEHOLD', sub_category: 'TECHNOLOGY', n: 0 },
  { category: 'HOUSEHOLD', sub_category: 'UTILITIES', n: 0 },
  { category: 'OTHERS', sub_category: 'DONATIONS', n: 0 },
  { category: 'OTHERS', sub_category: 'MISC', n: 5 },
  { category: 'OTHERS', sub_category: 'UNEXPECTED_EXPENSES', n: 0 },
  { category: 'PETS', sub_category: 'PET_INSURANCE', n: 0 },
  { category: 'PETS', sub_category: 'PETS', n: 2 },
  { category: 'STADIUM', sub_category: 'BASEBALL', n: 1 },
  { category: 'STADIUM', sub_category: 'HOCKEY', n: 0 },
  { category: 'STADIUM', sub_category: 'NFL', n: 0 },
  { category: 'STADIUM', sub_category: 'SOCCER', n: 0 },
  { category: 'TRANSPORTATION', sub_category: 'CAR_INSURANCE', n: 0 },
  { category: 'TRANSPORTATION', sub_category: 'CAR_MAINTENANCE', n: 2 },
  { category: 'TRANSPORTATION', sub_category: 'FUEL', n: 0 },
  { category: 'TRANSPORTATION', sub_category: 'PUBLIC_TRANSPORT', n: 0 },
  { category: 'TRANSPORTATION', sub_category: 'TAXI_RIDES', n: 3 },
  { category: 'TRANSPORTATION', sub_category: 'TOLLS_PARKING', n: 0 },
  { category: 'TRAVEL', sub_category: 'TRAVEL', n: 1 },
  { category: 'TRAVEL', sub_category: 'FLIGHTS', n: 0 },
  { category: 'TRAVEL', sub_category: 'BAGGAGE', n: 0 },
  { category: 'TRAVEL', sub_category: 'LODGING', n: 0 },
  { category: 'TRAVEL', sub_category: 'TOURS', n: 0 },
  { category: 'TRAVEL', sub_category: 'TRAVEL_FOOD', n: 0 },
  { category: 'TRAVEL', sub_category: 'TRAVEL_TRANSPORT', n: 0 },
  { category: 'TRAVEL', sub_category: 'TRAVEL_DOCUMENTS', n: 0 },
].sort(byTreeOrder);

describe.skipIf(!url)('reorganize-categories migration', () => {
  let admin: Sequelize;
  let db: Sequelize;

  type Row = Record<string, string | number | null>;
  const rows = async (sql: string) => (await db.query(sql))[0] as Row[];
  const up = () => migration.up(db.getQueryInterface(), Sequelize);
  const down = () => migration.down(db.getQueryInterface(), Sequelize);

  const expensesBySubCategory = () =>
    rows(`
      SELECT c.name AS category, s.name AS sub_category, COUNT(e.id)::int AS n
      FROM sub_categories s
      JOIN categories c ON c.id = s.category_id
      LEFT JOIN expenses e ON e.sub_category_id = s.id
      GROUP BY 1, 2 ORDER BY c.name COLLATE "C", s.name COLLATE "C"
    `);
  const expenseCount = async () => (await rows('SELECT COUNT(*)::int AS n FROM expenses'))[0].n;
  const settings = () =>
    rows(`
      SELECT c.name, cs.percentage::float AS percentage
      FROM category_settings cs JOIN categories c ON c.id = cs.category_id
      ORDER BY 1
    `);

  const originalCounts = Object.entries(originalTree)
    .flatMap(([category, subs]) => subs.map((sub) => ({ category, sub_category: sub, n: expensesPerSubCategory[sub] ?? 0 })))
    .sort(byTreeOrder);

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
    const treeValues = Object.entries(originalTree)
      .flatMap(([category, subs]) => subs.map((sub) => `('${sub}', '${category}')`))
      .join(', ');
    const expenseValues = Object.entries(expensesPerSubCategory)
      .flatMap(([sub, n]) => [...Array(n).keys()].map((i) => `('${sub} ${i}', '${sub}')`))
      .join(', ');
    await db.query(`
      DROP TABLE IF EXISTS expense_category_backup_20261227, income_category_allocation, category_settings, expenses,
        sub_categories, categories CASCADE;
      CREATE TABLE categories (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid,
        name varchar UNIQUE NOT NULL,
        created_at timestamptz NOT NULL DEFAULT NOW(),
        updated_at timestamptz
      );
      CREATE TABLE sub_categories (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid,
        name varchar UNIQUE NOT NULL,
        category_id uuid REFERENCES categories (id) ON DELETE SET NULL,
        created_at timestamptz NOT NULL DEFAULT NOW(),
        updated_at timestamptz
      );
      CREATE TABLE expenses (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id varchar(255) NOT NULL DEFAULT '${userId}',
        concept varchar NOT NULL,
        category varchar,
        sub_category_id uuid REFERENCES sub_categories (id) ON DELETE SET NULL
      );
      CREATE TABLE category_settings (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL,
        category_id uuid NOT NULL REFERENCES categories (id),
        percentage decimal(5, 2) NOT NULL,
        created_at timestamptz NOT NULL DEFAULT NOW(),
        updated_at timestamptz,
        UNIQUE (user_id, category_id)
      );
      CREATE TABLE income_category_allocation (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        category_id uuid NOT NULL REFERENCES categories (id)
      );

      INSERT INTO categories (name) SELECT unnest(ARRAY[${Object.keys(originalTree).map((name) => `'${name}'`).join(', ')}]);
      INSERT INTO sub_categories (name, category_id)
        SELECT s.name, c.id FROM (VALUES ${treeValues}) AS s (name, category) JOIN categories c ON c.name = s.category;
      INSERT INTO expenses (concept, sub_category_id)
        SELECT e.concept, s.id FROM (VALUES ${expenseValues}) AS e (concept, sub) JOIN sub_categories s ON s.name = e.sub;
      INSERT INTO category_settings (user_id, category_id, percentage)
        SELECT '${userId}', c.id, u.percentage FROM (VALUES ('HOUSEHOLD', 0.6), ('LIFESTYLE', 0.4)) AS u (category, percentage)
        JOIN categories c ON c.name = u.category;
      INSERT INTO income_category_allocation (category_id) SELECT id FROM categories WHERE name = 'LIFESTYLE';
    `);
  });

  it('builds the new tree, merging duplicated sub-categories into the one that stays', async () => {
    await up();

    expect(await expensesBySubCategory()).toEqual(afterUp);
    expect(await expenseCount()).toBe(totalExpenses);
  });

  it('removes GENERIC and keeps the budget of the renamed LIFESTYLE category', async () => {
    await up();

    expect(await rows('SELECT name FROM categories WHERE name IN (\'GENERIC\', \'LIFESTYLE\')')).toEqual([]);
    expect(await settings()).toEqual([
      { name: 'ENTERTAINMENT', percentage: 0.4 },
      { name: 'HOUSEHOLD', percentage: 0.6 },
    ]);
    expect(await rows('SELECT c.name FROM income_category_allocation a JOIN categories c ON c.id = a.category_id')).toEqual([
      { name: 'ENTERTAINMENT' },
    ]);
  });

  it('keeps every expense\'s original category and sub-category in the backup table', async () => {
    await up();

    expect(
      await rows(`
        SELECT b.sub_category_name, COUNT(*)::int AS n FROM expense_category_backup_20261227 b
        WHERE b.sub_category_name IN ('BILLS', 'TRANSPORT', 'CAR') GROUP BY 1 ORDER BY 1
      `)
    ).toEqual([
      { sub_category_name: 'BILLS', n: 3 },
      { sub_category_name: 'CAR', n: 2 },
      { sub_category_name: 'TRANSPORT', n: 2 },
    ]);
    expect((await rows('SELECT COUNT(*)::int AS n FROM expense_category_backup_20261227'))[0].n).toBe(totalExpenses);
  });

  it('can run twice without changing the result or the backup', async () => {
    await up();
    const firstBackup = await rows('SELECT * FROM expense_category_backup_20261227 ORDER BY expense_id');

    await up();

    expect(await expensesBySubCategory()).toEqual(afterUp);
    expect(await rows('SELECT * FROM expense_category_backup_20261227 ORDER BY expense_id')).toEqual(firstBackup);
  });

  it('refuses to run when a sub-category sits under an unexpected category', async () => {
    await db.query('UPDATE sub_categories SET category_id = (SELECT id FROM categories WHERE name = \'STADIUM\') WHERE name = \'RENT\'');
    const before = await expensesBySubCategory();

    await expect(up()).rejects.toThrow('STADIUM > RENT');

    expect(await expensesBySubCategory()).toEqual(before);
    expect(await rows('SELECT to_regclass(\'expense_category_backup_20261227\') AS t')).toEqual([{ t: null }]);
  });

  it('leaves GENERIC in place when something still points to it', async () => {
    await db.query('INSERT INTO income_category_allocation (category_id) SELECT id FROM categories WHERE name = \'GENERIC\'');

    await up();

    expect(await rows('SELECT name FROM categories WHERE name = \'GENERIC\'')).toEqual([{ name: 'GENERIC' }]);
  });

  it('rolls back to the original tree, also for expenses saved in new sub-categories', async () => {
    await up();
    await db.query(`
      INSERT INTO expenses (concept, sub_category_id) SELECT 'new', id FROM sub_categories WHERE name = 'PARTNER';
      INSERT INTO expenses (concept, sub_category_id) SELECT 'new', id FROM sub_categories WHERE name = 'VIDEO_GAMES';
      INSERT INTO category_settings (user_id, category_id, percentage) SELECT '${userId}', id, 0 FROM categories WHERE name = 'PETS';
    `);

    await down();

    expect(await expensesBySubCategory()).toEqual(
      originalCounts.map((row) => ({ ...row, n: row.n + (['BILLS', 'ENTERTAINMENT'].includes(row.sub_category) ? 1 : 0) }))
    );
    expect(await settings()).toEqual([
      { name: 'HOUSEHOLD', percentage: 0.6 },
      { name: 'LIFESTYLE', percentage: 0.4 },
    ]);
    expect(await rows('SELECT to_regclass(\'expense_category_backup_20261227\') AS t')).toEqual([{ t: null }]);
  });

  it('restores expenses that a later script moved between sub-categories', async () => {
    await up();
    await db.query(`
      UPDATE expenses SET sub_category_id = (SELECT id FROM sub_categories WHERE name = 'FUEL')
      WHERE sub_category_id = (SELECT id FROM sub_categories WHERE name = 'CAR_MAINTENANCE')
    `);

    await down();

    expect(await expensesBySubCategory()).toEqual(originalCounts);
  });
});
