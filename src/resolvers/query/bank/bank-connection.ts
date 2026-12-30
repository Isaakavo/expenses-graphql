import { adaptBankConnection } from '../../../adapters/bank-adapter.js';
import { QueryResolvers } from '../../../generated/graphql.js';
import { BankConnectionService } from '../../../service/bank-connection-service.js';

export const bankConnection: QueryResolvers['bankConnection'] = async (
  _,
  __,
  { user: { userId } }
) => {
  const current = await new BankConnectionService(userId).getConnection();
  return current && adaptBankConnection(current.connection, current.accounts);
};
