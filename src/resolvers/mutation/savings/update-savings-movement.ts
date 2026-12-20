import { MutationResolvers } from '../../../generated/graphql.js';
import { adaptSavingsMovement } from '../../../adapters/savings-adapter.js';
import { SavingsService } from '../../../service/savings-service.js';

export const updateSavingsMovement: MutationResolvers['updateSavingsMovement'] = async (
  _,
  { input },
  { user: { userId }, sequelizeClient }
) => {
  const service = new SavingsService(userId, sequelizeClient);

  return adaptSavingsMovement(await service.updateMovement(input), service.todayIso());
};
