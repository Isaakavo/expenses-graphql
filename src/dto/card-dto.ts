import { CardPaymentMode, CurrencyCode } from '../generated/graphql.js';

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
};
