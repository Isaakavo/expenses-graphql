import { adaptBankTransaction } from '../../../adapters/bank-adapter.js';
import { QueryResolvers } from '../../../generated/graphql.js';
import { BankInboxService } from '../../../service/bank-inbox-service.js';

export const bankTransaction: QueryResolvers['bankTransaction'] = async (
  _,
  { id },
  { user: { userId }, sequelizeClient }
) => adaptBankTransaction(await new BankInboxService(userId, sequelizeClient).transaction(id));
