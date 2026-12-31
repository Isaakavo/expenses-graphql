import { adaptBankTransaction } from '../../../adapters/bank-adapter.js';
import { MutationResolvers } from '../../../generated/graphql.js';
import { BankInboxService } from '../../../service/bank-inbox-service.js';

export const ignoreBankTransaction: MutationResolvers['ignoreBankTransaction'] = async (
  _,
  { bankTransactionId },
  { user: { userId }, sequelizeClient }
) => {
  const row = await new BankInboxService(userId, sequelizeClient).ignore(bankTransactionId);
  return adaptBankTransaction(row);
};
