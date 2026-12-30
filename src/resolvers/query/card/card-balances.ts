import { adaptCardBalances } from '../../../adapters/card-adapter.js';
import { QueryResolvers } from '../../../generated/graphql.js';
import { CardBalanceService } from '../../../service/card-balance-service.js';

export const cardBalances: QueryResolvers['cardBalances'] = async (_, { today, periodId }, { user: { userId } }) =>
  adaptCardBalances(await new CardBalanceService(userId).balances(today, periodId));
