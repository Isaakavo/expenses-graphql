'use strict';

const BACKUP_TABLE = 'expense_category_backup_20261227';

const ORIGINAL_TREE = {
  HOUSEHOLD: ['BILLS', 'RENT', 'MORTGAGE', 'SUPERMARKET', 'SUPER_MARKET', 'FOOD', 'UTILITIES', 'HOME_MAINTENANCE', 'HOME_INSURANCE', 'HOUSE'],
  FOOD_AND_DRINKS: ['GROCERIES', 'DINING_OUT', 'COFFEE', 'DELIVERY', 'SNACKS', 'EATING_OUT'],
  TRANSPORTATION: ['CAR', 'FUEL', 'PUBLIC_TRANSPORT', 'TAXI_RIDES', 'CAR_MAINTENANCE', 'CAR_INSURANCE', 'TOLLS_PARKING', 'TRANSPORT'],
  COMMUNICATION_SUBSCRIPTIONS: ['COMMUNICATION', 'MOBILE_PHONE', 'INTERNET', 'STREAMING_SERVICES', 'SUBSCRIPTION', 'OTHER_SUBSCRIPTIONS'],
  FINANCIAL: ['SAVINGS', 'INVESTMENTS', 'LOANS_DEBTS', 'CREDIT_PAYMENTS', 'TAXES', 'INSURANCE'],
  HEALTH_WELLNESS: ['DOCTOR', 'MEDICATION', 'HEALTH_INSURANCE', 'GYM_FITNESS', 'PETS', 'HEALTH'],
  LIFESTYLE: ['CLOTHES', 'ENTERTAINMENT', 'SOCIAL_OUTINGS', 'GIFTS', 'TRAVEL', 'HANG_OUT', 'CONCERTS'],
  STADIUM: ['BASEBALL', 'HOCKEY', 'NFL', 'SOCCER'],
  EDUCATION_DEVELOPMENT: ['COURSES', 'BOOKS', 'ACADEMIC_MATERIALS', 'EDUCATIONAL_SOFTWARE'],
  OTHERS: ['DONATIONS', 'UNEXPECTED_EXPENSES', 'MISC', 'MONTHS_WITHOUT_INTEREST', 'FIXED_EXPENSE'],
  GENERIC: ['GENERIC'],
};

const TARGET_TREE = {
  HOUSEHOLD: ['RENT', 'UTILITIES', 'SUPER_MARKET', 'HOUSE', 'HOME_MAINTENANCE', 'TECHNOLOGY', 'MORTGAGE', 'HOME_INSURANCE'],
  FAMILY: ['PARTNER', 'FAMILY_SUPPORT'],
  FOOD_AND_DRINKS: ['EATING_OUT', 'COFFEE', 'SNACKS', 'DELIVERY'],
  TRANSPORTATION: ['FUEL', 'CAR_MAINTENANCE', 'TAXI_RIDES', 'PUBLIC_TRANSPORT', 'TOLLS_PARKING', 'CAR_INSURANCE'],
  COMMUNICATION_SUBSCRIPTIONS: ['SUBSCRIPTION', 'STREAMING_SERVICES', 'MOBILE_PHONE', 'INTERNET'],
  FINANCIAL: ['SAVINGS', 'INVESTMENTS', 'RETIREMENT', 'INSURANCE', 'CREDIT_PAYMENTS', 'BANK_FEES', 'CASH_WITHDRAWAL', 'LOANS_DEBTS', 'TAXES'],
  HEALTH_WELLNESS: ['HEALTH', 'MEDICATION', 'GYM_FITNESS', 'HEALTH_INSURANCE'],
  PETS: ['PETS', 'PET_INSURANCE'],
  ENTERTAINMENT: ['MOVIES', 'VIDEO_GAMES', 'LEISURE_BOOKS', 'CLOTHES', 'SOCIAL_OUTINGS', 'CONCERTS'],
  TRAVEL: ['TRAVEL', 'FLIGHTS', 'BAGGAGE', 'LODGING', 'TOURS', 'TRAVEL_FOOD', 'TRAVEL_TRANSPORT', 'TRAVEL_DOCUMENTS'],
  GIFTS: ['GIFTS', 'GIFTS_PARTNER', 'GIFTS_FAMILY', 'GIFTS_FRIENDS', 'GIFTS_GATHERINGS'],
  STADIUM: ['BASEBALL', 'HOCKEY', 'NFL', 'SOCCER'],
  EDUCATION_DEVELOPMENT: ['COURSES', 'BOOKS', 'ACADEMIC_MATERIALS'],
  OTHERS: ['MISC', 'UNEXPECTED_EXPENSES', 'DONATIONS'],
};

