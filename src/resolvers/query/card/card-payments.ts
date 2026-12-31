import { adaptCardPayment } from '../../../adapters/card-adapter.js';
import { QueryResolvers } from '../../../generated/graphql.js';
import { CardPaymentService } from '../../../service/card-payment-service.js';

export const cardPayments: QueryResolvers['cardPayments'] = async (_, { cardId }, { user: { userId } }) =>
  (await new CardPaymentService(userId).list(cardId)).map(({ payment, fromBank }) =>
    adaptCardPayment(payment, fromBank)
  );
