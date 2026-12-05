import { MutationResolvers } from '../../../generated/graphql.js';
import { adaptSavingsFund } from '../../../adapters/goal-adapter.js';
import { SavingsService } from '../../../service/savings-service.js';

export const unarchiveSavingsFund: MutationResolvers['unarchiveSavingsFund'] = async (
  _,
  { id },
  { user: { userId }, sequelizeClient }
) => adaptSavingsFund(await new SavingsService(userId, sequelizeClient).unarchiveFund(id));
