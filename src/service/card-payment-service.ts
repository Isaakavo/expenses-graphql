import { RecordCardPaymentInput } from '../generated/graphql.js';
import { logger } from '../logger.js';
import { CardPayment } from '../models/card-payment.js';
import { CardPaymentRepository } from '../repository/card-payment-repository.js';
import { assertIsoDate } from '../utils/iso-date.js';
import { CardService } from './card-service.js';
import { cardNotTracked, cardPaymentNotFound } from '../utils/card-errors.js';
import { assertPaymentAmount } from '../utils/card-validation.js';
import { normalizeComment } from '../utils/input-validation.js';

export class CardPaymentService {
  private repository: CardPaymentRepository;
  private cardService: CardService;

  constructor(userId: string) {
    this.repository = new CardPaymentRepository(userId);
    this.cardService = new CardService(userId);
  }

  async list(cardId: string): Promise<CardPayment[]> {
    await this.cardService.get(cardId);
    return this.repository.listForCard(cardId);
  }

  async record({ cardId, amount, paidOn, comment }: RecordCardPaymentInput): Promise<CardPayment> {
    const fields = {
      cardId,
      amount: assertPaymentAmount(amount),
      paidOn: assertIsoDate(paidOn, 'paidOn'),
      comment: normalizeComment(comment),
    };
    const card = await this.cardService.get(cardId);
    if (!card.paymentMode) {
      throw cardNotTracked();
    }
    const payment = await this.repository.create(fields);
    logger.info(`Recorded payment ${payment.id} for card ${cardId}`);
    return payment;
  }

  async delete(id: string): Promise<boolean> {
    if ((await this.repository.delete(id)) === 0) {
      throw cardPaymentNotFound();
    }
    logger.info(`Deleted card payment ${id}`);
    return true;
  }
}
