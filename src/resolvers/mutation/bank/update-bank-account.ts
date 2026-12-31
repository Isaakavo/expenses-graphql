import { adaptBankAccount } from '../../../adapters/bank-adapter.js';
import { MutationResolvers } from '../../../generated/graphql.js';
import { BankConnectionService } from '../../../service/bank-connection-service.js';

export const updateBankAccount: MutationResolvers['updateBankAccount'] = async (
  _,
  { input },
  { user: { userId } }
) => adaptBankAccount(await new BankConnectionService(userId).updateAccount(input));
