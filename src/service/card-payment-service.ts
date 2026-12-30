import { RecordCardPaymentInput, UpdateCardPaymentInput } from '../generated/graphql.js';
import { logger } from '../logger.js';
import { CardPayment } from '../models/card-payment.js';
import { CardPaymentRepository } from '../repository/card-payment-repository.js';
import { CardService } from './card-service.js';
import { cardNotTracked, cardPaymentNotFound } from '../utils/card-errors.js';
import { paymentValues } from '../utils/card-validation.js';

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

  async record({ cardId, ...input }: RecordCardPaymentInput): Promise<CardPayment> {
    const fields = { cardId, ...paymentValues(input) };
    const card = await this.cardService.get(cardId);
    if (!card.paymentMode) {
      throw cardNotTracked();
    }
    const payment = await this.repository.create(fields);
    logger.info(`Recorded payment ${payment.id} for card ${cardId}`);
    return payment;
  }

  async update({ id, ...input }: UpdateCardPaymentInput): Promise<CardPayment> {
    const payment = await this.repository.update(id, paymentValues(input));
    if (!payment) {
      throw cardPaymentNotFound();
    }
    logger.info(`Updated card payment ${id}`);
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
