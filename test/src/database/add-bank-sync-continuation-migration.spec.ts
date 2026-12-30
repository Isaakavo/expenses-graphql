import { createRequire } from 'module';
import { Sequelize } from 'sequelize';
import { uniqueDbName } from '../repository/postgres-test-db.js';

const url = process.env.CURRENCY_MIGRATION_TEST_URL;
const migration = createRequire(import.meta.url)(
  '../../../migrations/20261230000002-add-bank-sync-continuation.cjs'
);
const dbName = uniqueDbName('bank_sync_continuation_migration_test');

describe.skipIf(!url)('add-bank-sync-continuation migration', () => {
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
      DROP TABLE IF EXISTS bank_connections;
      CREATE TABLE bank_connections (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id varchar(255) NOT NULL,
        credential_ciphertext text NOT NULL,
        credential_iv varchar(255) NOT NULL,
        credential_auth_tag varchar(255) NOT NULL,
        key_version integer NOT NULL,
        import_start_date date NOT NULL,
        status varchar(32) NOT NULL,
        synced_through date,
        history_delivered_from date,
        last_synced_at timestamptz,
        last_errors text,
        sync_lease_until timestamptz,
        created_at timestamptz NOT NULL DEFAULT NOW(),
        updated_at timestamptz NOT NULL DEFAULT NOW()
      );
      INSERT INTO bank_connections (
        user_id, credential_ciphertext, credential_iv, credential_auth_tag, key_version,
        import_start_date, status
      ) VALUES ('user-1', 'cipher', 'iv', 'tag', 1, '2026-12-01', 'ACTIVE');
    `);
  });

  it('adds a nullable continuation timestamp and leaves the existing row', async () => {
    await up();

    expect(
      await rows(
        `SELECT user_id, sync_continuation_until
         FROM bank_connections`
      )
    ).toEqual([{ user_id: 'user-1', sync_continuation_until: null }]);
    expect(
      await rows(
        `SELECT data_type, is_nullable
         FROM information_schema.columns
         WHERE table_name = 'bank_connections' AND column_name = 'sync_continuation_until'`
      )
    ).toEqual([{ data_type: 'timestamp with time zone', is_nullable: 'YES' }]);
  });

  it('reverts cleanly', async () => {
    await up();
    await down();

    expect(
      await rows(
        `SELECT column_name
         FROM information_schema.columns
         WHERE table_name = 'bank_connections' AND column_name = 'sync_continuation_until'`
      )
    ).toEqual([]);
  });
});