const CATEGORY_RENAMES = [['LIFESTYLE', 'ENTERTAINMENT']];
const SUB_CATEGORY_RENAMES = [['ENTERTAINMENT', 'MOVIES']];

const MERGES = [
  ['SUPERMARKET', 'SUPER_MARKET'],
  ['FOOD', 'SUPER_MARKET'],
  ['GROCERIES', 'SUPER_MARKET'],
  ['DINING_OUT', 'EATING_OUT'],
  ['HANG_OUT', 'SOCIAL_OUTINGS'],
  ['COMMUNICATION', 'MOBILE_PHONE'],
  ['OTHER_SUBSCRIPTIONS', 'SUBSCRIPTION'],
  ['DOCTOR', 'HEALTH'],
  ['MONTHS_WITHOUT_INTEREST', 'MISC'],
  ['FIXED_EXPENSE', 'MISC'],
  ['EDUCATIONAL_SOFTWARE', 'COURSES'],
  ['BILLS', 'MISC'],
  ['TRANSPORT', 'TAXI_RIDES'],
  ['CAR', 'CAR_MAINTENANCE'],
  ['GENERIC', 'MISC'],
];

const REMOVED_CATEGORIES = ['GENERIC'];

// Expenses saved after the migration can sit in sub-categories that did not exist before it
const ROLLBACK_FALLBACKS = {
  PARTNER: 'BILLS',
  FAMILY_SUPPORT: 'BILLS',
  CASH_WITHDRAWAL: 'BILLS',
  TECHNOLOGY: 'HOUSE',
  RETIREMENT: 'INSURANCE',
  PET_INSURANCE: 'INSURANCE',
  BANK_FEES: 'CREDIT_PAYMENTS',
  VIDEO_GAMES: 'MOVIES',
  LEISURE_BOOKS: 'MOVIES',
  GIFTS_PARTNER: 'GIFTS',
  GIFTS_FAMILY: 'GIFTS',
  GIFTS_FRIENDS: 'GIFTS',
  GIFTS_GATHERINGS: 'GIFTS',
  FLIGHTS: 'TRAVEL',
  BAGGAGE: 'TRAVEL',
  LODGING: 'TRAVEL',
  TOURS: 'TRAVEL',
  TRAVEL_FOOD: 'TRAVEL',
  TRAVEL_TRANSPORT: 'TRAVEL',
  TRAVEL_DOCUMENTS: 'TRAVEL',
};

const parentsOf = (tree) =>
  Object.fromEntries(Object.entries(tree).flatMap(([category, subs]) => subs.map((sub) => [sub, category])));

const renamedTo = (renames, name) => renames.find(([from]) => from === name)?.[1] ?? name;

const sequentially = (items, run) => items.reduce((done, item) => done.then(() => run(item)), Promise.resolve());

const queryRows = (sequelize, sql, replacements, transaction) =>
  sequelize.query(sql, { replacements, transaction, type: sequelize.QueryTypes.SELECT });

const run = (sequelize, sql, replacements, transaction) => sequelize.query(sql, { replacements, transaction });

const idOf = async (sequelize, sql, replacements, transaction) =>
  (await queryRows(sequelize, sql, replacements, transaction))[0]?.id;

