import { adaptBankTransaction } from '../../../adapters/bank-adapter.js';
import { MutationResolvers } from '../../../generated/graphql.js';
import { BankConfirmService } from '../../../service/bank-confirm-service.js';

export const confirmBankIncome: MutationResolvers['confirmBankIncome'] = async (
  _,
  { bankTransactionId, mode, convertedTotal },
  { user: { userId }, sequelizeClient }
) => {
  const row = await new BankConfirmService(userId, sequelizeClient).confirmIncome(
    bankTransactionId,
    mode,
    convertedTotal
  );
  return adaptBankTransaction(row);
};
