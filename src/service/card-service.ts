import { CardCreditSettingsInput } from '../generated/graphql.js';
import { logger } from '../logger.js';
import { Card } from '../models/card.js';
import { CardRepository } from '../repository/card-repository.js';
import { cardHasExpenses, cardNotCredit, cardNotFound } from '../utils/card-errors.js';
import { CardInput, NO_CREDIT_SETTINGS, toCardFields, toCreditSettingsFields } from '../utils/card-validation.js';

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
      throw cardNotFound();
    }
    return card;
  }

  async create(input: CardInput): Promise<Card> {
    const card = await this.cardRepository.create(toCardFields(input));
    logger.info(`Created card ${card.id}`);
    return card;
  }

  async update(id: string, input: CardInput): Promise<Card> {
    const fields = toCardFields(input);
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
      throw cardNotCredit();
    }
    return card.update(fields);
  }

  async delete(id: string): Promise<boolean> {
    await this.cardRepository.transaction(async (transaction) => {
      if (!(await this.cardRepository.lock(id, transaction))) {
        throw cardNotFound();
      }
      if ((await this.cardRepository.countExpenses(id, transaction)) > 0) {
        throw cardHasExpenses();
      }
      await this.cardRepository.delete(id, transaction);
    });
    logger.info(`Deleted card ${id}`);
    return true;
  }
}
