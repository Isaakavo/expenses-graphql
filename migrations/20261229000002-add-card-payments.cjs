'use strict';

module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query('SET LOCAL lock_timeout = \'5s\'', { transaction });
      await queryInterface.createTable(
        'card_payments',
        {
          id: {
            type: Sequelize.UUID,
            primaryKey: true,
            defaultValue: Sequelize.literal('gen_random_uuid()'),
          },
          user_id: { type: Sequelize.STRING(255), allowNull: false },
          card_id: {
            type: Sequelize.UUID,
            allowNull: false,
            references: { model: 'Cards', key: 'id' },
            onDelete: 'CASCADE',
          },
          amount: { type: Sequelize.DECIMAL(12, 2), allowNull: false },
          paid_on: { type: Sequelize.DATEONLY, allowNull: false },
          comment: { type: Sequelize.STRING(255), allowNull: true },
          period_id: { type: Sequelize.UUID, allowNull: true },
          created_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
          updated_at: { type: Sequelize.DATE, allowNull: false, defaultValue: Sequelize.fn('NOW') },
        },
        { transaction }
      );
      await queryInterface.sequelize.query(
        'ALTER TABLE card_payments ADD CONSTRAINT card_payments_amount_check CHECK (amount > 0)',
        { transaction }
      );
      await queryInterface.addIndex('card_payments', ['card_id', 'paid_on'], {
        name: 'card_payments_card_id_paid_on_idx',
        transaction,
      });
    });
  },

  down: async (queryInterface) => {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query('SET LOCAL lock_timeout = \'5s\'', { transaction });
      await queryInterface.dropTable('card_payments', { transaction });
    });
  },
};
