import { adaptCardPayment } from '../../../adapters/card-adapter.js';
import { MutationResolvers } from '../../../generated/graphql.js';
import { CardPaymentService } from '../../../service/card-payment-service.js';

export const updateCardPayment: MutationResolvers['updateCardPayment'] = async (
  _,
  { input },
  { user: { userId } }
) => {
  const service = new CardPaymentService(userId);
  const payment = await service.update(input);
  return adaptCardPayment(payment, await service.fromBank(payment.id));
};
