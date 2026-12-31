import { Op, Transaction } from 'sequelize';
import { CardPayment } from '../models/card-payment.js';

export type CardPaymentFields = Pick<CardPayment, 'cardId' | 'amount' | 'paidOn' | 'comment'> &
  Partial<Pick<CardPayment, 'periodId'>>;

export class CardPaymentRepository {
  constructor(private userId: string) {}

  async find(id: string, transaction?: Transaction): Promise<CardPayment | null> {
    return CardPayment.findOne({ where: { id, userId: this.userId }, transaction });
  }

  async list(): Promise<CardPayment[]> {
    return CardPayment.findAll({
      where: { userId: this.userId },
      order: [
        ['paidOn', 'DESC'],
        ['createdAt', 'DESC'],
      ],
    });
  }

  async listForCard(cardId: string): Promise<CardPayment[]> {
    return CardPayment.findAll({
      where: { userId: this.userId, cardId },
      order: [
        ['paidOn', 'DESC'],
        ['createdAt', 'DESC'],
      ],
    });
  }

  async listUntil(cardIds: string[], until: string): Promise<CardPayment[]> {
    return CardPayment.findAll({
      where: { userId: this.userId, cardId: cardIds, paidOn: { [Op.lte]: until } },
      order: [
        ['paidOn', 'ASC'],
        ['createdAt', 'ASC'],
      ],
    });
  }

  async create(fields: CardPaymentFields, transaction?: Transaction): Promise<CardPayment> {
    return CardPayment.create({ ...fields, userId: this.userId }, { transaction });
  }

  async update(id: string, fields: Omit<CardPaymentFields, 'cardId' | 'periodId'>): Promise<CardPayment | null> {
    const payment = await CardPayment.findOne({ where: { id, userId: this.userId } });
    return payment && payment.update(fields);
  }

  async delete(id: string): Promise<number> {
    return CardPayment.destroy({ where: { id, userId: this.userId } });
  }
}
