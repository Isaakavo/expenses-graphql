import { GraphQLError } from 'graphql';
import { CardCreditSettingsInput, CardPaymentMode, CurrencyCode } from '../generated/graphql.js';
import { logger } from '../logger.js';
import { Card } from '../models/card.js';
import { CardFields, CardRepository, CreditSettingsFields } from '../repository/card-repository.js';
import { assertIsoDate } from '../utils/iso-date.js';
import { validationError } from '../utils/validation-error.js';

export const MAX_CARD_TEXT_LENGTH = 50;

export type CardInput = {
  bank: string;
  alias?: string | null;
  isDebit?: boolean | null;
  isDigital?: boolean | null;
  currency?: CurrencyCode | null;
};

const notFound = () =>
  new GraphQLError('Card not found', {
    extensions: { code: 'NOT_FOUND', http: { status: 404 } },
  });

const hasExpenses = () =>
  new GraphQLError('The card has expenses, archive it instead', {
    extensions: { code: 'CARD_HAS_EXPENSES', http: { status: 409 } },
  });

const notCredit = () =>
  new GraphQLError('Only credit cards track payments', {
    extensions: { code: 'CARD_NOT_CREDIT', http: { status: 409 } },
  });

const NO_CREDIT_SETTINGS: CreditSettingsFields = {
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

const assertAbsent = (value: number | null | undefined, argumentName: string) => {
  if (value != null) {
    throw validationError(`${argumentName} only applies to the STATEMENT mode`, argumentName);
  }
};

const assertAmount = (value: number, argumentName: string, { allowZero }: { allowZero: boolean }) => {
  const rounded = Number(value.toFixed(2));
  if (!Number.isFinite(value) || rounded < 0 || (!allowZero && rounded === 0) || rounded >= 1e10) {
    throw validationError(`${argumentName} must be ${allowZero ? 'zero or more' : 'greater than zero'}`, argumentName);
  }
  return rounded.toFixed(2);
};

const statementDays = ({ paymentMode, statementDay, paymentDueDay }: CardCreditSettingsInput) => {
  if (paymentMode === CardPaymentMode.STATEMENT) {
    return {
      statementDay: assertDayOfMonth(statementDay, 'statementDay'),
      paymentDueDay: assertDayOfMonth(paymentDueDay, 'paymentDueDay'),
    };
  }
  assertAbsent(statementDay, 'statementDay');
  assertAbsent(paymentDueDay, 'paymentDueDay');
  return { statementDay: null, paymentDueDay: null };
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

const toFields = ({ bank, alias, isDebit, isDigital, currency }: CardInput): CardFields => {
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

export class CardService {
  private cardRepository: CardRepository;

  constructor(userId: string) {
    this.cardRepository = new CardRepository(userId);
  }

  async list(includeArchived?: boolean | null): Promise<Card[]> {
    return this.cardRepository.list(includeArchived ?? false);
  }

  async get(id: string): Promise<Card> {
    const card = await this.cardRepository.find(id);
    if (!card) {
      throw notFound();
    }
    return card;
  }

  async create(input: CardInput): Promise<Card> {
    const card = await this.cardRepository.create(toFields(input));
    logger.info(`Created card ${card.id}`);
    return card;
  }

  async update(id: string, input: CardInput): Promise<Card> {
    const fields = toFields(input);
    const card = await this.get(id);
    return card.update({ ...fields, ...(fields.isDebit && NO_CREDIT_SETTINGS) });
  }

  async archive(id: string): Promise<Card> {
    const card = await this.get(id);
    await this.cardRepository.clearGoalDefault(id);
    return card.update({ archivedAt: card.archivedAt ?? new Date() });
  }

  async unarchive(id: string): Promise<Card> {
    const card = await this.get(id);
    return card.update({ archivedAt: null });
  }

  async setCreditSettings(id: string, input?: CardCreditSettingsInput | null): Promise<Card> {
    const fields = input ? toCreditSettingsFields(input) : NO_CREDIT_SETTINGS;
    const card = await this.get(id);
    if (input && card.isDebit) {
      throw notCredit();
    }
    return card.update(fields);
  }

  async delete(id: string): Promise<boolean> {
    await this.cardRepository.transaction(async (transaction) => {
      if (!(await this.cardRepository.lock(id, transaction))) {
        throw notFound();
      }
      if ((await this.cardRepository.countExpenses(id, transaction)) > 0) {
        throw hasExpenses();
      }
      await this.cardRepository.delete(id, transaction);
    });
    logger.info(`Deleted card ${id}`);
    return true;
  }
}
