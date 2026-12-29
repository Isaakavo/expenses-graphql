import { GraphQLError } from 'graphql';
import { RecordCardPaymentInput } from '../generated/graphql.js';
import { logger } from '../logger.js';
import { CardPayment } from '../models/card-payment.js';
import { CardPaymentRepository } from '../repository/card-payment-repository.js';
import { assertIsoDate } from '../utils/iso-date.js';
import { validationError } from '../utils/validation-error.js';
import { CardService } from './card-service.js';

const MAX_COMMENT_LENGTH = 255;

const notTracked = () =>
  new GraphQLError('Set how the card is paid before recording payments', {
    extensions: { code: 'CARD_NOT_TRACKED', http: { status: 409 } },
  });

const paymentNotFound = () =>
  new GraphQLError('Card payment not found', {
    extensions: { code: 'CARD_PAYMENT_NOT_FOUND', http: { status: 404 } },
  });

const assertPaymentAmount = (amount: number) => {
  const rounded = Number(amount.toFixed(2));
  if (!Number.isFinite(amount) || rounded <= 0 || rounded >= 1e10) {
    throw validationError('amount must be greater than zero', 'amount');
  }
  return rounded.toFixed(2);
};

const normalizeComment = (comment?: string | null) => {
  const trimmed = comment?.trim();
  if (trimmed && trimmed.length > MAX_COMMENT_LENGTH) {
    throw validationError(`comment must be at most ${MAX_COMMENT_LENGTH} characters`, 'comment');
  }
  return trimmed || null;
};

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
      throw notTracked();
    }
    const payment = await this.repository.create(fields);
    logger.info(`Recorded payment ${payment.id} for card ${cardId}`);
    return payment;
  }

  async delete(id: string): Promise<boolean> {
    if ((await this.repository.delete(id)) === 0) {
      throw paymentNotFound();
    }
    logger.info(`Deleted card payment ${id}`);
    return true;
  }
}
