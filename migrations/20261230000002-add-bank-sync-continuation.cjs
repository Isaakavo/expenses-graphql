'use strict';

module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query('SET LOCAL lock_timeout = \'5s\'', { transaction });
      await queryInterface.addColumn(
        'bank_connections',
        'sync_continuation_until',
        { type: Sequelize.DATE, allowNull: true },
        { transaction }
      );
    });
  },

  down: async (queryInterface) => {
    await queryInterface.removeColumn('bank_connections', 'sync_continuation_until');
  },
};
