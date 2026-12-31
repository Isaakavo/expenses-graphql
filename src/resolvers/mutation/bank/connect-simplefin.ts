import { adaptBankConnection } from '../../../adapters/bank-adapter.js';
import { MutationResolvers } from '../../../generated/graphql.js';
import { BankConnectionService } from '../../../service/bank-connection-service.js';

export const connectSimplefin: MutationResolvers['connectSimplefin'] = async (
  _,
  { setupToken, importStartDate },
  { user: { userId } }
) => {
  const current = await new BankConnectionService(userId).connectSimplefin(
    setupToken,
    importStartDate
  );
  return adaptBankConnection(current.connection, current.accounts);
};
