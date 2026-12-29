import { createRequire } from 'module';
import { Sequelize } from 'sequelize';
import { uniqueDbName } from '../repository/postgres-test-db.js';

const url = process.env.CURRENCY_MIGRATION_TEST_URL;
const migration = createRequire(import.meta.url)(
  '../../../migrations/20261229000000-add-card-archived-at.cjs'
);
const dbName = uniqueDbName('card_archived_at_migration_test');

describe.skipIf(!url)('add-card-archived-at migration', () => {
  let admin: Sequelize;
  let db: Sequelize;

  const rows = async (sql: string) => (await db.query(sql))[0] as Record<string, unknown>[];
  const up = () => migration.up(db.getQueryInterface(), Sequelize);
  const down = () => migration.down(db.getQueryInterface(), Sequelize);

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
      CREATE TABLE "Cards" (id uuid PRIMARY KEY DEFAULT gen_random_uuid(), bank varchar(255) NOT NULL);
      INSERT INTO "Cards" (bank) VALUES ('BBVA');
    `);
  });

  it('leaves the existing cards active', async () => {
    await up();

    expect(await rows('SELECT bank, "archivedAt" FROM "Cards"')).toEqual([{ bank: 'BBVA', archivedAt: null }]);
  });

  it('reverts cleanly', async () => {
    await up();
    await down();

    expect(
      await rows('SELECT column_name FROM information_schema.columns WHERE table_name = \'Cards\'')
    ).toEqual([{ column_name: 'id' }, { column_name: 'bank' }]);
  });
});
