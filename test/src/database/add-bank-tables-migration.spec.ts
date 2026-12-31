import { createRequire } from 'module';
import { Sequelize } from 'sequelize';
import { uniqueDbName } from '../repository/postgres-test-db.js';

const url = process.env.CURRENCY_MIGRATION_TEST_URL;
const migration = createRequire(import.meta.url)('../../../migrations/20261230000001-add-bank-tables.cjs');
const dbName = uniqueDbName('bank_tables_migration_test');
const userId = 'user-1';

describe.skipIf(!url)('add-bank-tables migration', () => {
  let admin: Sequelize;
  let db: Sequelize;

  const rows = async (sql: string) => (await db.query(sql))[0] as Record<string, unknown>[];
  const up = () => migration.up(db.getQueryInterface(), Sequelize);
  const down = () => migration.down(db.getQueryInterface(), Sequelize);
  const idOf = async (sql: string) => (await rows(sql))[0].id as string;

  const insertConnection = async (status = 'ACTIVE') =>
    idOf(`INSERT INTO bank_connections (
        user_id, credential_ciphertext, credential_iv, credential_auth_tag, key_version, import_start_date, status
      ) VALUES (
        '${userId}', 'cipher', 'iv', 'tag', 1, '2026-12-01', '${status}'
      ) RETURNING id`);

  const insertAccount = async (connectionId: string, providerAccountId: string, cardId: string | null = null) => {
    const cardSql = cardId ? `'${cardId}'` : 'NULL';
    return idOf(`INSERT INTO bank_accounts (user_id, connection_id, provider_account_id, name, currency, card_id)
      VALUES ('${userId}', '${connectionId}', '${providerAccountId}', 'Checking', 'USD', ${cardSql}) RETURNING id`);
  };

  const insertTransaction = async (
    accountId: string,
    providerTransactionId: string,
    links: {
      expenseId?: string;
      cardPaymentId?: string;
      incomeId?: string;
      cardId?: string;
      amountCents?: number;
    } = {}
  ) =>
    db.query(
      `INSERT INTO bank_transactions (
          user_id, account_id, card_id, provider_transaction_id, amount_cents, currency, description,
          normalized_description, status, expense_id, card_payment_id, income_id
        ) VALUES (
          '${userId}', '${accountId}', ${links.cardId ? `'${links.cardId}'` : 'NULL'}, '${providerTransactionId}',
          ${links.amountCents ?? -1250}, 'USD', 'Coffee', 'coffee', 'TO_REVIEW',
          ${links.expenseId ? `'${links.expenseId}'` : 'NULL'},
          ${links.cardPaymentId ? `'${links.cardPaymentId}'` : 'NULL'},
          ${links.incomeId ? `'${links.incomeId}'` : 'NULL'}
        )`
    );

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
      DROP TABLE IF EXISTS bank_transactions, bank_accounts, bank_sync_requests, bank_connections,
        card_payments, expenses, incomes, sub_categories, categories, "Cards" CASCADE;
      CREATE TABLE "Cards" (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        "userId" varchar(255) NOT NULL,
        bank varchar(255) NOT NULL,
        "createdAt" timestamptz NOT NULL DEFAULT NOW(),
        "updatedAt" timestamptz NOT NULL DEFAULT NOW()
      );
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
      CREATE TABLE categories (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        name varchar(255) NOT NULL
      );
      CREATE TABLE sub_categories (
        id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
        name varchar(255) NOT NULL,
        category_id uuid REFERENCES categories(id) ON DELETE CASCADE
      );
      INSERT INTO "Cards" ("userId", bank) VALUES ('${userId}', 'BofA');
      INSERT INTO expenses (user_id) VALUES ('${userId}');
      INSERT INTO incomes (user_id) VALUES ('${userId}');
      INSERT INTO card_payments (user_id) VALUES ('${userId}');
      INSERT INTO categories (name) VALUES ('Food');
      INSERT INTO sub_categories (name, category_id) SELECT 'Out', id FROM categories;
    `);
  });

  it('stores a varchar user_id and the sealed credential columns', async () => {
    await up();
    await insertConnection();

    expect(
      await rows(
        `SELECT user_id, credential_ciphertext, key_version, import_start_date, status,
                synced_through, history_delivered_from, last_errors
           FROM bank_connections`
      )
    ).toEqual([
      {
        user_id: userId,
        credential_ciphertext: 'cipher',
        key_version: 1,
        import_start_date: '2026-12-01',
        status: 'ACTIVE',
        synced_through: null,
        history_delivered_from: null,
        last_errors: null,
      },
    ]);
    expect(
      await rows(
        `SELECT data_type, character_maximum_length
           FROM information_schema.columns
          WHERE table_name = 'bank_connections' AND column_name = 'user_id'`
      )
    ).toEqual([{ data_type: 'character varying', character_maximum_length: 255 }]);
  });

  it('keeps one live connection per user and refuses an unknown status', async () => {
    await up();
    await insertConnection('ACTIVE');
    await expect(insertConnection('NEEDS_ATTENTION')).rejects.toThrow(/Validation error|duplicate key/);
    await insertConnection('REVOKED');
    await expect(insertConnection('BROKEN')).rejects.toThrow(/check constraint/);
  });

  it('records a sync request and cascades it with the connection', async () => {
    await up();
    const connectionId = await insertConnection();
    await db.query(
      `INSERT INTO bank_sync_requests (user_id, connection_id, kind) VALUES ('${userId}', '${connectionId}', 'DAILY')`
    );
    await expect(
      db.query(
        `INSERT INTO bank_sync_requests (user_id, connection_id, kind) VALUES ('${userId}', '${connectionId}', 'TIMER')`
      )
    ).rejects.toThrow(/check constraint/);

    expect(await rows('SELECT kind, http_status FROM bank_sync_requests')).toEqual([
      { kind: 'DAILY', http_status: null },
    ]);
    await db.query('DELETE FROM bank_connections');
    expect(await rows('SELECT id FROM bank_sync_requests')).toEqual([]);
  });

  it('maps a provider account to a card and unmaps the card when it is deleted', async () => {
    await up();
    const connectionId = await insertConnection();
    const cardId = await idOf('SELECT id FROM "Cards" LIMIT 1');
    await insertAccount(connectionId, 'acct-1', cardId);
    await expect(insertAccount(connectionId, 'acct-1')).rejects.toThrow(/Validation error|duplicate key/);

    expect(await rows('SELECT provider_account_id, card_id, import_enabled FROM bank_accounts')).toEqual([
      { provider_account_id: 'acct-1', card_id: cardId, import_enabled: true },
    ]);
    await db.query('DELETE FROM "Cards"');
    expect(await rows('SELECT card_id FROM bank_accounts')).toEqual([{ card_id: null }]);
  });

  it('stores signed cents and keeps one provider transaction id per account', async () => {
    await up();
    const accountId = await insertAccount(await insertConnection(), 'acct-1');
    await insertTransaction(accountId, 'txn-1');
    await expect(insertTransaction(accountId, 'txn-1')).rejects.toThrow(/Validation error|duplicate key/);
    await expect(db.query('UPDATE bank_transactions SET status = \'WAITING\'')).rejects.toThrow(/check constraint/);
    expect(await rows('SELECT amount_cents, pending, status, posted_on FROM bank_transactions')).toEqual([
      { amount_cents: '-1250', pending: false, status: 'TO_REVIEW', posted_on: null },
    ]);
  });

  it('links at most one ledger row and ignores a repeated live expense link', async () => {
    await up();
    const accountId = await insertAccount(await insertConnection(), 'acct-1');
    const expenseId = await idOf('SELECT id FROM expenses LIMIT 1');
    const paymentId = await idOf('SELECT id FROM card_payments LIMIT 1');
    await insertTransaction(accountId, 'txn-1', { expenseId });
    await expect(insertTransaction(accountId, 'txn-2', { expenseId })).rejects.toThrow(/Validation error|duplicate key/);
    await db.query('UPDATE bank_transactions SET status = \'IGNORED\' WHERE provider_transaction_id = \'txn-1\'');
    await insertTransaction(accountId, 'txn-2', { expenseId });
    await expect(insertTransaction(accountId, 'txn-3', { expenseId, cardPaymentId: paymentId })).rejects.toThrow(
      /check constraint/
    );

    await db.query('DELETE FROM expenses');
    expect(await rows('SELECT expense_id FROM bank_transactions WHERE provider_transaction_id = \'txn-2\'')).toEqual([
      { expense_id: null },
    ]);
  });

  it('lets a card-payment pair share a payment and rejects a third live row', async () => {
    await up();
    const accountId = await insertAccount(await insertConnection(), 'acct-1');
    const paymentId = await idOf('SELECT id FROM card_payments LIMIT 1');
    await insertTransaction(accountId, 'txn-out', { cardPaymentId: paymentId, amountCents: -1250 });
    await insertTransaction(accountId, 'txn-in', { cardPaymentId: paymentId, amountCents: 1250 });
    await expect(
      insertTransaction(accountId, 'txn-third', { cardPaymentId: paymentId, amountCents: -400 })
    ).rejects.toThrow(/Validation error|duplicate key/);

    await db.query('UPDATE bank_transactions SET status = \'IGNORED\' WHERE provider_transaction_id = \'txn-out\'');
    await insertTransaction(accountId, 'txn-third', { cardPaymentId: paymentId, amountCents: -400 });
    expect(
      await rows(
        `SELECT provider_transaction_id FROM bank_transactions
          WHERE card_payment_id = '${paymentId}' AND status <> 'IGNORED'
          ORDER BY provider_transaction_id`
      )
    ).toEqual([{ provider_transaction_id: 'txn-in' }, { provider_transaction_id: 'txn-third' }]);
  });

  it('clears both suggestion fields when the category or subcategory is deleted', async () => {
    await up();
    const accountId = await insertAccount(await insertConnection(), 'acct-1');
    const categoryId = await idOf('SELECT id FROM categories LIMIT 1');
    const subcategoryId = await idOf('SELECT id FROM sub_categories LIMIT 1');
    await insertTransaction(accountId, 'txn-1');
    await db.query(
      `UPDATE bank_transactions
          SET suggested_category_id = '${categoryId}', suggested_subcategory_id = '${subcategoryId}'`
    );

    await db.query('DELETE FROM sub_categories');
    expect(
      await rows('SELECT suggested_category_id, suggested_subcategory_id FROM bank_transactions')
    ).toEqual([{ suggested_category_id: null, suggested_subcategory_id: null }]);

    await db.query(`INSERT INTO sub_categories (id, name, category_id) VALUES ('${subcategoryId}', 'Out', '${categoryId}')`);
    await db.query(
      `UPDATE bank_transactions
          SET suggested_category_id = '${categoryId}', suggested_subcategory_id = '${subcategoryId}'`
    );
    await db.query('DELETE FROM categories');
    expect(
      await rows('SELECT suggested_category_id, suggested_subcategory_id FROM bank_transactions')
    ).toEqual([{ suggested_category_id: null, suggested_subcategory_id: null }]);
  });

  it('keeps a linked transaction and its expense when the account is deleted', async () => {
    await up();
    const cardId = await idOf('SELECT id FROM "Cards" LIMIT 1');
    const accountId = await insertAccount(await insertConnection(), 'acct-1', cardId);
    const expenseId = await idOf('SELECT id FROM expenses LIMIT 1');
    await insertTransaction(accountId, 'txn-1', { expenseId, cardId });

    await db.query(`DELETE FROM bank_accounts WHERE id = '${accountId}'`);

    expect(
      await rows(
        'SELECT account_id, card_id, expense_id, provider_transaction_id FROM bank_transactions'
      )
    ).toEqual([
      { account_id: null, card_id: cardId, expense_id: expenseId, provider_transaction_id: 'txn-1' },
    ]);
    expect(await rows('SELECT id FROM expenses')).toEqual([{ id: expenseId }]);

    await db.query('DELETE FROM "Cards"');
    expect(await rows('SELECT card_id, expense_id FROM bank_transactions')).toEqual([
      { card_id: null, expense_id: expenseId },
    ]);
    expect(await rows('SELECT id FROM expenses')).toEqual([{ id: expenseId }]);
  });

  it('reverts cleanly', async () => {
    await up();
    await down();

    expect(await rows('SELECT to_regclass(\'bank_connections\') AS connections')).toEqual([{ connections: null }]);
    expect(await rows('SELECT to_regclass(\'bank_transactions\') AS transactions')).toEqual([{ transactions: null }]);
    expect(await rows('SELECT bank FROM "Cards"')).toEqual([{ bank: 'BofA' }]);
  });
});
