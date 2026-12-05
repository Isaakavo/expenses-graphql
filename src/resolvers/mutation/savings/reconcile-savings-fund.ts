import { MutationResolvers } from '../../../generated/graphql.js';
import { adaptSavingsMovement } from '../../../adapters/savings-adapter.js';
import { SavingsService } from '../../../service/savings-service.js';

export const reconcileSavingsFund: MutationResolvers['reconcileSavingsFund'] = async (
  _,
  { input },
  { user: { userId }, sequelizeClient }
) => {
  const service = new SavingsService(userId, sequelizeClient);
  const movement = await service.reconcile(input);

  return movement && adaptSavingsMovement(movement, service.todayIso());
};
