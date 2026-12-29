import { Card } from '../models/card.js';
import { Expense } from '../models/expense.js';
import { Goal } from '../models/goal.js';

export type CardFields = Partial<
  Pick<Card, 'bank' | 'alias' | 'isDebit' | 'isDigital' | 'currency'>
>;

export class CardRepository {
  constructor(private userId: string) {}

  async list(includeArchived = false): Promise<Card[]> {
    return Card.findAll({
      where: { userId: this.userId, ...(!includeArchived && { archivedAt: null }) },
      order: [
        ['createdAt', 'ASC'],
        ['id', 'ASC'],
      ],
    });
  }

  async find(id: string): Promise<Card | null> {
    return Card.findOne({ where: { id, userId: this.userId } });
  }

  async create(fields: CardFields): Promise<Card> {
    return Card.create({ ...fields, userId: this.userId });
  }

  async ownsCard(id: string): Promise<boolean> {
    return (await Card.count({ where: { id, userId: this.userId } })) > 0;
  }

  async countExpenses(id: string): Promise<number> {
    return Expense.count({ where: { cardId: id, userId: this.userId } });
  }

  async clearGoalDefault(id: string): Promise<void> {
    await Goal.update({ defaultCardId: null }, { where: { defaultCardId: id, userId: this.userId } });
  }

  async delete(id: string): Promise<number> {
    return Card.destroy({ where: { id, userId: this.userId } });
  }
}
