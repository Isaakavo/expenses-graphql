'use strict';

const COLUMNS = ['paymentMode', 'statementDay', 'paymentDueDay', 'creditLimit', 'openingBalance', 'balanceSince'];

module.exports = {
  up: async (queryInterface, Sequelize) => {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query('SET LOCAL lock_timeout = \'5s\'', { transaction });
      const definitions = {
        paymentMode: { type: Sequelize.STRING(16), allowNull: true },
        statementDay: { type: Sequelize.INTEGER, allowNull: true },
        paymentDueDay: { type: Sequelize.INTEGER, allowNull: true },
        creditLimit: { type: Sequelize.DECIMAL(12, 2), allowNull: true },
        openingBalance: { type: Sequelize.DECIMAL(12, 2), allowNull: true },
        balanceSince: { type: Sequelize.DATEONLY, allowNull: true },
      };
      await COLUMNS.reduce(
        (previous, column) =>
          previous.then(() => queryInterface.addColumn('Cards', column, definitions[column], { transaction })),
        Promise.resolve()
      );
      await queryInterface.sequelize.query(
        `ALTER TABLE "Cards"
           ADD CONSTRAINT cards_payment_mode_check
             CHECK ("paymentMode" IS NULL OR "paymentMode" IN ('FORTNIGHTLY', 'STATEMENT')),
           ADD CONSTRAINT cards_payment_mode_since_check
             CHECK (("paymentMode" IS NULL) = ("balanceSince" IS NULL)),
           ADD CONSTRAINT cards_statement_days_check
             CHECK (CASE "paymentMode"
               WHEN 'STATEMENT' THEN "statementDay" IS NOT NULL AND "paymentDueDay" IS NOT NULL
               WHEN 'FORTNIGHTLY' THEN ("statementDay" IS NULL) = ("paymentDueDay" IS NULL)
               ELSE "statementDay" IS NULL AND "paymentDueDay" IS NULL END),
           ADD CONSTRAINT cards_credit_amounts_mode_check
             CHECK ("paymentMode" IS NOT NULL OR ("creditLimit" IS NULL AND "openingBalance" IS NULL)),
           ADD CONSTRAINT cards_statement_day_range_check
             CHECK ("statementDay" IS NULL OR "statementDay" BETWEEN 1 AND 31),
           ADD CONSTRAINT cards_payment_due_day_range_check
             CHECK ("paymentDueDay" IS NULL OR "paymentDueDay" BETWEEN 1 AND 31),
           ADD CONSTRAINT cards_credit_limit_check
             CHECK ("creditLimit" IS NULL OR "creditLimit" > 0),
           ADD CONSTRAINT cards_opening_balance_check
             CHECK ("openingBalance" IS NULL OR "openingBalance" >= 0)`,
        { transaction }
      );
    });
  },

  down: async (queryInterface) => {
    await queryInterface.sequelize.transaction(async (transaction) => {
      await queryInterface.sequelize.query('SET LOCAL lock_timeout = \'5s\'', { transaction });
      await queryInterface.sequelize.query(
        `ALTER TABLE "Cards"
           DROP CONSTRAINT IF EXISTS cards_payment_mode_check,
           DROP CONSTRAINT IF EXISTS cards_payment_mode_since_check,
           DROP CONSTRAINT IF EXISTS cards_statement_days_check,
           DROP CONSTRAINT IF EXISTS cards_credit_amounts_mode_check,
           DROP CONSTRAINT IF EXISTS cards_statement_day_range_check,
           DROP CONSTRAINT IF EXISTS cards_payment_due_day_range_check,
           DROP CONSTRAINT IF EXISTS cards_credit_limit_check,
           DROP CONSTRAINT IF EXISTS cards_opening_balance_check`,
        { transaction }
      );
      await COLUMNS.reduce(
        (previous, column) => previous.then(() => queryInterface.removeColumn('Cards', column, { transaction })),
        Promise.resolve()
      );
    });
  },
};