const categoryId = (sequelize, name, transaction) =>
  idOf(sequelize, 'SELECT id FROM categories WHERE name = :name AND user_id IS NULL', { name }, transaction);

const subCategoryId = (sequelize, name, transaction) =>
  idOf(sequelize, 'SELECT id FROM sub_categories WHERE name = :name AND user_id IS NULL', { name }, transaction);

const findOrCreateCategory = async (sequelize, name, transaction) =>
  (await categoryId(sequelize, name, transaction)) ??
  idOf(
    sequelize,
    `INSERT INTO categories (id, name, created_at, updated_at)
     VALUES (gen_random_uuid(), :name, NOW(), NOW()) RETURNING id`,
    { name },
    transaction
  );

const placeSubCategory = async (sequelize, name, parentId, transaction) =>
  (await idOf(
    sequelize,
    `UPDATE sub_categories SET category_id = :parentId, updated_at = NOW()
     WHERE name = :name AND user_id IS NULL RETURNING id`,
    { name, parentId },
    transaction
  )) ??
  idOf(
    sequelize,
    `INSERT INTO sub_categories (id, name, category_id, created_at, updated_at)
     VALUES (gen_random_uuid(), :name, :parentId, NOW(), NOW()) RETURNING id`,
    { name, parentId },
    transaction
  );

const buildTree = (sequelize, tree, transaction) =>
  sequentially(Object.entries(tree), async ([category, subs]) => {
    const parentId = await findOrCreateCategory(sequelize, category, transaction);
    await sequentially(subs, (sub) => placeSubCategory(sequelize, sub, parentId, transaction));
  });

const rename = (sequelize, table, [from, to], transaction) =>
  run(
    sequelize,
    `UPDATE ${table} SET name = :to, updated_at = NOW()
     WHERE name = :from AND user_id IS NULL
       AND NOT EXISTS (SELECT 1 FROM ${table} WHERE name = :to AND user_id IS NULL)`,
    { from, to },
    transaction
  );

const mergeSubCategory = async (sequelize, [from, to], transaction) => {
  const fromId = await subCategoryId(sequelize, from, transaction);
  if (!fromId) return;
  const toId = await subCategoryId(sequelize, to, transaction);
  await run(sequelize, 'UPDATE expenses SET sub_category_id = :toId WHERE sub_category_id = :fromId', { fromId, toId }, transaction);
  await run(sequelize, 'DELETE FROM sub_categories WHERE id = :fromId', { fromId }, transaction);
};

const removeCategoryIfUnused = async (sequelize, name, transaction) => {
  const id = await categoryId(sequelize, name, transaction);
  if (!id) return;
  const [{ references }] = await queryRows(
    sequelize,
    `SELECT (SELECT COUNT(*) FROM sub_categories WHERE category_id = :id)
          + (SELECT COUNT(*) FROM category_settings WHERE category_id = :id)
          + (SELECT COUNT(*) FROM income_category_allocation WHERE category_id = :id) AS references`,
    { id },
    transaction
  );
  if (Number(references) === 0) await run(sequelize, 'DELETE FROM categories WHERE id = :id', { id }, transaction);
};

const assertKnownParents = async (sequelize, transaction) => {
  const original = parentsOf(ORIGINAL_TREE);
  const target = parentsOf(TARGET_TREE);
  const found = await queryRows(
    sequelize,
    `SELECT s.name, c.name AS parent FROM sub_categories s JOIN categories c ON c.id = s.category_id
     WHERE s.user_id IS NULL`,
    {},
    transaction
  );
  const misplaced = found.filter(({ name, parent }) => {
    const allowed = [original[name], renamedTo(CATEGORY_RENAMES, original[name]), target[name], target[renamedTo(SUB_CATEGORY_RENAMES, name)]];
    return (original[name] || target[name]) && !allowed.includes(parent);
  });
  if (misplaced.length > 0) {
    throw new Error(`Unexpected sub-categories: ${misplaced.map(({ name, parent }) => `${parent} > ${name}`).join(', ')}`);
  }
};

