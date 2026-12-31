import { adaptExpensesDTOInput } from '../../../adapters/income-adapter.js';
import { MutationResolvers } from '../../../generated/graphql.js';
import { BankConfirmService } from '../../../service/bank-confirm-service.js';
import { ExpensesService } from '../../../service/expenses-service.js';

export const createExpense: MutationResolvers['createExpense'] = async (
  _,
  { input },
  { user: { userId }, sequelizeClient }
) => {
  if (input.bankTransactionId) {
    const created = await new BankConfirmService(userId, sequelizeClient).createExpense(input);
    return adaptExpensesDTOInput(created);
  }
  const expenseService = new ExpensesService(userId, sequelizeClient);
  const newExpense = await expenseService.createExpense(input);

  return adaptExpensesDTOInput(newExpense);
};
