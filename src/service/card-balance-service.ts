import { parseISO } from 'date-fns';
import { CurrencyCode } from '../generated/graphql.js';
import { Card } from '../models/card.js';
import { CardPayment } from '../models/card-payment.js';
import { BankTransactionRepository } from '../repository/bank-transaction-repository.js';
import { CardPaymentRepository } from '../repository/card-payment-repository.js';
import { PeriodRepository } from '../repository/period-repository.js';
import { CardRepository } from '../repository/card-repository.js';
import {
  CardBalanceCents,
  CardPeriodCents,
  cardBalance,
  cardPeriod,
  toBalanceCharge,
} from '../utils/card-balance.js';
import { lastPayDayOf, PeriodDays } from '../utils/period-utils.js';
import { assertIsoDate, isoDay } from '../utils/iso-date.js';
import { validationError } from '../utils/validation-error.js';
import { UserSettingsService } from './user-settings-service.js';

export type CardBalanceResult = CardBalanceCents<CardPayment> & {
  card: Card;
  currency: CurrencyCode;
  period: (CardPeriodCents & { id: string }) | null;
  lastPaymentFromBank: boolean;
};

export class CardBalanceService {
  private cardRepository: CardRepository;
  private paymentRepository: CardPaymentRepository;
  private bankTransactions: BankTransactionRepository;
  private userSettingsService: UserSettingsService;
  private periodRepository: PeriodRepository;

  constructor(userId: string) {
    this.cardRepository = new CardRepository(userId);
    this.paymentRepository = new CardPaymentRepository(userId);
    this.bankTransactions = new BankTransactionRepository(userId);
    this.userSettingsService = new UserSettingsService(userId);
    this.periodRepository = new PeriodRepository(userId, Card.sequelize);
  }

  async balances(today: string, periodId?: string | null): Promise<CardBalanceResult[]> {
    const day = assertIsoDate(today, 'today');
    const period = periodId ? await this.periodDays(periodId) : null;
    const cards = await this.cardRepository.listTrackedCredit();
    if (cards.length === 0) {
      return [];
    }
    const ids = cards.map((card) => card.id);
    const earliest = [...cards.map((card) => card.balanceSince), ...(period ? [period.from] : [])].sort()[0];
    const paidUntil = [day, ...(period ? [lastPayDayOf(period)] : [])].sort().reverse()[0];
    const [charges, payments, defaultCurrency, linkedPaymentIds] = await Promise.all([
      this.cardRepository.chargesSince(ids, parseISO(`${earliest}T00:00:00Z`)),
      this.paymentRepository.listUntil(ids, paidUntil),
      this.userSettingsService.getDefaultCurrency(),
      this.bankTransactions.listLiveCardPaymentIds(),
    ]);
    return cards.map((card) => {
      const currency = card.currency ?? defaultCurrency;
      const cardCharges = charges.filter((charge) => charge.cardId === card.id).map(toBalanceCharge);
      const cardPayments = payments.filter((payment) => payment.cardId === card.id);
      const balance = cardBalance(
        {
          currency,
          paymentMode: card.paymentMode,
          statementDay: card.statementDay,
          paymentDueDay: card.paymentDueDay,
          creditLimit: card.creditLimit,
          openingBalance: card.openingBalance,
          balanceSince: card.balanceSince,
        },
        cardCharges,
        cardPayments,
        day
      );
      return {
        ...balance,
        card,
        currency,
        lastPaymentFromBank:
          balance.lastPayment != null && linkedPaymentIds.includes(balance.lastPayment.id),
        period: period && { id: period.id, ...cardPeriod(currency, cardCharges, cardPayments, period) },
      };
    });
  }

  private async periodDays(periodId: string): Promise<PeriodDays> {
    const period = await this.periodRepository.getPeriodBy({ id: periodId });
    if (!period) {
      throw validationError('periodId does not match any period', 'periodId');
    }
    return { id: period.id, from: isoDay(new Date(period.startDate)), to: isoDay(new Date(period.endDate)) };
  }
}
