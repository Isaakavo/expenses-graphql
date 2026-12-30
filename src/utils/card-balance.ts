import { addMonths } from 'date-fns';
import { CardPaymentMode, CurrencyCode } from '../generated/graphql.js';
import { CardCharge } from '../repository/card-repository.js';
import { isoDay } from './iso-date.js';
import { dayOfMonth, monthOf } from './date-utils.js';
import { AMOUNT_SCALE, parseDecimal } from './decimal.js';
import { lastPayDayOf, PeriodDays } from './period-utils.js';

export type BalanceCard = {
  currency: CurrencyCode;
  paymentMode: CardPaymentMode;
  statementDay: number | null;
  paymentDueDay: number | null;
  creditLimit: string | null;
  openingBalance: string | null;
  balanceSince: string;
};

export type BalanceCharge = {
  day: string;
  total: string;
  currency: CurrencyCode;
  originalTotal: string | null;
  originalCurrency: CurrencyCode | null;
};

export type BalancePayment = {
  paidOn: string;
  amount: string;
};

export type StatementCycle = {
  closedOn: string;
  dueOn: string;
  nextClosingOn: string;
};

export type CardStatementCents = StatementCycle & {
  amountDue: number;
  currentCycle: number;
};

export type CardBalanceCents<P extends BalancePayment = BalancePayment> = {
  balance: number;
  toPay: number;
  newCharges: number;
  carriedOver: number;
  scheduled: number;
  creditUsed: number;
  availableCredit: number | null;
  usedFraction: number | null;
  lastPayment: P | null;
  statement: CardStatementCents | null;
  pendingRateCount: number;
};

const toCents = (amount: string | null) => (amount == null ? 0 : Number(parseDecimal(amount, AMOUNT_SCALE)));

const sum = (values: number[]) => values.reduce((total, value) => total + value, 0);

export const toBalanceCharge = (charge: CardCharge): BalanceCharge => ({
  day: isoDay(new Date(charge.payBefore)),
  total: String(charge.total),
  currency: charge.currency,
  originalTotal: charge.originalTotal == null ? null : String(charge.originalTotal),
  originalCurrency: charge.originalCurrency,
});

const chargeInCardCurrency = (charge: BalanceCharge, currency: CurrencyCode): number | null => {
  if (charge.originalCurrency === currency && charge.originalTotal != null) {
    return toCents(charge.originalTotal);
  }
  return charge.currency === currency ? toCents(charge.total) : null;
};

export const statementCycle = (today: string, statementDay: number, paymentDueDay: number): StatementCycle => {
  const thisMonth = monthOf(today);
  const closesThisMonth = dayOfMonth(thisMonth, statementDay) <= today;
  const closingMonth = closesThisMonth ? thisMonth : addMonths(thisMonth, -1);
  const dueMonth = paymentDueDay > statementDay ? closingMonth : addMonths(closingMonth, 1);
  return {
    closedOn: dayOfMonth(closingMonth, statementDay),
    dueOn: dayOfMonth(dueMonth, paymentDueDay),
    nextClosingOn: dayOfMonth(addMonths(closingMonth, 1), statementDay),
  };
};

export type PeriodPayment = BalancePayment & { periodId?: string | null };

export type CardPeriodCents = { charged: number; paid: number; toPay: number };

export const cardPeriod = (
  currency: CurrencyCode,
  charges: BalanceCharge[],
  payments: PeriodPayment[],
  period: PeriodDays
): CardPeriodCents => {
  const inPeriod = (day: string) => day >= period.from && day <= period.to;
  const until = lastPayDayOf(period);
  // A payment that names no period pays the one that ended before it, as cards are paid on the next payday.
  const paysPeriod = ({ periodId, paidOn }: PeriodPayment) =>
    periodId ? periodId === period.id : paidOn > period.to && paidOn <= until;
  const charged = sum(
    charges.filter((charge) => inPeriod(charge.day)).map((charge) => chargeInCardCurrency(charge, currency) ?? 0)
  );
  const paid = sum(payments.filter(paysPeriod).map((payment) => toCents(payment.amount)));
  return { charged, paid, toPay: Math.max(0, charged - paid) };
};

const latestPayment = <P extends BalancePayment>(payments: P[]) =>
  payments.reduce<P | null>(
    (latest, payment) => (latest == null || payment.paidOn >= latest.paidOn ? payment : latest),
    null
  );

const statementOf = (
  card: BalanceCard,
  today: string,
  amounts: (cycle: StatementCycle) => Pick<CardStatementCents, 'amountDue' | 'currentCycle'>
): CardStatementCents | null => {
  if (card.statementDay == null || card.paymentDueDay == null) {
    return null;
  }
  const cycle = statementCycle(today, card.statementDay, card.paymentDueDay);
  return { ...cycle, ...amounts(cycle) };
};

export const cardBalance = <P extends BalancePayment>(
  card: BalanceCard,
  charges: BalanceCharge[],
  payments: P[],
  today: string
): CardBalanceCents<P> => {
  const tracked = charges.filter((charge) => charge.day >= card.balanceSince);
  const priced = tracked.map((charge) => ({ day: charge.day, cents: chargeInCardCurrency(charge, card.currency) }));
  const convertible = priced.filter((charge): charge is { day: string; cents: number } => charge.cents != null);
  const chargedBy = (until: string) => sum(convertible.filter((charge) => charge.day <= until).map((c) => c.cents));

  const paid = payments.filter((payment) => payment.paidOn >= card.balanceSince && payment.paidOn <= today);
  const paidCents = sum(paid.map((payment) => toCents(payment.amount)));
  const lastPayment = latestPayment(paid);

  const opening = toCents(card.openingBalance);
  const balance = opening + chargedBy(today) - paidCents;
  const owed = Math.max(0, balance);
  const newCharges = Math.min(
    owed,
    sum(
      convertible
        .filter((charge) => charge.day <= today && (lastPayment == null || charge.day > lastPayment.paidOn))
        .map((charge) => charge.cents)
    )
  );
  const scheduled = sum(convertible.filter((charge) => charge.day > today).map((charge) => charge.cents));
  const creditUsed = Math.max(0, balance + scheduled);
  const limit = card.creditLimit == null ? null : toCents(card.creditLimit);

  const statement = statementOf(card, today, (cycle) => ({
    amountDue: Math.max(0, opening + chargedBy(cycle.closedOn) - paidCents),
    currentCycle: chargedBy(today) - chargedBy(cycle.closedOn),
  }));

  return {
    balance,
    toPay: statement && card.paymentMode === CardPaymentMode.STATEMENT ? statement.amountDue : owed,
    newCharges,
    carriedOver: owed - newCharges,
    scheduled,
    creditUsed,
    availableCredit: limit == null ? null : limit - creditUsed,
    usedFraction: limit == null ? null : creditUsed / limit,
    lastPayment,
    statement,
    pendingRateCount: priced.length - convertible.length,
  };
};
