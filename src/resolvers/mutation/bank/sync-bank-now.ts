import { adaptBankSyncResult } from '../../../adapters/bank-adapter.js';
import { MutationResolvers } from '../../../generated/graphql.js';
import { BankSyncService } from '../../../service/bank-sync-service.js';

export const syncBankNow: MutationResolvers['syncBankNow'] = async (
  _,
  __,
  { user: { userId } }
) => {
  const result = await new BankSyncService(userId).syncNow();
  return adaptBankSyncResult(result.connection, result.accounts, result.moreRemaining);
};
