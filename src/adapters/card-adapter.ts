import { CardDTO } from '../dto/card-dto.js';

type CardSource = Omit<CardDTO, 'archived'> & { archivedAt?: Date | null };

export const adaptCardDTO = (card: CardSource): CardDTO => {
  return {
    id: card.id,
    userId: card.userId,
    bank: card.bank,
    alias: card.alias,
    isDebit: card.isDebit,
    isDigital: card.isDigital,
    currency: card.currency ?? null,
    archived: card.archivedAt != null,
  };
};
