import { Card } from '../../../src/models/card.js';
import { CardRepository } from '../../../src/repository/card-repository.js';
import { useSqliteModels } from './sqlite-test-db.js';

const owner = new CardRepository('user-a');
const stranger = new CardRepository('user-b');

describe('CardRepository', () => {
  useSqliteModels();

  const createCard = (bank = 'BBVA') => owner.create({ bank, isDebit: true, isDigital: false });

  it('lists only the cards of the user, oldest first', async () => {
    await createCard('BBVA');
    await createCard('Nu');

    expect((await owner.list()).map((card) => card.bank)).toEqual(['BBVA', 'Nu']);
    await expect(stranger.list()).resolves.toEqual([]);
  });

  it('finds and owns a card only for its owner', async () => {
    const card = await createCard();

    await expect(owner.find(card.id)).resolves.toMatchObject({ id: card.id, userId: 'user-a' });
    await expect(owner.ownsCard(card.id)).resolves.toBe(true);
    await expect(stranger.find(card.id)).resolves.toBeNull();
    await expect(stranger.ownsCard(card.id)).resolves.toBe(false);
  });

  it('deletes a card only for its owner', async () => {
    const card = await createCard();

    await expect(stranger.delete(card.id)).resolves.toBe(0);
    await expect(owner.delete(card.id)).resolves.toBe(1);
    await expect(Card.count()).resolves.toBe(0);
  });
});

describe('CardRepository.ownsCard', () => {
  useSqliteModels();
  const repository = new CardRepository();

  it('is true only for the owner of the card', async () => {
    const card = await Card.create({ userId: userA, bank: 'BBVA', isDebit: true, isDigital: false });

    await expect(repository.ownsCard(userA, card.id)).resolves.toBe(true);
    await expect(repository.ownsCard(userB, card.id)).resolves.toBe(false);
  });
});
