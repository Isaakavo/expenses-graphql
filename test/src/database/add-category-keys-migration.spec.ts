import { createRequire } from 'module';
import { Sequelize } from 'sequelize';
import { uniqueDbName } from '../repository/postgres-test-db.js';

const url = process.env.CURRENCY_MIGRATION_TEST_URL;
const migration = createRequire(import.meta.url)('../../../migrations/20261230000000-add-category-keys.cjs');
const dbName = uniqueDbName('add_category_keys_migration_test');
const userId = '11111111-1111-4111-8111-111111111111';
const financialId = '22222222-2222-4222-8222-222222222222';
const savingsId = '33333333-3333-4333-8333-333333333333';
const ownCategoryId = '44444444-4444-4444-8444-444444444444';

const backupTables = [
  'expense_category_backup_20261227',
  'category_settings_backup_20261227',
  'income_category_allocation_backup_20261227',
];

describe.skipIf(!url)('add-category-keys migration', () => {
  let admin: Sequelize;
  let db: Sequelize;

  const rows = async (sql: string) => (await db.query(sql))[0] as Record<string, unknown>[];
  const up = () => migration.up(db.getQueryInterface(), Sequelize);
  const down = () => migration.down(db.getQueryInterface(), Sequelize);
  const columns = async (table: string) =>
    (await rows(`SELECT column_name FROM information_schema.columns WHERE table_name = '${table}' ORDER BY column_name`))
      .map((row) => row.column_name);
  const violatedConstraint = (sql: string) =>
    db.query(sql).then(
      () => null,
      (error: { parent?: { constraint?: string } }) => error.parent?.constraint ?? null
    );
  const tableExists = async (table: string) =>
    (await rows(`SELECT to_regclass('${table}') AS name`))[0].name !== null;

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
      DROP TABLE IF EXISTS user_category_preferences, expenses, sub_categories, categories, ${backupTables.join(', ')};
      CREATE TABLE categories (
        id uuid PRIMARY KEY, user_id uuid, name varchar(255) NOT NULL UNIQUE,
        created_at timestamptz NOT NULL, updated_at timestamptz
      );
      CREATE TABLE sub_categories (
        id uuid PRIMARY KEY, name varchar(255) NOT NULL UNIQUE,
        category_id uuid NOT NULL REFERENCES categories (id) ON DELETE CASCADE,
        user_id uuid, created_at timestamptz, updated_at timestamptz
      );
      CREATE UNIQUE INDEX sub_categories_name_extra ON sub_categories (name);
      CREATE TABLE expenses (
        id serial PRIMARY KEY, user_id varchar(255) NOT NULL, category varchar,
        sub_category_id uuid NOT NULL REFERENCES sub_categories (id), total numeric NOT NULL
      );
      ${backupTables.map((table) => `CREATE TABLE ${table} (id integer);`).join('\n')}
      INSERT INTO categories VALUES
        ('${financialId}', NULL, 'FINANCIAL', now(), now()),
        ('${ownCategoryId}', '${userId}', 'Mi categoria', now(), now());
      INSERT INTO sub_categories VALUES ('${savingsId}', 'SAVINGS', '${financialId}', NULL, now(), now());
      INSERT INTO expenses (user_id, category, sub_category_id, total) VALUES ('${userId}', 'SAVINGS', '${savingsId}', 100);
    `);
  });

  it('copies the name of system rows into key and leaves user rows without one', async () => {
    await up();

    expect(await rows('SELECT name, key, icon, archived_at FROM categories ORDER BY name')).toEqual([
      { name: 'FINANCIAL', key: 'FINANCIAL', icon: null, archived_at: null },
      { name: 'Mi categoria', key: null, icon: null, archived_at: null },
    ]);
    expect(await rows('SELECT name, key FROM sub_categories')).toEqual([{ name: 'SAVINGS', key: 'SAVINGS' }]);
  });

  it('rejects a system row without a key and a user row with one', async () => {
    await up();

    expect(await violatedConstraint('INSERT INTO categories (id, name, created_at) VALUES (gen_random_uuid(), \'NEW\', now())')).toBe('categories_key_only_system');
    expect(await violatedConstraint(
      `INSERT INTO sub_categories (id, name, category_id, user_id, key) VALUES (gen_random_uuid(), 'x', '${financialId}', '${userId}', 'X')`
    )).toBe('sub_categories_key_only_system');
  });

  it('makes names unique per owner instead of globally', async () => {
    await up();

    await db.query(`INSERT INTO categories (id, user_id, name, created_at) VALUES (gen_random_uuid(), '${userId}', 'FINANCIAL', now())`);
    expect(await violatedConstraint(`INSERT INTO categories (id, user_id, name, created_at) VALUES (gen_random_uuid(), '${userId}', 'FINANCIAL', now())`)).toBe('categories_owner_name_unique');
    expect(await violatedConstraint('INSERT INTO categories (id, name, key, created_at) VALUES (gen_random_uuid(), \'FINANCIAL\', \'FINANCIAL_2\', now())')).toBe('categories_owner_name_unique');
    await db.query(`INSERT INTO sub_categories (id, name, category_id, user_id) VALUES (gen_random_uuid(), 'SAVINGS', '${ownCategoryId}', '${userId}')`);
    expect(await violatedConstraint(`INSERT INTO sub_categories (id, name, category_id, user_id) VALUES (gen_random_uuid(), 'SAVINGS', '${ownCategoryId}', '${userId}')`)).toBe('sub_categories_parent_name_unique');
  });

  it('creates the preferences table with one target per row and per user', async () => {
    await up();

    await db.query(`INSERT INTO user_category_preferences (user_id, category_id, custom_name) VALUES ('${userId}', '${financialId}', 'Finanzas')`);
    expect(await violatedConstraint(`INSERT INTO user_category_preferences (user_id, category_id) VALUES ('${userId}', '${financialId}')`)).toBe('user_category_preferences_category_unique');
    expect(await violatedConstraint(`INSERT INTO user_category_preferences (user_id, category_id, sub_category_id) VALUES ('${userId}', '${financialId}', '${savingsId}')`)).toBe('user_category_preferences_one_target');
    expect(await violatedConstraint(`INSERT INTO user_category_preferences (user_id) VALUES ('${userId}')`)).toBe('user_category_preferences_one_target');
  });

  it('drops the legacy expense category column and the old backup tables, keeping every expense', async () => {
    await up();

    expect(await columns('expenses')).toEqual(['id', 'sub_category_id', 'total', 'user_id']);
    expect(await rows('SELECT sub_category_id, total FROM expenses')).toEqual([{ sub_category_id: savingsId, total: '100' }]);
    expect(await Promise.all(backupTables.map(tableExists))).toEqual([false, false, false]);
  });

  it('runs on a database that never had the legacy column or the backups', async () => {
    await db.query(`ALTER TABLE expenses DROP COLUMN category; DROP TABLE ${backupTables.join(', ')};`);

    await up();

    expect(await columns('expenses')).toEqual(['id', 'sub_category_id', 'total', 'user_id']);
  });

  it('reverts to the original columns, uniques and legacy column', async () => {
    await up();
    await down();

    expect(await columns('categories')).toEqual(['created_at', 'id', 'name', 'updated_at', 'user_id']);
    expect(await columns('sub_categories')).toEqual(['category_id', 'created_at', 'id', 'name', 'updated_at', 'user_id']);
    expect(await tableExists('user_category_preferences')).toBe(false);
    expect(await rows('SELECT category FROM expenses')).toEqual([{ category: 'SAVINGS' }]);
    expect(await violatedConstraint(`INSERT INTO categories (id, user_id, name, created_at) VALUES (gen_random_uuid(), '${userId}', 'FINANCIAL', now())`)).toBe('categories_name_key');
  });
});
