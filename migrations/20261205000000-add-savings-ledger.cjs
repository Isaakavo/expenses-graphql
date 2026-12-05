'use strict';

module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query('SET LOCAL lock_timeout = \'5s\'', {
        transaction,
      });

      await queryInterface.addColumn(
        'savings_funds',
        'is_default',
        { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
        { transaction }
      );
      await queryInterface.addColumn(
        'savings_funds',
        'archived_at',
        { type: Sequelize.DATE, allowNull: true },
        { transaction }
      );
      await queryInterface.addColumn(
        'savings_funds',
        'opening_balance',
        { type: Sequelize.DECIMAL(12, 2), allowNull: true },
        { transaction }
      );
      await queryInterface.addColumn(
        'savings_funds',
        'opening_date',
        { type: Sequelize.DATEONLY, allowNull: true },
        { transaction }
      );
      await queryInterface.addColumn(
        'savings_funds',
        'annual_rate',
        { type: Sequelize.DECIMAL(7, 6), allowNull: true },
        { transaction }
      );
      await queryInterface.addColumn(
        'savings_funds',
        'interest_since',
        { type: Sequelize.DATEONLY, allowNull: true },
        { transaction }
      );
      await queryInterface.sequelize.query(
        `ALTER TABLE savings_funds
           ADD CONSTRAINT savings_funds_opening_check
             CHECK ((opening_balance IS NULL) = (opening_date IS NULL)),
           ADD CONSTRAINT savings_funds_opening_balance_check
             CHECK (opening_balance IS NULL OR opening_balance >= 0),
           ADD CONSTRAINT savings_funds_annual_rate_check
             CHECK (annual_rate IS NULL OR (annual_rate >= 0 AND annual_rate <= 1)),
           ADD CONSTRAINT savings_funds_default_active_check
             CHECK (NOT (is_default AND archived_at IS NOT NULL))`,
        { transaction }
      );
      await queryInterface.sequelize.query(
        `UPDATE savings_funds SET is_default = true
           WHERE id IN (
             SELECT DISTINCT ON (user_id) id FROM savings_funds
             ORDER BY user_id, created_at, id
           )`,
        { transaction }
      );
      await queryInterface.sequelize.query(
        `CREATE UNIQUE INDEX savings_funds_one_default_idx
           ON savings_funds (user_id) WHERE is_default`,
        { transaction }
      );

      await queryInterface.sequelize.query(
        `ALTER TABLE goals
           DROP CONSTRAINT goals_kind_fund_check,
           ADD CONSTRAINT goals_kind_fund_check CHECK (kind <> 'REIMBURSABLE' OR fund_id IS NOT NULL)`,
        { transaction }
      );

      await queryInterface.addColumn(
        'expenses',
        'savings_fund_id',
        {
          type: Sequelize.UUID,
          allowNull: true,
          references: { model: 'savings_funds', key: 'id' },
          onDelete: 'RESTRICT',
        },
        { transaction }
      );
      await queryInterface.sequelize.query(
        `ALTER TABLE expenses ADD CONSTRAINT expenses_savings_fund_goal_check
           CHECK (savings_fund_id IS NULL OR goal_id IS NULL)`,
        { transaction }
      );
      await queryInterface.addIndex('expenses', ['savings_fund_id'], {
        name: 'expenses_savings_fund_id_idx',
        where: { savings_fund_id: { [Sequelize.Op.ne]: null } },
        transaction,
      });

      await queryInterface.createTable(
        'savings_movements',
        {
          id: {
            type: Sequelize.UUID,
            primaryKey: true,
            defaultValue: Sequelize.literal('gen_random_uuid()'),
          },
          user_id: { type: Sequelize.UUID, allowNull: false },
          fund_id: {
            type: Sequelize.UUID,
            allowNull: false,
            references: { model: 'savings_funds', key: 'id' },
            onDelete: 'RESTRICT',
          },
          kind: { type: Sequelize.STRING(16), allowNull: false },
          direction: { type: Sequelize.STRING(3), allowNull: false },
          amount: { type: Sequelize.DECIMAL(12, 2), allowNull: false },
          occurred_on: { type: Sequelize.DATEONLY, allowNull: false },
          comment: { type: Sequelize.STRING(255), allowNull: true },
          transfer_id: { type: Sequelize.UUID, allowNull: true },
          exchange_rate: { type: Sequelize.DECIMAL(20, 10), allowNull: true },
          auto: { type: Sequelize.BOOLEAN, allowNull: false, defaultValue: false },
          period_month: { type: Sequelize.DATEONLY, allowNull: true },
          dismissed_at: { type: Sequelize.DATE, allowNull: true },
          created_at: {
            type: Sequelize.DATE,
            allowNull: false,
            defaultValue: Sequelize.fn('NOW'),
          },
          updated_at: {
            type: Sequelize.DATE,
            allowNull: false,
            defaultValue: Sequelize.fn('NOW'),
          },
        },
        { transaction }
      );
      await queryInterface.sequelize.query(
        `ALTER TABLE savings_movements
           ADD CONSTRAINT savings_movements_kind_check
             CHECK (kind IN ('DEPOSIT', 'WITHDRAWAL', 'INTEREST', 'ADJUSTMENT', 'TRANSFER')),
           ADD CONSTRAINT savings_movements_direction_check
             CHECK (direction IN ('IN', 'OUT')),
           ADD CONSTRAINT savings_movements_kind_direction_check
             CHECK (
               (kind IN ('DEPOSIT', 'INTEREST') AND direction = 'IN')
               OR (kind = 'WITHDRAWAL' AND direction = 'OUT')
               OR kind IN ('ADJUSTMENT', 'TRANSFER')
             ),
           ADD CONSTRAINT savings_movements_amount_check CHECK (amount > 0),
           ADD CONSTRAINT savings_movements_transfer_check
             CHECK ((kind = 'TRANSFER') = (transfer_id IS NOT NULL)),
           ADD CONSTRAINT savings_movements_exchange_rate_check
             CHECK (exchange_rate IS NULL OR (kind = 'TRANSFER' AND exchange_rate > 0)),
           ADD CONSTRAINT savings_movements_auto_check
             CHECK (NOT auto OR (kind = 'INTEREST' AND period_month IS NOT NULL)),
           ADD CONSTRAINT savings_movements_dismissed_check
             CHECK (dismissed_at IS NULL OR auto)`,
        { transaction }
      );
      await queryInterface.addIndex('savings_movements', ['fund_id', 'occurred_on'], {
        name: 'savings_movements_fund_date_idx',
        transaction,
      });
      await queryInterface.sequelize.query(
        `CREATE UNIQUE INDEX savings_movements_auto_month_idx
           ON savings_movements (fund_id, period_month) WHERE auto`,
        { transaction }
      );
    });
  },

  down: async (queryInterface) => {
    await queryInterface.sequelize.transaction(async (transaction) => {
      const [[{ movements, linked, savingsGoals }]] = await queryInterface.sequelize.query(
        `SELECT
           (SELECT COUNT(*)::int FROM savings_movements) AS movements,
           (SELECT COUNT(*)::int FROM expenses WHERE savings_fund_id IS NOT NULL) AS linked,
           (SELECT COUNT(*)::int FROM goals WHERE kind = 'SAVINGS' AND fund_id IS NOT NULL) AS "savingsGoals"`,
        { transaction }
      );
      if (movements + linked + savingsGoals !== 0) {
        throw new Error(
          `Remove ${movements} savings movement(s), ${linked} expense fund link(s) and ${savingsGoals} savings goal fund link(s) before reverting`
        );
      }
      await queryInterface.dropTable('savings_movements', { transaction });
      await queryInterface.sequelize.query(
        `ALTER TABLE expenses DROP CONSTRAINT IF EXISTS expenses_savings_fund_goal_check;
         DROP INDEX IF EXISTS expenses_savings_fund_id_idx;`,
        { transaction }
      );
      await queryInterface.removeColumn('expenses', 'savings_fund_id', { transaction });
      await queryInterface.sequelize.query(
        `ALTER TABLE goals
           DROP CONSTRAINT goals_kind_fund_check,
           ADD CONSTRAINT goals_kind_fund_check CHECK ((kind = 'REIMBURSABLE') = (fund_id IS NOT NULL))`,
        { transaction }
      );
      await queryInterface.sequelize.query(
        `DROP INDEX IF EXISTS savings_funds_one_default_idx;
         ALTER TABLE savings_funds
           DROP CONSTRAINT IF EXISTS savings_funds_opening_check,
           DROP CONSTRAINT IF EXISTS savings_funds_opening_balance_check,
           DROP CONSTRAINT IF EXISTS savings_funds_annual_rate_check,
           DROP CONSTRAINT IF EXISTS savings_funds_default_active_check;`,
        { transaction }
      );
      await ['interest_since', 'annual_rate', 'opening_date', 'opening_balance', 'archived_at', 'is_default'].reduce(
        (chain, column) => chain.then(() =>
          queryInterface.removeColumn('savings_funds', column, { transaction })
        ),
        Promise.resolve()
      );
    });
  },
};
