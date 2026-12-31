import { adaptBankTransaction } from '../../../adapters/bank-adapter.js';
import { QueryResolvers } from '../../../generated/graphql.js';
import { BankInboxService } from '../../../service/bank-inbox-service.js';

export const bankInbox: QueryResolvers['bankInbox'] = async (
  _,
  { status, periodId, kind },
  { user: { userId }, sequelizeClient }
) => {
  const rows = await new BankInboxService(userId, sequelizeClient).list({ status, periodId, kind });
  return rows.map(adaptBankTransaction);
};
