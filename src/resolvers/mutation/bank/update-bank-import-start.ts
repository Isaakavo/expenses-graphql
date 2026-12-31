import { adaptBankConnection } from '../../../adapters/bank-adapter.js';
import { MutationResolvers } from '../../../generated/graphql.js';
import { BankConnectionService } from '../../../service/bank-connection-service.js';

export const updateBankImportStart: MutationResolvers['updateBankImportStart'] = async (
  _,
  { importStartDate },
  { user: { userId } }
) => {
  const current = await new BankConnectionService(userId).updateImportStart(importStartDate);
  return adaptBankConnection(current.connection, current.accounts);
};
