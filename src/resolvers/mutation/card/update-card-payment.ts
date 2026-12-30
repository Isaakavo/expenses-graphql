import { adaptCardPayment } from '../../../adapters/card-adapter.js';
import { MutationResolvers } from '../../../generated/graphql.js';
import { CardPaymentService } from '../../../service/card-payment-service.js';

export const updateCardPayment: MutationResolvers['updateCardPayment'] = async (
  _,
  { input },
  { user: { userId } }
) => adaptCardPayment(await new CardPaymentService(userId).update(input));
