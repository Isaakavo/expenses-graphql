import { MutationResolvers } from '../../../generated/graphql.js';
import { adaptSavingsFund } from '../../../adapters/goal-adapter.js';
import { SavingsService } from '../../../service/savings-service.js';

export const createSavingsFund: MutationResolvers['createSavingsFund'] = async (
  _,
  { input },
  { user: { userId }, sequelizeClient }
) => adaptSavingsFund(await new SavingsService(userId, sequelizeClient).createFund(input));