const backupCurrentCategories = (sequelize, transaction) =>
  run(
    sequelize,
    `CREATE TABLE IF NOT EXISTS ${BACKUP_TABLE} (
       expense_id uuid PRIMARY KEY,
       category_name varchar NOT NULL,
       sub_category_name varchar NOT NULL
     );
     INSERT INTO ${BACKUP_TABLE} (expense_id, category_name, sub_category_name)
     SELECT e.id, c.name, s.name
     FROM expenses e
     JOIN sub_categories s ON s.id = e.sub_category_id
     JOIN categories c ON c.id = s.category_id
     ON CONFLICT (expense_id) DO NOTHING`,
    {},
    transaction
  );

const backupExists = async (sequelize, transaction) =>
  (await queryRows(sequelize, 'SELECT to_regclass(:table) AS name', { table: BACKUP_TABLE }, transaction))[0].name !== null;

const deleteCategoryWithBudget = async (sequelize, name, transaction) => {
  const id = await categoryId(sequelize, name, transaction);
  if (!id) return;
  await run(sequelize, 'DELETE FROM category_settings WHERE category_id = :id', { id }, transaction);
  await run(sequelize, 'DELETE FROM income_category_allocation WHERE category_id = :id', { id }, transaction);
  await run(sequelize, 'DELETE FROM categories WHERE id = :id', { id }, transaction);
};

module.exports = {
  up: async (queryInterface) => {
    const { sequelize } = queryInterface;
    await sequelize.transaction(async (transaction) => {
      await assertKnownParents(sequelize, transaction);
      await backupCurrentCategories(sequelize, transaction);
      await sequentially(CATEGORY_RENAMES, (pair) => rename(sequelize, 'categories', pair, transaction));
      await sequentially(SUB_CATEGORY_RENAMES, (pair) => rename(sequelize, 'sub_categories', pair, transaction));
      await buildTree(sequelize, TARGET_TREE, transaction);
      await sequentially(MERGES, (pair) => mergeSubCategory(sequelize, pair, transaction));
      await sequentially(REMOVED_CATEGORIES, (name) => removeCategoryIfUnused(sequelize, name, transaction));
    });
  },

  down: async (queryInterface) => {
    const { sequelize } = queryInterface;
    await sequelize.transaction(async (transaction) => {
      if (!(await backupExists(sequelize, transaction))) return;

      await sequentially(SUB_CATEGORY_RENAMES, ([from, to]) => rename(sequelize, 'sub_categories', [to, from], transaction));
      await sequentially(CATEGORY_RENAMES, ([from, to]) => rename(sequelize, 'categories', [to, from], transaction));
      await buildTree(sequelize, ORIGINAL_TREE, transaction);

      await run(
        sequelize,
        `UPDATE expenses e SET sub_category_id = s.id
         FROM ${BACKUP_TABLE} b JOIN sub_categories s ON s.name = b.sub_category_name AND s.user_id IS NULL
         WHERE b.expense_id = e.id`,
        {},
        transaction
      );
      await sequentially(
        Object.entries(ROLLBACK_FALLBACKS).map(([from, to]) => [from, renamedTo(SUB_CATEGORY_RENAMES.map(([a, b]) => [b, a]), to)]),
        (pair) => mergeSubCategory(sequelize, pair, transaction)
      );

      const originalCategories = Object.keys(ORIGINAL_TREE);
      await sequentially(
        Object.keys(TARGET_TREE).filter((name) => !originalCategories.includes(renamedTo(CATEGORY_RENAMES.map(([a, b]) => [b, a]), name))),
        (name) => deleteCategoryWithBudget(sequelize, name, transaction)
      );
      await run(sequelize, `DROP TABLE ${BACKUP_TABLE}`, {}, transaction);
    });
  },
};
