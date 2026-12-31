import { Sequelize } from 'sequelize';
import { initBankAccountModel } from './bank-account.js';
import { initBankConnectionModel } from './bank-connection.js';
import { initBankSyncRequestModel } from './bank-sync-request.js';
import { initBankTransactionModel } from './bank-transaction.js';
import { initCardModel } from './card.js';
import { initCardPaymentModel } from './card-payment.js';
import {
  initUserCategoryAllocationTemplateModel
} from './category-settings.js';
import { initCategoryModel } from './category.js';
import { initExpenseModel } from './expense.js';
import { initExpenseRecurrenceModel } from './expense-recurrence.js';
import {
  initIncomeCategoryAllocationModel
} from './income-category-allocation.js';
import { initGoalModel } from './goal.js';
import { initGoalReimbursementModel } from './goal-reimbursement.js';
import { initSavingsFundModel } from './savings-fund.js';
import { initSavingsMovementModel } from './savings-movement.js';
import { initExchangeRateModel } from './exchange-rate.js';
import { initUserSettingsModel } from './user-settings.js';
import { initIncomeModel } from './income.js';
import { initPeriodsModel } from './periods.js';
import { initSubCategoryModel } from './sub-category.js';
import { initUserCategoryPreferenceModel } from './user-category-preference.js';
import { initInvestmentRecordModel } from './investment-record.js';
import { initInvestmentFeeRecordModel } from './investment-fee-record.js';

export const initModels = (sequelize: Sequelize) => {
  initExpenseRecurrenceModel(sequelize);
  initExpenseModel(sequelize);
  initCardModel(sequelize);
  initCardPaymentModel(sequelize);
  initBankConnectionModel(sequelize);
  initBankSyncRequestModel(sequelize);
  initBankAccountModel(sequelize);
  initBankTransactionModel(sequelize);
  initIncomeModel(sequelize);
  initCategoryModel(sequelize);
  initSubCategoryModel(sequelize);
  initUserCategoryPreferenceModel(sequelize);
  initIncomeCategoryAllocationModel(sequelize);
  initUserCategoryAllocationTemplateModel(sequelize);
  initPeriodsModel(sequelize);
  initInvestmentRecordModel(sequelize);
  initInvestmentFeeRecordModel(sequelize);
  initSavingsFundModel(sequelize);
  initSavingsMovementModel(sequelize);
  initGoalModel(sequelize);
  initGoalReimbursementModel(sequelize);
  initExchangeRateModel(sequelize);
  initUserSettingsModel(sequelize);
};
