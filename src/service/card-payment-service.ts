import { RecordCardPaymentInput, UpdateCardPaymentInput } from '../generated/graphql.js';
import { logger } from '../logger.js';
import { CardPayment } from '../models/card-payment.js';
import { Card } from '../models/card.js';
import { CardPaymentRepository } from '../repository/card-payment-repository.js';
import { PeriodRepository } from '../repository/period-repository.js';
import { validationError } from '../utils/validation-error.js';
import { CardService } from './card-service.js';
import { cardNotTracked, cardPaymentNotFound } from '../utils/card-errors.js';
import { paymentValues } from '../utils/card-validation.js';

export class CardPaymentService {
  private repository: CardPaymentRepository;
  private cardService: CardService;
  private periodRepository: PeriodRepository;

  constructor(userId: string) {
    this.repository = new CardPaymentRepository(userId);
    this.cardService = new CardService(userId);
    this.periodRepository = new PeriodRepository(userId, Card.sequelize);
  }

  async list(cardId: string): Promise<CardPayment[]> {
    await this.cardService.get(cardId);
    return this.repository.listForCard(cardId);
  }

  async record({ cardId, periodId, ...input }: RecordCardPaymentInput): Promise<CardPayment> {
    const fields = { cardId, periodId: periodId ?? null, ...paymentValues(input) };
    const card = await this.cardService.get(cardId);
    if (!card.paymentMode) {
      throw cardNotTracked();
    }
    if (periodId && !(await this.periodRepository.getPeriodBy({ id: periodId }))) {
      throw validationError('periodId does not match any period', 'periodId');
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
