import { Card } from '../models/card.js';
import { logger } from '../logger.js';
import { WhereOptions } from 'sequelize';

export class CardRepository {
  async findCardByUserId(userId: string, expenseId: string, where: WhereOptions = {}) {
    try {
      return Card.findOne({
        where: {
          ...where,
          id: expenseId,
          userId,
        },
      });
    } catch (error) {
      logger.error(`Error finding cards and tags ${error.message}`);
    }
  }

  async ownsCard(userId: string, cardId: string): Promise<boolean> {
    return (await Card.count({ where: { id: cardId, userId } })) > 0;
  }
}
