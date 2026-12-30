import { CardPayment } from '../models/card-payment.js';

export type CardPaymentFields = Pick<CardPayment, 'cardId' | 'amount' | 'paidOn' | 'comment'>;

export class CardPaymentRepository {
  constructor(private userId: string) {}

  async listForCard(cardId: string): Promise<CardPayment[]> {
    return CardPayment.findAll({
      where: { userId: this.userId, cardId },
      order: [
        ['paidOn', 'DESC'],
        ['createdAt', 'DESC'],
      ],
    });
  }

  async create(fields: CardPaymentFields): Promise<CardPayment> {
    return CardPayment.create({ ...fields, userId: this.userId });
  }

  async delete(id: string): Promise<number> {
    return CardPayment.destroy({ where: { id, userId: this.userId } });
  }
}
