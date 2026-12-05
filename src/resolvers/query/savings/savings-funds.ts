import { QueryResolvers } from '../../../generated/graphql.js';
import { adaptSavingsFund } from '../../../adapters/goal-adapter.js';
import { SavingsService } from '../../../service/savings-service.js';

export const savingsFunds: QueryResolvers['savingsFunds'] = async (
  _,
  { includeArchived },
  { user: { userId }, sequelizeClient }
) => {
  const funds = await new SavingsService(userId, sequelizeClient).getFunds(includeArchived === true);

  return funds.map(adaptSavingsFund);
};
