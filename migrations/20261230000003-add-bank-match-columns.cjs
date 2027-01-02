'use strict';

module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query('SET LOCAL lock_timeout = \'5s\'', { transaction });
      await queryInterface.addColumn(
        'bank_transactions',
        'match_card_payment_id',
        {
          type: Sequelize.UUID,
          allowNull: true,
          references: { model: 'card_payments', key: 'id' },
          onDelete: 'SET NULL',
        },
        { transaction }
      );
      await queryInterface.addColumn(
        'bank_transactions',
        'match_income_id',
        {
          type: Sequelize.UUID,
          allowNull: true,
          references: { model: 'incomes', key: 'id' },
          onDelete: 'SET NULL',
        },
        { transaction }
      );
      await queryInterface.addColumn(
        'bank_transactions',
        'dismissed_matches',
        {
          type: Sequelize.JSONB,
          allowNull: false,
          defaultValue: [],
        },
        { transaction }
      );
      await queryInterface.sequelize.query(
        `ALTER TABLE bank_transactions
           ADD CONSTRAINT bank_transactions_one_match_check
             CHECK (
               (CASE WHEN match_expense_id IS NULL THEN 0 ELSE 1 END)
               + (CASE WHEN match_card_payment_id IS NULL THEN 0 ELSE 1 END)
               + (CASE WHEN match_income_id IS NULL THEN 0 ELSE 1 END)
               <= 1
             ),
           ADD CONSTRAINT bank_transactions_dismissed_matches_check
             CHECK (jsonb_typeof(dismissed_matches) = 'array')`,
        { transaction }
      );
    });
  },

  down: async (queryInterface) => {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query('SET LOCAL lock_timeout = \'5s\'', { transaction });
      await queryInterface.sequelize.query(
        `ALTER TABLE bank_transactions
           DROP CONSTRAINT IF EXISTS bank_transactions_one_match_check,
           DROP CONSTRAINT IF EXISTS bank_transactions_dismissed_matches_check`,
        { transaction }
      );
      await queryInterface.removeColumn('bank_transactions', 'dismissed_matches', { transaction });
      await queryInterface.removeColumn('bank_transactions', 'match_income_id', { transaction });
      await queryInterface.removeColumn('bank_transactions', 'match_card_payment_id', { transaction });
    });
  },
};
