import { MutationResolvers } from '../../../generated/graphql.js';
import { adaptSavingsMovement } from '../../../adapters/savings-adapter.js';
import { SavingsService } from '../../../service/savings-service.js';

export const transferSavings: MutationResolvers['transferSavings'] = async (
  _,
  { input },
  { user: { userId }, sequelizeClient }
) => {
  const service = new SavingsService(userId, sequelizeClient);
  const movements = await service.transfer(input);

  return movements.map((movement) => adaptSavingsMovement(movement, service.todayIso()));
};
