import { createRequire } from 'module';
import { Sequelize } from 'sequelize';

const url = process.env.CURRENCY_MIGRATION_TEST_URL;
const migration = createRequire(import.meta.url)(
  '../../../migrations/20261229000001-add-card-credit-settings.cjs'
);
const dbName = 'card_credit_settings_migration_test';

describe.skipIf(!url)('add-card-credit-settings migration', () => {
  let admin: Sequelize;
  let db: Sequelize;

  const rows = async (sql: string) => (await db.query(sql))[0] as Record<string, unknown>[];
  const up = () => migration.up(db.getQueryInterface(), Sequelize);
  const down = () => migration.down(db.getQueryInterface(), Sequelize);
  const columns = () =>
    rows('SELECT column_name FROM information_schema.columns WHERE table_name = \'Cards\' ORDER BY ordinal_position');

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
      DROP TABLE IF EXISTS "Cards";
      CREATE TABLE "Cards" (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "userId" varchar(255) NOT NULL,
        alias varchar(255),
        bank varchar(255) NOT NULL,
        "isDigital" boolean,
        "isDebit" boolean,
        currency char(3),
        "archivedAt" timestamptz,
        "createdAt" timestamptz NOT NULL DEFAULT NOW(),
        "updatedAt" timestamptz NOT NULL DEFAULT NOW()
      );
      INSERT INTO "Cards" ("userId", bank, "isDebit") VALUES ('user-1', 'BBVA', false), ('user-1', 'Nu', true);
    `);
  });

  it('leaves the existing cards untracked', async () => {
    await up();

    expect(await rows('SELECT bank, "paymentMode", "openingBalance", "balanceSince" FROM "Cards" ORDER BY bank')).toEqual([
      { bank: 'BBVA', paymentMode: null, openingBalance: null, balanceSince: null },
      { bank: 'Nu', paymentMode: null, openingBalance: null, balanceSince: null },
    ]);
  });

  it('accepts both payment modes', async () => {
    await up();

    await db.query(`UPDATE "Cards" SET "paymentMode" = 'FORTNIGHTLY', "balanceSince" = '2026-12-16', "openingBalance" = 0
      WHERE bank = 'BBVA'`);
    await db.query(`UPDATE "Cards" SET "paymentMode" = 'STATEMENT', "balanceSince" = '2026-12-01', "statementDay" = 28,
      "paymentDueDay" = 18, "creditLimit" = 50000 WHERE bank = 'Nu'`);

    expect(await rows('SELECT "paymentMode" FROM "Cards" ORDER BY bank')).toEqual([
      { paymentMode: 'FORTNIGHTLY' },
      { paymentMode: 'STATEMENT' },
    ]);
  });

  it('accepts both days in the fortnightly mode', async () => {
    await up();

    await db.query(`UPDATE "Cards" SET "paymentMode" = 'FORTNIGHTLY', "balanceSince" = '2026-12-16', "statementDay" = 12,
      "paymentDueDay" = 2 WHERE bank = 'BBVA'`);

    expect(await rows('SELECT "statementDay", "paymentDueDay" FROM "Cards" WHERE bank = \'BBVA\'')).toEqual([
      { statementDay: 12, paymentDueDay: 2 },
    ]);
  });

  it.each([
    ['an unknown mode', '"paymentMode" = \'WEEKLY\', "balanceSince" = \'2026-12-16\''],
    ['a mode without a start date', '"paymentMode" = \'FORTNIGHTLY\''],
    ['a statement mode without days', '"paymentMode" = \'STATEMENT\', "balanceSince" = \'2026-12-16\', "statementDay" = 5'],
    ['a single day in the fortnightly mode', '"paymentMode" = \'FORTNIGHTLY\', "balanceSince" = \'2026-12-16\', "statementDay" = 5'],
    ['a day out of range', '"paymentMode" = \'STATEMENT\', "balanceSince" = \'2026-12-16\', "statementDay" = 32, "paymentDueDay" = 5'],
    ['a zero limit', '"paymentMode" = \'FORTNIGHTLY\', "balanceSince" = \'2026-12-16\', "creditLimit" = 0'],
    ['a negative prior debt', '"paymentMode" = \'FORTNIGHTLY\', "balanceSince" = \'2026-12-16\', "openingBalance" = -1'],
    ['amounts without a mode', '"creditLimit" = 100'],
  ])('refuses %s', async (_, assignments) => {
    await up();

    await expect(db.query(`UPDATE "Cards" SET ${assignments} WHERE bank = 'BBVA'`)).rejects.toThrow(/check constraint/);
  });

  it('reverts cleanly', async () => {
    const before = await columns();
    await up();
    await down();

    expect(await columns()).toEqual(before);
    expect(await rows('SELECT bank FROM "Cards" ORDER BY bank')).toEqual([{ bank: 'BBVA' }, { bank: 'Nu' }]);
  });
});
