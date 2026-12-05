import DataLoader from 'dataloader';
import { Sequelize } from 'sequelize';
import { ExpenseDTO } from '../dto/expense-dto.js';
import { GoalReimbursementDTO } from '../dto/goal-dto.js';
import { SavingsSummaryDTO } from '../dto/savings-dto.js';
import { ExpenseRecurrence } from '../generated/graphql.js';
import { GoalService } from '../service/goal-service.js';
import { RecurrenceService } from '../service/recurrence-service.js';
import { SavingsService } from '../service/savings-service.js';

export interface Loaders {
  goalExpenses: DataLoader<string, ExpenseDTO[]>;
  goalAmounts: DataLoader<string, string | null>;
  goalReimbursements: DataLoader<string, GoalReimbursementDTO[]>;
  expenseRecurrences: DataLoader<string, ExpenseRecurrence | null>;
  savingsSummaries: DataLoader<string, SavingsSummaryDTO | null>;
}

export const createLoaders = (
  userId: string,
  sequelizeClient: Sequelize
): Loaders => {
  const goalService = new GoalService(userId, sequelizeClient);
  const recurrenceService = new RecurrenceService(userId, sequelizeClient);
  const savingsService = new SavingsService(userId, sequelizeClient);

  return {
    goalExpenses: new DataLoader<string, ExpenseDTO[]>(
      (goalIds) => goalService.getExpensesGroupedByGoalIds(goalIds),
      { cache: false }
    ),
    goalAmounts: new DataLoader<string, string | null>((expenseIds) =>
      goalService.getGoalAmountsByExpenseIds(expenseIds)
    ),
    goalReimbursements: new DataLoader<string, GoalReimbursementDTO[]>(
      (goalIds) => goalService.getReimbursementsGroupedByGoalIds(goalIds),
      { cache: false }
    ),
    expenseRecurrences: new DataLoader<string, ExpenseRecurrence | null>(
      (expenseIds) => recurrenceService.getPositions(expenseIds),
      { cache: false }
    ),
    savingsSummaries: new DataLoader<string, SavingsSummaryDTO | null>((fundIds) =>
      Promise.all(fundIds.map((fundId) => savingsService.getSummary(fundId)))
    ),
  };
};
