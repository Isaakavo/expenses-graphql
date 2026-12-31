import { QueryResolvers } from '../../../generated/graphql.js';
import { BankInboxService } from '../../../service/bank-inbox-service.js';

export const bankInboxCount: QueryResolvers['bankInboxCount'] = async (
  _,
  __,
  { user: { userId }, sequelizeClient }
) => new BankInboxService(userId, sequelizeClient).count();
