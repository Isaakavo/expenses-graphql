import { CardBalanceDTO, CardBalancesDTO, CardCreditSettingsDTO, CardDTO, CardPaymentDTO } from '../dto/card-dto.js';
import { CardStatement, CurrencyCode } from '../generated/graphql.js';
import { Card } from '../models/card.js';
import { CardPayment } from '../models/card-payment.js';
import { CardBalanceResult } from '../service/card-balance-service.js';
import { CardStatementCents } from '../utils/card-balance.js';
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

export const adaptCardPayment = (
  payment: CardPayment,
  fromBank = false
): CardPaymentDTO => ({
  id: payment.id,
  cardId: payment.cardId,
  amount: formatCurrency(Number(payment.amount)),
  paidOn: payment.paidOn,
  comment: payment.comment ?? null,
  fromBank,
});

const money = (cents: number) => formatCurrency(cents / 100);

const adaptStatement = (statement: CardStatementCents | null): CardStatement | null =>
  statement && {
    closedOn: statement.closedOn,
    dueOn: statement.dueOn,
    nextClosingOn: statement.nextClosingOn,
    amountDue: money(statement.amountDue),
    currentCycle: money(statement.currentCycle),
  };

export const adaptCardBalance = (balance: CardBalanceResult): CardBalanceDTO => ({
  card: adaptCardDTO(balance.card),
  currency: balance.currency,
  balance: money(balance.balance),
  toPay: money(balance.toPay),
  newCharges: money(balance.newCharges),
  carriedOver: money(balance.carriedOver),
  lastPayment:
    balance.lastPayment &&
    adaptCardPayment(balance.lastPayment, balance.lastPaymentFromBank === true),
  scheduled: money(balance.scheduled),
  creditUsed: money(balance.creditUsed),
  availableCredit: balance.availableCredit == null ? null : money(balance.availableCredit),
  usedPercentage: balance.usedFraction == null ? null : Math.round(balance.usedFraction * 10000) / 100,
  statement: adaptStatement(balance.statement),
  pendingRateCount: balance.pendingRateCount,
  period: balance.period && {
    id: balance.period.id,
    charged: money(balance.period.charged),
    paid: money(balance.period.paid),
    toPay: money(balance.period.toPay),
  },
});

export const adaptCardBalances = (balances: CardBalanceResult[]): CardBalancesDTO => {
  const toPayByCurrency = balances.reduce<Partial<Record<CurrencyCode, number>>>(
    (totals, balance) => ({ ...totals, [balance.currency]: (totals[balance.currency] ?? 0) + balance.toPay }),
    {}
  );
  return {
    cards: balances.map(adaptCardBalance),
    totals: Object.entries(toPayByCurrency).map(([currency, cents]) => ({
      currency: currency as CurrencyCode,
      toPay: money(cents),
    })),
  };
};
