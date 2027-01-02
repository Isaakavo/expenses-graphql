import { Transaction } from 'sequelize';
import { RecordCardPaymentInput, UpdateCardPaymentInput } from '../generated/graphql.js';
import { logger } from '../logger.js';
import { CardPayment } from '../models/card-payment.js';
import { Card } from '../models/card.js';
import { BankTransactionRepository } from '../repository/bank-transaction-repository.js';
import { CardPaymentRepository } from '../repository/card-payment-repository.js';
import { PeriodRepository } from '../repository/period-repository.js';
import { validationError } from '../utils/validation-error.js';
import { CardService } from './card-service.js';
import { cardNotTracked, cardPaymentNotFound } from '../utils/card-errors.js';
import { paymentValues } from '../utils/card-validation.js';

export class CardPaymentService {
  private repository: CardPaymentRepository;
  private bankTransactions: BankTransactionRepository;
  private cardService: CardService;
  private periodRepository: PeriodRepository;

  constructor(private userId: string) {
    this.repository = new CardPaymentRepository(userId);
    this.bankTransactions = new BankTransactionRepository(userId);
    this.cardService = new CardService(userId);
    this.periodRepository = new PeriodRepository(userId, Card.sequelize);
  }

  async list(cardId: string): Promise<{ payment: CardPayment; fromBank: boolean }[]> {
    await this.cardService.get(cardId);
    const payments = await this.repository.listForCard(cardId);
    const linked = await this.bankTransactions.listLiveCardPaymentIds();
    return payments.map((payment) => ({
      payment,
      fromBank: linked.includes(payment.id),
    }));
  }

  async fromBank(paymentId: string): Promise<boolean> {
    return (await this.bankTransactions.findLiveByCardPaymentId(paymentId)) != null;
  }

  async record(
    { cardId, periodId, bankTransactionId, ...input }: RecordCardPaymentInput,
    transaction?: Transaction
  ): Promise<CardPayment> {
    if (bankTransactionId) {
      throw validationError('Use the bank confirmation path for bankTransactionId', 'bankTransactionId');
    }
    const fields = { cardId, periodId: periodId ?? null, ...paymentValues(input) };
    const card = await this.cardService.get(cardId);
    if (!card.paymentMode) {
      throw cardNotTracked();
    }
    if (periodId && !(await this.periodRepository.getPeriodBy({ id: periodId }))) {
      throw validationError('periodId does not match any period', 'periodId');
    }
    const payment = await this.repository.create(fields, transaction);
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
    await this.bankTransactions.ignoreLiveLinks({ cardPaymentId: id });
    if ((await this.repository.delete(id)) === 0) {
      throw cardPaymentNotFound();
    }
    logger.info(`Deleted card payment ${id}`);
    return true;
  }
}
