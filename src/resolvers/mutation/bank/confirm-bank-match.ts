import { adaptBankTransaction } from '../../../adapters/bank-adapter.js';
import { MutationResolvers } from '../../../generated/graphql.js';
import { BankInboxService } from '../../../service/bank-inbox-service.js';

export const confirmBankMatch: MutationResolvers['confirmBankMatch'] = async (
  _,
  { bankTransactionId, expenseId, cardPaymentId },
  { user: { userId }, sequelizeClient }
) => {
  const row = await new BankInboxService(userId, sequelizeClient).confirmMatch(
    bankTransactionId,
    expenseId,
    cardPaymentId
  );
  return adaptBankTransaction(row);
};
