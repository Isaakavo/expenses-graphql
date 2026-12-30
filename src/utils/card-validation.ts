import { CardCreditSettingsInput, CardPaymentMode, CurrencyCode, RecordCardPaymentInput } from '../generated/graphql.js';
import { CardFields, CreditSettingsFields } from '../repository/card-repository.js';
import { normalizeComment } from './input-validation.js';
import { assertIsoDate } from './iso-date.js';
import { validationError } from './validation-error.js';

export const MAX_CARD_TEXT_LENGTH = 50;

export type CardInput = {
  bank: string;
  alias?: string | null;
  isDebit?: boolean | null;
  isDigital?: boolean | null;
  currency?: CurrencyCode | null;
};

export const NO_CREDIT_SETTINGS: CreditSettingsFields = {
  paymentMode: null,
  statementDay: null,
  paymentDueDay: null,
  creditLimit: null,
  openingBalance: null,
  balanceSince: null,
};

const assertDayOfMonth = (value: number | null | undefined, argumentName: string): number => {
  if (value == null || !Number.isInteger(value) || value < 1 || value > 31) {
    throw validationError(`${argumentName} must be a day of the month from 1 to 31`, argumentName);
  }
  return value;
};

const assertAmount = (value: number, argumentName: string, { allowZero }: { allowZero: boolean }) => {
  const rounded = Number(value.toFixed(2));
  if (!Number.isFinite(value) || rounded < 0 || (!allowZero && rounded === 0) || rounded >= 1e10) {
    throw validationError(`${argumentName} must be ${allowZero ? 'zero or more' : 'greater than zero'}`, argumentName);
  }
  return rounded.toFixed(2);
};

const statementDays = ({ paymentMode, statementDay, paymentDueDay }: CardCreditSettingsInput) => {
  if (paymentMode === CardPaymentMode.FORTNIGHTLY && statementDay == null && paymentDueDay == null) {
    return { statementDay: null, paymentDueDay: null };
  }
  return {
    statementDay: assertDayOfMonth(statementDay, 'statementDay'),
    paymentDueDay: assertDayOfMonth(paymentDueDay, 'paymentDueDay'),
  };
};

export const toCreditSettingsFields = (input: CardCreditSettingsInput): CreditSettingsFields => ({
  paymentMode: input.paymentMode,
  ...statementDays(input),
  creditLimit: input.creditLimit == null ? null : assertAmount(input.creditLimit, 'creditLimit', { allowZero: false }),
  openingBalance: assertAmount(input.openingBalance ?? 0, 'openingBalance', { allowZero: true }),
  balanceSince: assertIsoDate(input.balanceSince, 'balanceSince'),
});

const assertLength = (value: string, argumentName: string) => {
  if (value.length > MAX_CARD_TEXT_LENGTH) {
    throw validationError(
      `${argumentName} must be at most ${MAX_CARD_TEXT_LENGTH} characters`,
      argumentName
    );
  }
};

export const toCardFields = ({ bank, alias, isDebit, isDigital, currency }: CardInput): CardFields => {
  const trimmedBank = bank.trim();
  if (trimmedBank === '') {
    throw validationError('bank is required', 'bank');
  }
  assertLength(trimmedBank, 'bank');
  const trimmedAlias = alias?.trim();
  if (trimmedAlias) {
    assertLength(trimmedAlias, 'alias');
  }
  return {
    bank: trimmedBank,
    ...(alias !== undefined && { alias: trimmedAlias || null }),
    ...(isDebit != null && { isDebit }),
    ...(isDigital != null && { isDigital }),
    ...(currency && { currency }),
  };
};

const assertPaymentAmount = (amount: number) => {
  const rounded = Number(amount.toFixed(2));
  if (!Number.isFinite(amount) || rounded <= 0 || rounded >= 1e10) {
    throw validationError('amount must be greater than zero', 'amount');
  }
  return rounded.toFixed(2);
};

export const paymentValues = ({ amount, paidOn, comment }: Omit<RecordCardPaymentInput, 'cardId'>) => ({
  amount: assertPaymentAmount(amount),
  paidOn: assertIsoDate(paidOn, 'paidOn'),
  comment: normalizeComment(comment),
});
