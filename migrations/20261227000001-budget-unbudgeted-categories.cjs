'use strict';

const SETTINGS_BACKUP = 'category_settings_backup_20261227';
const ALLOCATIONS_BACKUP = 'income_category_allocation_backup_20261227';

const SHARES = [
  { category: 'FAMILY', source: 'HOUSEHOLD', share: 0.08 },
  { category: 'PETS', source: 'HOUSEHOLD', share: 0.02 },
  { category: 'TRAVEL', source: 'ENTERTAINMENT', share: 0.02 },
  { category: 'GIFTS', source: 'ENTERTAINMENT', share: 0.01 },
];

const sequentially = (items, run) => items.reduce((done, item) => done.then(() => run(item)), Promise.resolve());

const ids = async (sequelize, { category, source }, transaction) => {
  const rows = await sequelize.query(
    'SELECT name, id FROM categories WHERE user_id IS NULL AND name IN (:names)',
    { replacements: { names: [category, source] }, transaction, type: sequelize.QueryTypes.SELECT }
  );
  const byName = Object.fromEntries(rows.map(({ name, id }) => [name, id]));
  return { categoryId: byName[category], sourceId: byName[source] };
};

// The share comes out of the source category and shrinks to whatever it has left, so no total passes 100%
const moveSettingShare = (sequelize, { categoryId, sourceId, share }, transaction) =>
  sequelize.query(
    `WITH plan AS (
       SELECT s.user_id, LEAST(:share, s.percentage) AS cut
       FROM category_settings s
       WHERE s.category_id = :sourceId
         AND NOT EXISTS (SELECT 1 FROM category_settings t WHERE t.user_id = s.user_id AND t.category_id = :categoryId)
     ),
     cut_source AS (
       UPDATE category_settings s SET percentage = s.percentage - plan.cut, updated_at = NOW()
       FROM plan WHERE s.user_id = plan.user_id AND s.category_id = :sourceId
     )
     INSERT INTO category_settings (id, user_id, category_id, percentage, created_at, updated_at)
     SELECT gen_random_uuid(), user_id, :categoryId, cut, NOW(), NOW() FROM plan`,
    { replacements: { categoryId, sourceId, share }, transaction }
  );

const moveAllocationShare = (sequelize, { categoryId, sourceId, share }, transaction) =>
  sequelize.query(
    `WITH plan AS (
       SELECT a.id, a.user_id, a.income_id, i.total, LEAST(:share, a.percentage) AS cut
       FROM income_category_allocation a JOIN incomes i ON i.id = a.income_id
       WHERE a.category_id = :sourceId
         AND NOT EXISTS (
           SELECT 1 FROM income_category_allocation t WHERE t.income_id = a.income_id AND t.category_id = :categoryId
         )
     ),
     cut_source AS (
       UPDATE income_category_allocation a
       SET percentage = a.percentage - plan.cut, amount_allocated = plan.total * (a.percentage - plan.cut), updated_at = NOW()
       FROM plan WHERE a.id = plan.id
     )
     INSERT INTO income_category_allocation (id, user_id, income_id, category_id, percentage, amount_allocated, created_at, updated_at)
     SELECT gen_random_uuid(), user_id, income_id, :categoryId, cut, total * cut, NOW(), NOW() FROM plan`,
    { replacements: { categoryId, sourceId, share }, transaction }
  );

const backupBudgets = async (sequelize, transaction) => {
  await sequelize.query(`CREATE TABLE IF NOT EXISTS ${SETTINGS_BACKUP} AS SELECT * FROM category_settings`, { transaction });
  await sequelize.query(`CREATE TABLE IF NOT EXISTS ${ALLOCATIONS_BACKUP} AS SELECT * FROM income_category_allocation`, {
    transaction,
  });
};

const backupExists = async (sequelize, transaction) =>
  (
    await sequelize.query('SELECT to_regclass(:table) AS name', {
      replacements: { table: SETTINGS_BACKUP },
      transaction,
      type: sequelize.QueryTypes.SELECT,
    })
  )[0].name !== null;

const resolvedShares = async (sequelize, transaction) =>
  (
    await SHARES.reduce(
      async (done, entry) => [...(await done), { ...entry, ...(await ids(sequelize, entry, transaction)) }],
      Promise.resolve([])
    )
  ).filter(({ categoryId, sourceId }) => categoryId && sourceId);

