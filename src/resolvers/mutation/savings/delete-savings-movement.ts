import { MutationResolvers } from '../../../generated/graphql.js';
import { SavingsService } from '../../../service/savings-service.js';

export const deleteSavingsMovement: MutationResolvers['deleteSavingsMovement'] = async (
  _,
  { id },
  { user: { userId }, sequelizeClient }
) => new SavingsService(userId, sequelizeClient).deleteMovement(id);
