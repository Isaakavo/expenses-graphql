'use strict';

const PARENT_CHILD = {
  HOUSEHOLD: ['RENT', 'UTILITIES', 'SUPER_MARKET', 'HOUSE', 'HOME_MAINTENANCE', 'TECHNOLOGY', 'MORTGAGE', 'HOME_INSURANCE'],
  FAMILY: ['PARTNER', 'FAMILY_SUPPORT'],
  FOOD_AND_DRINKS: ['EATING_OUT', 'COFFEE', 'SNACKS', 'DELIVERY'],
  TRANSPORTATION: ['FUEL', 'CAR_MAINTENANCE', 'TAXI_RIDES', 'PUBLIC_TRANSPORT', 'TOLLS_PARKING', 'CAR_INSURANCE'],
  COMMUNICATION_SUBSCRIPTIONS: ['SUBSCRIPTION', 'STREAMING_SERVICES', 'MOBILE_PHONE', 'INTERNET'],
  FINANCIAL: ['SAVINGS', 'INVESTMENTS', 'RETIREMENT', 'INSURANCE', 'CREDIT_PAYMENTS', 'BANK_FEES', 'CASH_WITHDRAWAL', 'LOANS_DEBTS', 'TAXES'],
  HEALTH_WELLNESS: ['HEALTH', 'MEDICATION', 'GYM_FITNESS', 'HEALTH_INSURANCE'],
  PETS: ['PETS', 'PET_INSURANCE'],
  ENTERTAINMENT: ['MOVIES', 'VIDEO_GAMES', 'CLOTHES', 'SOCIAL_OUTINGS', 'CONCERTS'],
  TRAVEL: ['TRAVEL'],
  GIFTS: ['GIFTS'],
  STADIUM: ['BASEBALL', 'HOCKEY', 'NFL', 'SOCCER'],
  EDUCATION_DEVELOPMENT: ['COURSES', 'BOOKS', 'ACADEMIC_MATERIALS'],
  OTHERS: ['MISC', 'UNEXPECTED_EXPENSES', 'DONATIONS'],
};

// Helper function to find or create a record
async function findOrCreate(queryInterface, table, where, defaults, uuidv4) {
  const [results] = await queryInterface.sequelize.query(`SELECT id FROM ${table} WHERE ${Object.keys(where).map(key => `${key} = '${where[key]}'`).join(' AND ')} LIMIT 1;`);
  if (results.length > 0) {
    return results[0];
  }
  const id = defaults.id || uuidv4();
  await queryInterface.bulkInsert(table, [{ ...defaults, ...where, id }]);
  return { id };
}

module.exports = {
  async up(queryInterface, Sequelize) {
    // Use dynamic import for the ESM 'uuid' package inside the async function.
    const { v4: uuidv4 } = await import('uuid');

    // 1. Find or create the fallback OTHERS > MISC sub-category
    const othersCategory = await findOrCreate(queryInterface, 'categories', { name: 'OTHERS' }, { created_at: new Date(), updated_at: new Date() }, uuidv4);
    const genericSubcat = await findOrCreate(queryInterface, 'sub_categories', { name: 'MISC', category_id: othersCategory.id }, { created_at: new Date(), updated_at: new Date() }, uuidv4);

    // 2. Loop through and find or create other categories and sub-categories
    for (const [parent, children] of Object.entries(PARENT_CHILD)) {
      const category = await findOrCreate(queryInterface, 'categories', { name: parent }, { created_at: new Date(), updated_at: new Date() }, uuidv4);

      for (const child of children) {
        const subcat = await findOrCreate(queryInterface, 'sub_categories', { name: child, category_id: category.id }, { created_at: new Date(), updated_at: new Date() }, uuidv4);

        // Update existing expenses based on the old category string.
        // This will overwrite the fallback ID set by the migration.
        await queryInterface.sequelize.query(`
          UPDATE expenses
          SET sub_category_id = '${subcat.id}'
          WHERE category = '${child}'
        `);
      }
    }

    // 3. Assign the fallback sub_category_id to any expenses that couldn't be mapped
    // This query will now only affect expenses where the 'category' string didn't match anything.
    await queryInterface.sequelize.query(`
      UPDATE expenses
      SET sub_category_id = '${genericSubcat.id}'
      WHERE sub_category_id IS NULL
    `);
  },

  async down(queryInterface) {
    // The down migration can remain as is, as it's not selective.
    await queryInterface.bulkDelete('sub_categories', null, {});
    await queryInterface.bulkDelete('categories', null, {});
  },
};
