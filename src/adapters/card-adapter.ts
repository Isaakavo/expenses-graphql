import { CardCreditSettingsDTO, CardDTO, CardPaymentDTO } from '../dto/card-dto.js';
import { Card } from '../models/card.js';
import { CardPayment } from '../models/card-payment.js';
import { formatCurrency } from './income-adapter.js';

type CreditColumns = Partial<
  Pick<Card, 'paymentMode' | 'statementDay' | 'paymentDueDay' | 'creditLimit' | 'openingBalance' | 'balanceSince'>
>;

type CardSource = Omit<CardDTO, 'archived' | 'creditSettings'> & { archivedAt?: Date | null } & CreditColumns;

const adaptCreditSettings = (card: CreditColumns): CardCreditSettingsDTO | null =>
  card.paymentMode && card.balanceSince
    ? {
      paymentMode: card.paymentMode,
      statementDay: card.statementDay ?? null,
      paymentDueDay: card.paymentDueDay ?? null,
      creditLimit: card.creditLimit == null ? null : formatCurrency(Number(card.creditLimit)),
      openingBalance: formatCurrency(Number(card.openingBalance ?? 0)),
      balanceSince: card.balanceSince,
    }
    : null;

export const adaptCardDTO = (card: CardSource): CardDTO => {
  return {
    id: card.id,
    userId: card.userId,
    bank: card.bank,
    alias: card.alias,
    isDebit: card.isDebit,
    isDigital: card.isDigital,
    currency: card.currency ?? null,
    archived: card.archivedAt != null,
    creditSettings: adaptCreditSettings(card),
  };
};

export const adaptCardPayment = (payment: CardPayment): CardPaymentDTO => ({
  id: payment.id,
  cardId: payment.cardId,
  amount: formatCurrency(Number(payment.amount)),
  paidOn: payment.paidOn,
  comment: payment.comment ?? null,
});
