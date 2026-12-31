import { adaptExpensesDTOInput } from '../../../adapters/income-adapter.js';
import { MutationResolvers } from '../../../generated/graphql.js';
import { ExpensesService } from '../../../service/expenses-service.js';
import { validationError } from '../../../utils/validation-error.js';

export const createSplitExpense: MutationResolvers['createSplitExpense'] = async (
  _,
  { input, reimbursable },
  { user: { userId }, sequelizeClient }
) => {
  if (input.bankTransactionId) {
    throw validationError('A split expense cannot record a bank transaction', 'bankTransactionId');
  }
  const expenseService = new ExpensesService(userId, sequelizeClient);
  const created = await expenseService.createSplitExpense(input, reimbursable);

  return created.map(adaptExpensesDTOInput);
};
