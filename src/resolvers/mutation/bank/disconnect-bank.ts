import { MutationResolvers } from '../../../generated/graphql.js';
import { BankConnectionService } from '../../../service/bank-connection-service.js';

export const disconnectBank: MutationResolvers['disconnectBank'] = async (
  _,
  { deleteUnreviewed },
  { user: { userId } }
) => new BankConnectionService(userId).disconnect(deleteUnreviewed);
