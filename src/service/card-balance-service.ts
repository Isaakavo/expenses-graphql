import { parseISO } from 'date-fns';
import { CurrencyCode } from '../generated/graphql.js';
import { Card } from '../models/card.js';
import { CardPayment } from '../models/card-payment.js';
import { CardPaymentRepository } from '../repository/card-payment-repository.js';
import { CardCharge, CardRepository } from '../repository/card-repository.js';
import { BalanceCharge, CardBalanceCents, cardBalance } from '../utils/card-balance.js';
import { assertIsoDate, isoDay } from '../utils/iso-date.js';
import { UserSettingsService } from './user-settings-service.js';

export type CardBalanceResult = CardBalanceCents<CardPayment> & {
  card: Card;
  currency: CurrencyCode;
};

const toBalanceCharge = (charge: CardCharge): BalanceCharge => ({
  day: isoDay(new Date(charge.payBefore)),
  total: String(charge.total),
  currency: charge.currency,
  originalTotal: charge.originalTotal == null ? null : String(charge.originalTotal),
  originalCurrency: charge.originalCurrency,
});

export class CardBalanceService {
  private cardRepository: CardRepository;
  private paymentRepository: CardPaymentRepository;
  private userSettingsService: UserSettingsService;

  constructor(userId: string) {
    this.cardRepository = new CardRepository(userId);
    this.paymentRepository = new CardPaymentRepository(userId);
    this.userSettingsService = new UserSettingsService(userId);
  }

  async balances(today: string): Promise<CardBalanceResult[]> {
    const day = assertIsoDate(today, 'today');
    const cards = await this.cardRepository.listTrackedCredit();
    if (cards.length === 0) {
      return [];
    }
    const ids = cards.map((card) => card.id);
    const earliest = cards.map((card) => card.balanceSince).sort()[0];
    const [charges, payments, defaultCurrency] = await Promise.all([
      this.cardRepository.chargesSince(ids, parseISO(`${earliest}T00:00:00Z`)),
      this.paymentRepository.listUntil(ids, day),
      this.userSettingsService.getDefaultCurrency(),
    ]);
    return cards.map((card) => {
      const currency = card.currency ?? defaultCurrency;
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
        charges.filter((charge) => charge.cardId === card.id).map(toBalanceCharge),
        payments.filter((payment) => payment.cardId === card.id),
        day
      );
      return { ...balance, card, currency };
    });
  }
}