const realignAmounts = (sequelize, transaction) =>
  sequelize.query(
    `UPDATE income_category_allocation a SET amount_allocated = i.total * a.percentage, updated_at = NOW()
     FROM incomes i
     WHERE i.id = a.income_id AND a.amount_allocated <> i.total * a.percentage`,
    { transaction }
  );

// Budgets are built only from income_category_allocation, so a category without a row there hides its spending;
// a missing row gets its setting's share only while the income stays at or below 100%
const addMissingBudgets = async (sequelize, transaction) => {
  await sequelize.query(
    `INSERT INTO category_settings (id, user_id, category_id, percentage, created_at, updated_at)
     SELECT gen_random_uuid(), u.user_id, c.id, 0, NOW(), NOW()
     FROM (SELECT DISTINCT user_id FROM category_settings) u
     CROSS JOIN categories c
     WHERE c.user_id IS NULL
       AND NOT EXISTS (SELECT 1 FROM category_settings cs WHERE cs.user_id = u.user_id AND cs.category_id = c.id)`,
    { transaction }
  );
  await sequelize.query(
    `WITH budgets AS (
       SELECT a.user_id, a.income_id, i.total, SUM(a.percentage) AS allocated
       FROM income_category_allocation a JOIN incomes i ON i.id = a.income_id
       GROUP BY a.user_id, a.income_id, i.total
     ),
     missing AS (
       SELECT b.user_id, b.income_id, b.total, b.allocated, cs.category_id, cs.percentage,
         SUM(cs.percentage) OVER (PARTITION BY b.income_id ORDER BY cs.percentage DESC, cs.category_id) - cs.percentage AS claimed_before
       FROM budgets b
       JOIN category_settings cs ON cs.user_id = b.user_id
       WHERE NOT EXISTS (
         SELECT 1 FROM income_category_allocation a WHERE a.income_id = b.income_id AND a.category_id = cs.category_id
       )
     )
     INSERT INTO income_category_allocation (id, user_id, income_id, category_id, percentage, amount_allocated, created_at, updated_at)
     SELECT gen_random_uuid(), user_id, income_id, category_id, f.percentage, total * f.percentage, NOW(), NOW()
     FROM missing
     CROSS JOIN LATERAL (SELECT GREATEST(LEAST(percentage, 1 - allocated - claimed_before), 0) AS percentage) f`,
    { transaction }
  );
};

module.exports = {
  up: async (queryInterface) => {
    const { sequelize } = queryInterface;
    await sequelize.transaction(async (transaction) => {
      await backupBudgets(sequelize, transaction);
      const shares = await resolvedShares(sequelize, transaction);
      await sequentially(shares, (entry) => moveSettingShare(sequelize, entry, transaction));
      await sequentially(shares, (entry) => moveAllocationShare(sequelize, entry, transaction));
      await addMissingBudgets(sequelize, transaction);
      await realignAmounts(sequelize, transaction);
    });
  },

  down: async (queryInterface) => {
    const { sequelize } = queryInterface;
    await sequelize.transaction(async (transaction) => {
      if (!(await backupExists(sequelize, transaction))) return;
      await sequelize.query(
        `CREATE TEMP TABLE incomes_after_migration ON COMMIT DROP AS
           SELECT DISTINCT income_id FROM income_category_allocation
           WHERE income_id NOT IN (SELECT income_id FROM ${ALLOCATIONS_BACKUP});
         DELETE FROM income_category_allocation;
         INSERT INTO income_category_allocation
           SELECT b.* FROM ${ALLOCATIONS_BACKUP} b WHERE EXISTS (SELECT 1 FROM incomes i WHERE i.id = b.income_id);
         DELETE FROM category_settings;
         INSERT INTO category_settings SELECT * FROM ${SETTINGS_BACKUP};
         INSERT INTO income_category_allocation (id, user_id, income_id, category_id, percentage, amount_allocated, created_at, updated_at)
           SELECT gen_random_uuid(), cs.user_id, i.id, cs.category_id, cs.percentage, i.total * cs.percentage, NOW(), NOW()
           FROM incomes_after_migration later
           JOIN incomes i ON i.id = later.income_id
           JOIN category_settings cs ON cs.user_id::text = i.user_id::text;
         DROP TABLE ${ALLOCATIONS_BACKUP}, ${SETTINGS_BACKUP};`,
        { transaction }
      );
    });
  },
};
