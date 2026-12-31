'use strict';

module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query('SET LOCAL lock_timeout = \'5s\'', { transaction });

      await queryInterface.createTable(
        'bank_connections',
        {
          id: {
            type: Sequelize.UUID,
            primaryKey: true,
            defaultValue: Sequelize.literal('gen_random_uuid()'),
          },
          user_id: { type: Sequelize.STRING(255), allowNull: false },
          credential_ciphertext: { type: Sequelize.TEXT, allowNull: false },
          credential_iv: { type: Sequelize.STRING(255), allowNull: false },
          credential_auth_tag: { type: Sequelize.STRING(255), allowNull: false },
          key_version: { type: Sequelize.INTEGER, allowNull: false },
          import_start_date: { type: Sequelize.DATEONLY, allowNull: false },
          status: { type: Sequelize.STRING(32), allowNull: false },
          synced_through: { type: Sequelize.DATEONLY, allowNull: true },
          history_delivered_from: { type: Sequelize.DATEONLY, allowNull: true },
          last_synced_at: { type: Sequelize.DATE, allowNull: true },
          last_errors: { type: Sequelize.TEXT, allowNull: true },
          sync_lease_until: { type: Sequelize.DATE, allowNull: true },
          created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
          updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
        },
        { transaction }
      );
      await queryInterface.sequelize.query(
        `ALTER TABLE bank_connections
           ADD CONSTRAINT bank_connections_status_check
             CHECK (status IN ('ACTIVE', 'NEEDS_ATTENTION', 'REVOKED', 'PAYMENT_REQUIRED'))`,
        { transaction }
      );
      await queryInterface.addIndex('bank_connections', ['user_id'], {
        name: 'bank_connections_user_id_idx',
        transaction,
      });
      await queryInterface.sequelize.query(
        `CREATE UNIQUE INDEX bank_connections_one_live_idx
           ON bank_connections (user_id)
           WHERE status IN ('ACTIVE', 'NEEDS_ATTENTION', 'PAYMENT_REQUIRED')`,
        { transaction }
      );

      await queryInterface.createTable(
        'bank_sync_requests',
        {
          id: {
            type: Sequelize.UUID,
            primaryKey: true,
            defaultValue: Sequelize.literal('gen_random_uuid()'),
          },
          user_id: { type: Sequelize.STRING(255), allowNull: false },
          connection_id: {
            type: Sequelize.UUID,
            allowNull: false,
            references: { model: 'bank_connections', key: 'id' },
            onDelete: 'CASCADE',
          },
          kind: { type: Sequelize.STRING(16), allowNull: false },
          requested_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
          http_status: { type: Sequelize.INTEGER, allowNull: true },
        },
        { transaction }
      );
      await queryInterface.sequelize.query(
        `ALTER TABLE bank_sync_requests
           ADD CONSTRAINT bank_sync_requests_kind_check
             CHECK (kind IN ('DAILY', 'MANUAL', 'BACKFILL'))`,
        { transaction }
      );
      await queryInterface.addIndex('bank_sync_requests', ['user_id', 'requested_at'], {
        name: 'bank_sync_requests_user_id_requested_at_idx',
        transaction,
      });
      await queryInterface.addIndex('bank_sync_requests', ['connection_id'], {
        name: 'bank_sync_requests_connection_id_idx',
        transaction,
      });

      await queryInterface.createTable(
        'bank_accounts',
        {
          id: {
            type: Sequelize.UUID,
            primaryKey: true,
            defaultValue: Sequelize.literal('gen_random_uuid()'),
          },
          user_id: { type: Sequelize.STRING(255), allowNull: false },
          connection_id: {
            type: Sequelize.UUID,
            allowNull: false,
            references: { model: 'bank_connections', key: 'id' },
            onDelete: 'CASCADE',
          },
          provider_account_id: { type: Sequelize.STRING(255), allowNull: false },
          name: { type: Sequelize.STRING(255), allowNull: false },
          currency: { type: Sequelize.CHAR(3), allowNull: false },
          card_id: {
            type: Sequelize.UUID,
            allowNull: true,
            references: { model: 'Cards', key: 'id' },
            onDelete: 'SET NULL',
          },
          balance_cents: { type: Sequelize.BIGINT, allowNull: true },
          balance_at: { type: Sequelize.DATE, allowNull: true },
          import_enabled: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: true },
          created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
          updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
        },
        { transaction }
      );
      await queryInterface.addConstraint('bank_accounts', {
        fields: ['connection_id', 'provider_account_id'],
        type: 'unique',
        name: 'bank_accounts_connection_provider_account_id_key',
        transaction,
      });
      await queryInterface.addIndex('bank_accounts', ['user_id'], {
        name: 'bank_accounts_user_id_idx',
        transaction,
      });
      await queryInterface.addIndex('bank_accounts', ['card_id'], {
        name: 'bank_accounts_card_id_idx',
        transaction,
      });

      await queryInterface.createTable(
        'bank_transactions',
        {
          id: {
            type: Sequelize.UUID,
            primaryKey: true,
            defaultValue: Sequelize.literal('gen_random_uuid()'),
          },
          user_id: { type: Sequelize.STRING(255), allowNull: false },
          account_id: {
            type: Sequelize.UUID,
            allowNull: true,
            references: { model: 'bank_accounts', key: 'id' },
            onDelete: 'SET NULL',
          },
          card_id: {
            type: Sequelize.UUID,
            allowNull: true,
            references: { model: 'Cards', key: 'id' },
            onDelete: 'SET NULL',
          },
          provider_transaction_id: { type: Sequelize.STRING(255), allowNull: false },
          amount_cents: { type: Sequelize.BIGINT, allowNull: false },
          currency: { type: Sequelize.CHAR(3), allowNull: false },
          description: { type: Sequelize.TEXT, allowNull: false },
          normalized_description: { type: Sequelize.TEXT, allowNull: false },
          posted_on: { type: Sequelize.DATEONLY, allowNull: true },
          pending: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
          status: { type: Sequelize.STRING(16), allowNull: false },
          suggested_kind: { type: Sequelize.STRING(32), allowNull: true },
          suggested_category_id: {
            type: Sequelize.UUID,
            allowNull: true,
            references: { model: 'categories', key: 'id' },
            onDelete: 'SET NULL',
          },
          suggested_subcategory_id: {
            type: Sequelize.UUID,
            allowNull: true,
            references: { model: 'sub_categories', key: 'id' },
            onDelete: 'SET NULL',
          },
          pair_id: { type: Sequelize.UUID, allowNull: true },
          expense_id: {
            type: Sequelize.UUID,
            allowNull: true,
            references: { model: 'expenses', key: 'id' },
            onDelete: 'SET NULL',
          },
          card_payment_id: {
            type: Sequelize.UUID,
            allowNull: true,
            references: { model: 'card_payments', key: 'id' },
            onDelete: 'SET NULL',
          },
          income_id: {
            type: Sequelize.UUID,
            allowNull: true,
            references: { model: 'incomes', key: 'id' },
            onDelete: 'SET NULL',
          },
          match_expense_id: {
            type: Sequelize.UUID,
            allowNull: true,
            references: { model: 'expenses', key: 'id' },
            onDelete: 'SET NULL',
          },
          confirmed_amount_cents: { type: Sequelize.BIGINT, allowNull: true },
          created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
          updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
        },
        { transaction }
      );
      await queryInterface.sequelize.query(
        `CREATE UNIQUE INDEX bank_transactions_account_provider_transaction_id_key
           ON bank_transactions (account_id, provider_transaction_id)
           WHERE account_id IS NOT NULL`,
        { transaction }
      );
      await queryInterface.sequelize.query(
        `ALTER TABLE bank_transactions
           ADD CONSTRAINT bank_transactions_status_check
             CHECK (status IN ('TO_REVIEW', 'LINKED', 'IMPORTED', 'IGNORED', 'REMOVED', 'NEEDS_DATE')),
           ADD CONSTRAINT bank_transactions_suggested_kind_check
             CHECK (suggested_kind IS NULL OR suggested_kind IN (
               'EXPENSE', 'CARD_PAYMENT', 'INCOME', 'REFUND', 'SAVINGS_TRANSFER', 'OTHER_INFLOW'
             )),
           ADD CONSTRAINT bank_transactions_one_link_check
             CHECK (
               (CASE WHEN expense_id IS NULL THEN 0 ELSE 1 END)
               + (CASE WHEN card_payment_id IS NULL THEN 0 ELSE 1 END)
               + (CASE WHEN income_id IS NULL THEN 0 ELSE 1 END)
               <= 1
             ),
           ADD CONSTRAINT bank_transactions_suggestion_check
             CHECK ((suggested_category_id IS NULL) = (suggested_subcategory_id IS NULL))`,
        { transaction }
      );
      await queryInterface.addIndex('bank_transactions', ['user_id', 'status'], {
        name: 'bank_transactions_user_id_status_idx',
        transaction,
      });
      await queryInterface.addIndex('bank_transactions', ['account_id'], {
        name: 'bank_transactions_account_id_idx',
        transaction,
      });
      await queryInterface.addIndex('bank_transactions', ['card_id'], {
        name: 'bank_transactions_card_id_idx',
        transaction,
      });
      await queryInterface.addIndex('bank_transactions', ['pair_id'], {
        name: 'bank_transactions_pair_id_idx',
        transaction,
      });
      await queryInterface.sequelize.query(
        `CREATE UNIQUE INDEX bank_transactions_expense_id_active_idx
           ON bank_transactions (expense_id)
           WHERE expense_id IS NOT NULL AND status <> 'IGNORED'`,
        { transaction }
      );
      await queryInterface.sequelize.query(
        `CREATE UNIQUE INDEX bank_transactions_card_payment_id_active_idx
           ON bank_transactions (card_payment_id, (amount_cents > 0))
           WHERE card_payment_id IS NOT NULL AND status <> 'IGNORED'`,
        { transaction }
      );
      await queryInterface.sequelize.query(
        `CREATE UNIQUE INDEX bank_transactions_income_id_active_idx
           ON bank_transactions (income_id)
           WHERE income_id IS NOT NULL AND status <> 'IGNORED'`,
        { transaction }
      );
      await queryInterface.sequelize.query(
        `CREATE OR REPLACE FUNCTION bank_transactions_clear_suggestion() RETURNS trigger AS $$
         BEGIN
           IF TG_TABLE_NAME = 'categories' THEN
             UPDATE bank_transactions
                SET suggested_category_id = NULL, suggested_subcategory_id = NULL
              WHERE suggested_category_id = OLD.id;
           ELSE
             UPDATE bank_transactions
                SET suggested_category_id = NULL, suggested_subcategory_id = NULL
              WHERE suggested_subcategory_id = OLD.id;
           END IF;
           RETURN OLD;
         END;
         $$ LANGUAGE plpgsql`,
        { transaction }
      );
      await queryInterface.sequelize.query(
        'DROP TRIGGER IF EXISTS bank_transactions_clear_suggestion_on_category ON categories',
        { transaction }
      );
      await queryInterface.sequelize.query(
        `CREATE TRIGGER bank_transactions_clear_suggestion_on_category
           BEFORE DELETE ON categories
           FOR EACH ROW EXECUTE PROCEDURE bank_transactions_clear_suggestion()`,
        { transaction }
      );
      await queryInterface.sequelize.query(
        'DROP TRIGGER IF EXISTS bank_transactions_clear_suggestion_on_subcategory ON sub_categories',
        { transaction }
      );
      await queryInterface.sequelize.query(
        `CREATE TRIGGER bank_transactions_clear_suggestion_on_subcategory
           BEFORE DELETE ON sub_categories
           FOR EACH ROW EXECUTE PROCEDURE bank_transactions_clear_suggestion()`,
        { transaction }
      );
    });
  },

  down: async (queryInterface) => {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query('SET LOCAL lock_timeout = \'5s\'', { transaction });
      await queryInterface.sequelize.query(
        'DROP TRIGGER IF EXISTS bank_transactions_clear_suggestion_on_category ON categories',
        { transaction }
      );
      await queryInterface.sequelize.query(
        'DROP TRIGGER IF EXISTS bank_transactions_clear_suggestion_on_subcategory ON sub_categories',
        { transaction }
      );
      await queryInterface.sequelize.query(
        'DROP FUNCTION IF EXISTS bank_transactions_clear_suggestion()',
        { transaction }
      );
      await queryInterface.sequelize.query(
        'DROP INDEX IF EXISTS bank_transactions_card_payment_id_active_idx',
        { transaction }
      );
      await queryInterface.sequelize.query(
        'DROP INDEX IF EXISTS bank_transactions_account_provider_transaction_id_key',
        { transaction }
      );
      await queryInterface.sequelize.query(
        'ALTER TABLE IF EXISTS bank_transactions DROP CONSTRAINT IF EXISTS bank_transactions_account_id_fkey',
        { transaction }
      );
      await queryInterface.sequelize.query(
        'ALTER TABLE IF EXISTS bank_transactions DROP CONSTRAINT IF EXISTS bank_transactions_card_id_fkey',
        { transaction }
      );
      await queryInterface.sequelize.query(
        'ALTER TABLE IF EXISTS bank_transactions DROP COLUMN IF EXISTS card_id',
        { transaction }
      );
      await queryInterface.dropTable('bank_transactions', { transaction });
      await queryInterface.dropTable('bank_accounts', { transaction });
      await queryInterface.dropTable('bank_sync_requests', { transaction });
      await queryInterface.dropTable('bank_connections', { transaction });
    });
  },
};
