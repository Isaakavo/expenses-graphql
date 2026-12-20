import { MutationResolvers } from '../../../generated/graphql.js';
import { adaptSavingsFund } from '../../../adapters/goal-adapter.js';
import { SavingsService } from '../../../service/savings-service.js';

export const archiveSavingsFund: MutationResolvers['archiveSavingsFund'] = async (
  _,
  { id },
  { user: { userId }, sequelizeClient }
) => adaptSavingsFund(await new SavingsService(userId, sequelizeClient).archiveFund(id));
