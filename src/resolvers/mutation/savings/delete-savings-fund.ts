import { MutationResolvers } from '../../../generated/graphql.js';
import { SavingsService } from '../../../service/savings-service.js';

export const deleteSavingsFund: MutationResolvers['deleteSavingsFund'] = async (
  _,
  { id },
  { user: { userId }, sequelizeClient }
) => new SavingsService(userId, sequelizeClient).deleteFund(id);
