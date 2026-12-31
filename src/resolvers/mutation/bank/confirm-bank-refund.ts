import { adaptBankTransaction } from '../../../adapters/bank-adapter.js';
import { MutationResolvers } from '../../../generated/graphql.js';
import { BankConfirmService } from '../../../service/bank-confirm-service.js';

export const confirmBankRefund: MutationResolvers['confirmBankRefund'] = async (
  _,
  { bankTransactionId, expenseId },
  { user: { userId }, sequelizeClient }
) => {
  const row = await new BankConfirmService(userId, sequelizeClient).confirmRefund(
    bankTransactionId,
    expenseId
  );
  return adaptBankTransaction(row);
};
