import { GraphQLError } from 'graphql';
import { CurrencyCode } from '../generated/graphql.js';
import { logger } from '../logger.js';
import { Card } from '../models/card.js';
import { CardFields, CardRepository } from '../repository/card-repository.js';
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
    return card.update(fields);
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
