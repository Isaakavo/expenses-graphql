import { createRequire } from 'module';
import { Sequelize } from 'sequelize';

const url = process.env.CURRENCY_MIGRATION_TEST_URL;
const migration = createRequire(import.meta.url)('../../../migrations/20261229000002-add-card-payments.cjs');
const dbName = 'card_payments_migration_test';

describe.skipIf(!url)('add-card-payments migration', () => {
  let admin: Sequelize;
  let db: Sequelize;

  const rows = async (sql: string) => (await db.query(sql))[0] as Record<string, unknown>[];
  const up = () => migration.up(db.getQueryInterface(), Sequelize);
  const down = () => migration.down(db.getQueryInterface(), Sequelize);
  const cardId = async () => (await rows('SELECT id FROM "Cards" LIMIT 1'))[0].id;
  const insertPayment = async (amount: number) =>
    db.query(`INSERT INTO card_payments (user_id, card_id, amount, paid_on)
      VALUES ('user-1', '${await cardId()}', ${amount}, '2026-12-15')`);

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
      DROP TABLE IF EXISTS card_payments, "Cards";
      CREATE TABLE "Cards" (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "userId" varchar(255) NOT NULL,
        bank varchar(255) NOT NULL,
        "createdAt" timestamptz NOT NULL DEFAULT NOW(),
        "updatedAt" timestamptz NOT NULL DEFAULT NOW()
      );
      INSERT INTO "Cards" ("userId", bank) VALUES ('user-1', 'BBVA');
    `);
  });

  it('stores payments of a card and removes them with it', async () => {
    await up();
    await insertPayment(150.25);

    expect(await rows('SELECT user_id, amount, paid_on, comment, period_id FROM card_payments')).toEqual([
      { user_id: 'user-1', amount: '150.25', paid_on: '2026-12-15', comment: null, period_id: null },
    ]);
    await db.query('DELETE FROM "Cards"');
    expect(await rows('SELECT id FROM card_payments')).toEqual([]);
  });

  it('refuses a payment that is not positive', async () => {
    await up();

    await expect(insertPayment(0)).rejects.toThrow(/check constraint/);
  });

  it('reverts cleanly', async () => {
    await up();
    await down();

    expect(await rows('SELECT to_regclass(\'card_payments\') AS payments')).toEqual([{ payments: null }]);
    expect(await rows('SELECT bank FROM "Cards"')).toEqual([{ bank: 'BBVA' }]);
  });
});
