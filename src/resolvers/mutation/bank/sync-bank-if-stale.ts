import { adaptBankSyncResult } from '../../../adapters/bank-adapter.js';
import { MutationResolvers } from '../../../generated/graphql.js';
import { BankSyncService } from '../../../service/bank-sync-service.js';

export const syncBankIfStale: MutationResolvers['syncBankIfStale'] = async (
  _,
  __,
  { user: { userId }, sequelizeClient }
) => {
  const result = await new BankSyncService(userId, sequelizeClient).syncIfStale();
  return adaptBankSyncResult(result.connection, result.accounts, result.moreRemaining);
};
