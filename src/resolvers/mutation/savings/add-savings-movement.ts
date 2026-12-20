import { MutationResolvers } from '../../../generated/graphql.js';
import { adaptSavingsMovement } from '../../../adapters/savings-adapter.js';
import { SavingsService } from '../../../service/savings-service.js';

export const addSavingsMovement: MutationResolvers['addSavingsMovement'] = async (
  _,
  { input },
  { user: { userId }, sequelizeClient }
) => {
  const service = new SavingsService(userId, sequelizeClient);

  return adaptSavingsMovement(await service.addMovement(input), service.todayIso());
};
