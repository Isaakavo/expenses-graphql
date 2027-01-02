import { createRequire } from 'module';
import { Sequelize } from 'sequelize';
import { uniqueDbName } from '../repository/postgres-test-db.js';

const url = process.env.CURRENCY_MIGRATION_TEST_URL;
const migration = createRequire(import.meta.url)(
  '../../../migrations/20261230000003-add-bank-match-columns.cjs'
);
const dbName = uniqueDbName('bank_match_columns_migration_test');
const userId = 'user-1';

describe.skipIf(!url)('add-bank-match-columns migration', () => {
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
      DROP TABLE IF EXISTS bank_transactions, card_payments, expenses, incomes CASCADE;
      CREATE TABLE expenses (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id varchar(255) NOT NULL
      );
      CREATE TABLE incomes (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id varchar(255) NOT NULL
      );
      CREATE TABLE card_payments (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id varchar(255) NOT NULL
      );
      CREATE TABLE bank_transactions (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        user_id varchar(255) NOT NULL,
        match_expense_id uuid REFERENCES expenses(id) ON DELETE SET NULL
      );
      INSERT INTO expenses (user_id) VALUES ('${userId}');
      INSERT INTO incomes (user_id) VALUES ('${userId}');
      INSERT INTO card_payments (user_id) VALUES ('${userId}');
      INSERT INTO bank_transactions (user_id, match_expense_id)
        SELECT '${userId}', id FROM expenses;
    `);
  });

  it('adds nullable match columns and an empty dismissed list without changing the existing suggestion', async () => {
    await up();

    expect(
      await rows(
        `SELECT user_id, match_expense_id IS NOT NULL AS has_expense, match_card_payment_id,
                match_income_id, dismissed_matches
           FROM bank_transactions`
      )
    ).toEqual([
      {
        user_id: userId,
        has_expense: true,
        match_card_payment_id: null,
        match_income_id: null,
        dismissed_matches: [],
      },
    ]);
    expect(
      await rows(
        `SELECT column_name, data_type, is_nullable
           FROM information_schema.columns
          WHERE table_name = 'bank_transactions'
            AND column_name IN ('match_card_payment_id', 'match_income_id', 'dismissed_matches')
          ORDER BY column_name`
      )
    ).toEqual([
      { column_name: 'dismissed_matches', data_type: 'jsonb', is_nullable: 'NO' },
      { column_name: 'match_card_payment_id', data_type: 'uuid', is_nullable: 'YES' },
      { column_name: 'match_income_id', data_type: 'uuid', is_nullable: 'YES' },
    ]);
  });

  it('rejects two match columns at once and a non-array dismissed list', async () => {
    await up();
    const expenseId = (await rows('SELECT id FROM expenses'))[0].id as string;
    const paymentId = (await rows('SELECT id FROM card_payments'))[0].id as string;

    await expect(
      db.query(
        `UPDATE bank_transactions
            SET match_expense_id = '${expenseId}', match_card_payment_id = '${paymentId}'`
      )
    ).rejects.toThrow();
    await expect(
      db.query('UPDATE bank_transactions SET dismissed_matches = \'{}\'::jsonb')
    ).rejects.toThrow();
  });

  it('sets a card payment or income suggestion and clears it when that record is deleted', async () => {
    await up();
    const paymentId = (await rows('SELECT id FROM card_payments'))[0].id as string;
    const incomeId = (await rows('SELECT id FROM incomes'))[0].id as string;
    await db.query(
      `UPDATE bank_transactions
          SET match_expense_id = NULL, match_card_payment_id = '${paymentId}'`
    );
    await db.query('DELETE FROM card_payments');
    expect(await rows('SELECT match_card_payment_id FROM bank_transactions')).toEqual([
      { match_card_payment_id: null },
    ]);
    await db.query(`UPDATE bank_transactions SET match_income_id = '${incomeId}'`);
    await db.query('DELETE FROM incomes');
    expect(await rows('SELECT match_income_id FROM bank_transactions')).toEqual([
      { match_income_id: null },
    ]);
  });

  it('reverts cleanly', async () => {
    await up();
    await down();

    expect(
      await rows(
        `SELECT column_name
           FROM information_schema.columns
          WHERE table_name = 'bank_transactions'
            AND column_name IN ('match_card_payment_id', 'match_income_id', 'dismissed_matches')`
      )
    ).toEqual([]);
    expect(await rows('SELECT user_id FROM bank_transactions')).toEqual([{ user_id: userId }]);
  });
});
