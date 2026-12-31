import { adaptCardPayment } from '../../../adapters/card-adapter.js';
import { MutationResolvers } from '../../../generated/graphql.js';
import { BankConfirmService } from '../../../service/bank-confirm-service.js';
import { CardPaymentService } from '../../../service/card-payment-service.js';

export const recordCardPayment: MutationResolvers['recordCardPayment'] = async (
  _,
  { input },
  { user: { userId }, sequelizeClient }
) => {
  const service = new CardPaymentService(userId);
  const payment = input.bankTransactionId
    ? await new BankConfirmService(userId, sequelizeClient).recordCardPayment(input)
    : await service.record(input);
  return adaptCardPayment(payment, await service.fromBank(payment.id));
};
