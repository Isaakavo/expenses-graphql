import { BankAccount } from './bank-account.js';
import { BankConnection } from './bank-connection.js';
import { BankSyncRequest } from './bank-sync-request.js';
import { BankTransaction } from './bank-transaction.js';
import { Card } from './card.js';
import { CardPayment } from './card-payment.js';
import {
  CategorySettings
} from './category-settings.js';
import { Category } from './category.js';
import { Expense } from './expense.js';
import { ExpenseRecurrence } from './expense-recurrence.js';
import {
  IncomeCategoryAllocation
} from './income-category-allocation.js';
import { Goal } from './goal.js';
import { GoalReimbursement } from './goal-reimbursement.js';
import { SavingsFund } from './savings-fund.js';
import { SavingsMovement } from './savings-movement.js';
import { Income } from './income.js';
import { Period } from './periods.js';
import { SubCategory } from './sub-category.js';


export const associateModels = () => {
  Card.hasMany(Expense, {
    foreignKey: 'cardId',
    as: 'expenses',
  });

  Goal.hasMany(Expense, {
    foreignKey: 'goalId',
    as: 'expenses',
  });
  Expense.belongsTo(Goal, {
    foreignKey: 'goalId',
    as: 'goal',
  });

  Goal.belongsTo(SavingsFund, {
    foreignKey: 'fundId',
    as: 'fund',
  });
  Expense.belongsTo(SavingsFund, {
    foreignKey: 'savingsFundId',
    as: 'savingsFund',
  });
  SavingsMovement.belongsTo(SavingsFund, {
    foreignKey: 'fundId',
    as: 'fund',
  });

  Goal.belongsTo(Card, {
    foreignKey: 'defaultCardId',
    as: 'defaultCard',
    onDelete: 'SET NULL',
  });
  Card.hasMany(CardPayment, {
    foreignKey: 'cardId',
    as: 'payments',
    onDelete: 'CASCADE',
  });
  CardPayment.belongsTo(Card, {
    foreignKey: 'cardId',
    as: 'card',
  });

  BankConnection.hasMany(BankSyncRequest, {
    foreignKey: 'connectionId',
    as: 'syncRequests',
    onDelete: 'CASCADE',
  });
  BankSyncRequest.belongsTo(BankConnection, {
    foreignKey: 'connectionId',
    as: 'connection',
  });
  BankConnection.hasMany(BankAccount, {
    foreignKey: 'connectionId',
    as: 'accounts',
    onDelete: 'CASCADE',
  });
  BankAccount.belongsTo(BankConnection, {
    foreignKey: 'connectionId',
    as: 'connection',
  });
  BankAccount.belongsTo(Card, {
    foreignKey: 'cardId',
    as: 'card',
    onDelete: 'SET NULL',
  });
  Card.hasMany(BankAccount, {
    foreignKey: 'cardId',
    as: 'bankAccounts',
    onDelete: 'SET NULL',
  });
  BankAccount.hasMany(BankTransaction, {
    foreignKey: 'accountId',
    as: 'transactions',
    onDelete: 'SET NULL',
  });
  BankTransaction.belongsTo(BankAccount, {
    foreignKey: 'accountId',
    as: 'account',
  });
  BankTransaction.belongsTo(Card, {
    foreignKey: 'cardId',
    as: 'card',
    onDelete: 'SET NULL',
  });
  Card.hasMany(BankTransaction, {
    foreignKey: 'cardId',
    as: 'bankTransactions',
    onDelete: 'SET NULL',
  });
  BankTransaction.belongsTo(Expense, {
    foreignKey: 'expenseId',
    as: 'expense',
    onDelete: 'SET NULL',
  });
  BankTransaction.belongsTo(CardPayment, {
    foreignKey: 'cardPaymentId',
    as: 'cardPayment',
    onDelete: 'SET NULL',
  });
  BankTransaction.belongsTo(Income, {
    foreignKey: 'incomeId',
    as: 'income',
    onDelete: 'SET NULL',
  });
  BankTransaction.belongsTo(Expense, {
    foreignKey: 'matchExpenseId',
    as: 'matchExpense',
    onDelete: 'SET NULL',
  });
  BankTransaction.belongsTo(CardPayment, {
    foreignKey: 'matchCardPaymentId',
    as: 'matchCardPayment',
    onDelete: 'SET NULL',
  });
  BankTransaction.belongsTo(Income, {
    foreignKey: 'matchIncomeId',
    as: 'matchIncome',
    onDelete: 'SET NULL',
  });
  BankTransaction.belongsTo(Category, {
    foreignKey: 'suggestedCategoryId',
    as: 'suggestedCategory',
    onDelete: 'SET NULL',
  });
  BankTransaction.belongsTo(SubCategory, {
    foreignKey: 'suggestedSubcategoryId',
    as: 'suggestedSubcategory',
    onDelete: 'SET NULL',
  });

  Goal.hasMany(GoalReimbursement, {
    foreignKey: 'goalId',
    as: 'reimbursements',
    onDelete: 'CASCADE',
  });
  GoalReimbursement.belongsTo(Goal, {
    foreignKey: 'goalId',
    as: 'goal',
  });

  ExpenseRecurrence.hasMany(Expense, {
    foreignKey: 'recurrenceId',
    as: 'expenses',
  });

  Income.associate();
  Expense.associate();
  Category.associate();
  Period.associate();
  SubCategory.associate();
  IncomeCategoryAllocation.associate();
  CategorySettings.associate();
}
