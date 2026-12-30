'use strict';

const OBSOLETE_BACKUPS = [
  'expense_category_backup_20261227',
  'category_settings_backup_20261227',
  'income_category_allocation_backup_20261227',
];

const TABLES = [
  { table: 'categories', ownerColumns: 'user_id, name', ownerIndex: 'categories_owner_name_unique' },
  { table: 'sub_categories', ownerColumns: 'category_id, name', ownerIndex: 'sub_categories_parent_name_unique' },
];

// Legacy databases may hold the global name unique as a constraint or as a bare index, under any name
const dropNameUniques = (table) => `
  DO $$
  DECLARE item record;
  BEGIN
    FOR item IN
      SELECT con.conname
      FROM pg_constraint con
      JOIN pg_attribute att ON att.attrelid = con.conrelid AND att.attnum = ANY (con.conkey)
      WHERE con.conrelid = '${table}'::regclass AND con.contype = 'u'
      GROUP BY con.conname
      HAVING array_agg(att.attname::text) = ARRAY['name']
    LOOP
      EXECUTE format('ALTER TABLE ${table} DROP CONSTRAINT %I', item.conname);
    END LOOP;
    FOR item IN
      SELECT cls.relname
      FROM pg_index idx
      JOIN pg_class cls ON cls.oid = idx.indexrelid
      JOIN pg_attribute att ON att.attrelid = idx.indrelid AND att.attnum = ANY (idx.indkey)
      WHERE idx.indrelid = '${table}'::regclass AND idx.indisunique AND NOT idx.indisprimary
        AND NOT EXISTS (SELECT 1 FROM pg_constraint con WHERE con.conindid = idx.indexrelid)
      GROUP BY cls.relname
      HAVING array_agg(att.attname::text) = ARRAY['name']
    LOOP
      EXECUTE format('DROP INDEX %I', item.relname);
    END LOOP;
  END $$;
`;

const up = (table, ownerColumns, ownerIndex) => `
  ALTER TABLE ${table}
    ADD COLUMN key varchar(255),
    ADD COLUMN icon varchar(255),
    ADD COLUMN archived_at timestamptz;
  UPDATE ${table} SET key = name WHERE user_id IS NULL;
  ALTER TABLE ${table} ADD CONSTRAINT ${table}_key_only_system CHECK ((key IS NOT NULL) = (user_id IS NULL));
  CREATE UNIQUE INDEX ${table}_key_unique ON ${table} (key);
  ${dropNameUniques(table)}
  CREATE UNIQUE INDEX ${ownerIndex} ON ${table} (${ownerColumns}) NULLS NOT DISTINCT;
`;

const down = (table, ownerIndex) => `
  DROP INDEX ${ownerIndex};
  ALTER TABLE ${table} ADD CONSTRAINT ${table}_name_key UNIQUE (name);
  DROP INDEX ${table}_key_unique;
  ALTER TABLE ${table}
    DROP CONSTRAINT ${table}_key_only_system,
    DROP COLUMN key,
    DROP COLUMN icon,
    DROP COLUMN archived_at;
`;

const createPreferences = `
  CREATE TABLE user_category_preferences (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id uuid NOT NULL,
    category_id uuid REFERENCES categories (id) ON DELETE CASCADE,
    sub_category_id uuid REFERENCES sub_categories (id) ON DELETE CASCADE,
    custom_name varchar(255),
    icon varchar(255),
    hidden_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CONSTRAINT user_category_preferences_one_target CHECK ((category_id IS NULL) <> (sub_category_id IS NULL))
  );
  CREATE UNIQUE INDEX user_category_preferences_category_unique
    ON user_category_preferences (user_id, category_id) WHERE category_id IS NOT NULL;
  CREATE UNIQUE INDEX user_category_preferences_sub_category_unique
    ON user_category_preferences (user_id, sub_category_id) WHERE sub_category_id IS NOT NULL;
`;

const dropLegacy = `
  ALTER TABLE expenses DROP COLUMN IF EXISTS category;
  ${OBSOLETE_BACKUPS.map((table) => `DROP TABLE IF EXISTS ${table};`).join('\n  ')}
`;

// The legacy column held the sub-category name before sub_category_id existed, so that name is its best rebuild
const restoreLegacyColumn = `
  ALTER TABLE expenses ADD COLUMN category varchar(255);
  UPDATE expenses e SET category = sc.name FROM sub_categories sc WHERE sc.id = e.sub_category_id;
`;

const runInOrder = (sequelize, statements, transaction) =>
  statements.reduce(
    (previous, sql) => previous.then(() => sequelize.query(sql, { transaction })),
    Promise.resolve()
  );

module.exports = {
  up: async (queryInterface) => {
    const { sequelize } = queryInterface;
    await sequelize.transaction(async (transaction) => {
      await sequelize.query('SET LOCAL lock_timeout = \'5s\'', { transaction });
      await runInOrder(
        sequelize,
        [
          ...TABLES.map(({ table, ownerColumns, ownerIndex }) => up(table, ownerColumns, ownerIndex)),
          createPreferences,
          dropLegacy,
        ],
        transaction
      );
    });
  },

  down: async (queryInterface) => {
    const { sequelize } = queryInterface;
    await sequelize.transaction(async (transaction) => {
      await sequelize.query('SET LOCAL lock_timeout = \'5s\'', { transaction });
      await runInOrder(
        sequelize,
        [
          restoreLegacyColumn,
          'DROP TABLE user_category_preferences;',
          ...TABLES.map(({ table, ownerIndex }) => down(table, ownerIndex)),
        ],
        transaction
      );
    });
  },
};
