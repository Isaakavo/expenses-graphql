import { QueryResolvers } from '../../../generated/graphql.js';
import { adaptSavingsFund } from '../../../adapters/goal-adapter.js';
import { adaptSavingsMovement } from '../../../adapters/savings-adapter.js';
import { SavingsService } from '../../../service/savings-service.js';

export const savingsLedger: QueryResolvers['savingsLedger'] = async (
  _,
  { fundId },
  { user: { userId }, sequelizeClient }
) => {
  const service = new SavingsService(userId, sequelizeClient);
  const { fund, movements } = await service.getLedger(fundId);
  const today = service.todayIso();

  return {
    fund: adaptSavingsFund(fund),
    movements: movements.map((movement) => adaptSavingsMovement(movement, today)),
  };
};
