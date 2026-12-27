'use strict';

// Budgets are built only from income_category_allocation, so a category without a row there hides its spending
module.exports = {
  up: async (queryInterface) => {
    const { sequelize } = queryInterface;
    await sequelize.transaction(async (transaction) => {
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
        `INSERT INTO income_category_allocation (id, user_id, income_id, category_id, percentage, amount_allocated, created_at, updated_at)
         SELECT gen_random_uuid(), i.user_id, i.income_id, cs.category_id, 0, 0, NOW(), NOW()
         FROM (SELECT DISTINCT user_id, income_id FROM income_category_allocation) i
         JOIN category_settings cs ON cs.user_id = i.user_id AND cs.percentage = 0
         WHERE NOT EXISTS (
           SELECT 1 FROM income_category_allocation a WHERE a.income_id = i.income_id AND a.category_id = cs.category_id
         )`,
        { transaction }
      );
    });
  },

  down: async (queryInterface) => {
    const { sequelize } = queryInterface;
    await sequelize.transaction(async (transaction) => {
      await sequelize.query(
        `DELETE FROM income_category_allocation a
         USING category_settings cs
         WHERE cs.user_id = a.user_id AND cs.category_id = a.category_id AND cs.percentage = 0 AND a.percentage = 0`,
        { transaction }
      );
      await sequelize.query('DELETE FROM category_settings WHERE percentage = 0', { transaction });
    });
  },
};
