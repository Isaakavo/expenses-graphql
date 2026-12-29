import { CardDTO } from '../dto/card-dto.js';

export const adaptCardDTO = (card: CardDTO): CardDTO => {
  return {
    id: card.id,
    userId: card.userId,
    bank: card.bank,
    alias: card.alias,
    isDebit: card.isDebit,
    isDigital: card.isDigital,
    currency: card.currency ?? null,
  };
};
