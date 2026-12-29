import { adaptCardPayment } from '../../../adapters/card-adapter.js';
import { MutationResolvers } from '../../../generated/graphql.js';
import { CardPaymentService } from '../../../service/card-payment-service.js';

export const recordCardPayment: MutationResolvers['recordCardPayment'] = async (
  _,
  { input },
  { user: { userId } }
) => adaptCardPayment(await new CardPaymentService(userId).record(input));
