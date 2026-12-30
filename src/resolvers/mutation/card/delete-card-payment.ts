import { MutationResolvers } from '../../../generated/graphql.js';
import { CardPaymentService } from '../../../service/card-payment-service.js';

export const deleteCardPayment: MutationResolvers['deleteCardPayment'] = async (
  _,
  { id },
  { user: { userId } }
) => new CardPaymentService(userId).delete(id);
