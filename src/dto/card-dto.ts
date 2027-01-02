import { CardPaymentMode, CardStatement, CurrencyCode } from '../generated/graphql.js';

export type CardCreditSettingsDTO = {
  paymentMode: CardPaymentMode;
  statementDay: number | null;
  paymentDueDay: number | null;
  creditLimit: string | null;
  openingBalance: string;
  balanceSince: string;
};

export type CardDTO = {
  id: string;
  bank: string;
  userId: string;
  alias: string;
  isDebit: boolean;
  isDigital: boolean;
  currency: CurrencyCode | null;
  archived: boolean;
  creditSettings: CardCreditSettingsDTO | null;
};

export type CardPaymentDTO = {
  id: string;
  cardId: string;
  amount: string;
  paidOn: string;
  comment: string | null;
  fromBank: boolean;
};

export type CardBalanceDTO = {
  card: CardDTO;
  currency: CurrencyCode;
  balance: string;
  toPay: string;
  newCharges: string;
  carriedOver: string;
  lastPayment: CardPaymentDTO | null;
  scheduled: string;
  creditUsed: string;
  availableCredit: string | null;
  usedPercentage: number | null;
  statement: CardStatement | null;
  pendingRateCount: number;
  period: { id: string; charged: string; paid: string; toPay: string } | null;
};

export type CardBalancesDTO = {
  cards: CardBalanceDTO[];
  totals: { currency: CurrencyCode; toPay: string }[];
};
