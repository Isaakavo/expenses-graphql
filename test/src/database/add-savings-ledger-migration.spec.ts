import { createRequire } from 'module';
import { Sequelize } from 'sequelize';
import { uniqueDbName } from '../repository/postgres-test-db.js';

const url = process.env.CURRENCY_MIGRATION_TEST_URL;
const migration = createRequire(import.meta.url)(
  '../../../migrations/20261205000000-add-savings-ledger.cjs'
);
const dbName = uniqueDbName('savings_ledger_migration_test');
const userId = '11111111-1111-4111-8111-111111111111';
const otherUserId = '22222222-2222-4222-8222-222222222222';

describe.skipIf(!url)('add-savings-ledger migration', () => {
  let admin: Sequelize;
  let db: Sequelize;

  type Row = Record<string, string | number | boolean | null>;
  const rows = async (sql: string) => (await db.query(sql))[0] as Row[];
  const up = () => migration.up(db.getQueryInterface(), Sequelize);
  const down = () => migration.down(db.getQueryInterface(), Sequelize);
  const fundOf = async (user: string) =>
    (await rows(`SELECT id FROM savings_funds WHERE user_id = '${user}' ORDER BY created_at LIMIT 1`))[0].id;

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
      DROP TABLE IF EXISTS savings_movements, expenses, goals, savings_funds CASCADE;
      CREATE TABLE savings_funds (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid NOT NULL,
        name varchar(100) NOT NULL,
        currency char(3) NOT NULL,
        created_at timestamptz NOT NULL DEFAULT NOW(),
        updated_at timestamptz NOT NULL DEFAULT NOW()
      );
      CREATE TABLE goals (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id uuid,
        kind varchar(16) NOT NULL DEFAULT 'SAVINGS',
        fund_id uuid REFERENCES savings_funds(id),
        CONSTRAINT goals_kind_fund_check CHECK ((kind = 'REIMBURSABLE') = (fund_id IS NOT NULL))
      );
      CREATE TABLE expenses (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id varchar(255) NOT NULL,
        goal_id uuid REFERENCES goals(id)
      );
      INSERT INTO savings_funds (user_id, name, currency, created_at) VALUES
        ('${userId}', 'Ahorros', 'MXN', '2026-11-21'),
        ('${userId}', 'Dólares', 'USD', '2026-11-22'),
        ('${otherUserId}', 'Ahorros', 'USD', '2026-11-21');
    `);
  });

  it('makes the oldest fund of each user the default', async () => {
    await up();

    expect(
      await rows('SELECT user_id, name, is_default, opening_date FROM savings_funds ORDER BY user_id, created_at')
    ).toEqual([
      { user_id: userId, name: 'Ahorros', is_default: true, opening_date: null },
      { user_id: userId, name: 'Dólares', is_default: false, opening_date: null },
      { user_id: otherUserId, name: 'Ahorros', is_default: true, opening_date: null },
    ]);
    await expect(
      db.query('UPDATE savings_funds SET is_default = true WHERE name = \'Dólares\'')
    ).rejects.toThrow(/Validation error|duplicate key/);
  });

  it('lets savings goals have a fund and still requires one on events', async () => {
    await up();
    const fundId = await fundOf(userId);

    await db.query(`INSERT INTO goals (user_id, fund_id) VALUES ('${userId}', '${fundId}'), ('${userId}', NULL)`);
    await expect(
      db.query(`INSERT INTO goals (user_id, kind) VALUES ('${userId}', 'REIMBURSABLE')`)
    ).rejects.toThrow(/check constraint/);
  });

  it('links an expense with a varchar user_id to a fund only without a goal', async () => {
    await up();
    const fundId = await fundOf(userId);
    const [{ id: goalId }] = await rows(`INSERT INTO goals (user_id) VALUES ('${userId}') RETURNING id`);

    await db.query(`INSERT INTO expenses (user_id, savings_fund_id) VALUES ('${userId}', '${fundId}')`);
    await expect(
      db.query(`INSERT INTO expenses (user_id, goal_id, savings_fund_id) VALUES ('${userId}', '${goalId}', '${fundId}')`)
    ).rejects.toThrow(/check constraint/);
    await expect(db.query(`DELETE FROM savings_funds WHERE id = '${fundId}'`)).rejects.toThrow(/foreign key/);
  });

  it('checks the movement kind, direction, amount, transfer and auto interest', async () => {
    await up();
    const fundId = await fundOf(userId);
    const insert = (columns: string, values: string) =>
      db.query(
        `INSERT INTO savings_movements (user_id, fund_id, occurred_on, ${columns}) VALUES ('${userId}', '${fundId}', '2026-12-05', ${values})`
      );

    await insert('kind, direction, amount', '\'WITHDRAWAL\', \'OUT\', 100');
    await insert('kind, direction, amount, auto, period_month', '\'INTEREST\', \'IN\', 1, true, \'2026-12-01\'');
    await expect(insert('kind, direction, amount', '\'WITHDRAWAL\', \'IN\', 100')).rejects.toThrow(/check constraint/);
    await expect(insert('kind, direction, amount', '\'DEPOSIT\', \'IN\', 0')).rejects.toThrow(/check constraint/);
    await expect(insert('kind, direction, amount', '\'TRANSFER\', \'IN\', 5')).rejects.toThrow(/check constraint/);
    await expect(insert('kind, direction, amount, auto', '\'DEPOSIT\', \'IN\', 5, true')).rejects.toThrow(/check constraint/);
    await expect(
      insert('kind, direction, amount, auto, period_month', '\'INTEREST\', \'IN\', 2, true, \'2026-12-01\'')
    ).rejects.toThrow(/Validation error|duplicate key/);
  });

  it('reverts cleanly and refuses to drop ledger data', async () => {
    await up();
    await down();
    expect(await rows('SELECT to_regclass(\'savings_movements\') AS t')).toEqual([{ t: null }]);
    expect(
      await rows('SELECT column_name FROM information_schema.columns WHERE table_name = \'expenses\' AND column_name = \'savings_fund_id\'')
    ).toEqual([]);

    await up();
    const fundId = await fundOf(userId);
    await db.query(`INSERT INTO expenses (user_id, savings_fund_id) VALUES ('${userId}', '${fundId}')`);
    await expect(down()).rejects.toThrow(/expense fund link/);
  });
});
