import { Card } from '../../../src/models/card.js';
import { CardRepository } from '../../../src/repository/card-repository.js';
import { logger } from '../../../src/logger.js';
import { useSqliteModels } from './sqlite-test-db.js';

vi.mock('../../../src/logger.js', () => ({
  logger: { info: vi.fn(), error: vi.fn() },
}));

const userA = 'user-a';
const userB = 'user-b';

describe('CardRepository.findCardByUserId', () => {
  useSqliteModels();
  const repository = new CardRepository();

  afterEach(() => vi.restoreAllMocks());

  it('finds the card only for its owner', async () => {
    const card = await Card.create({ userId: userA, bank: 'BBVA', alias: 'Main', isDebit: true, isDigital: false });

    await expect(repository.findCardByUserId(userA, card.id)).resolves.toMatchObject({
      id: card.id,
      userId: userA,
      bank: 'BBVA',
    });
    await expect(repository.findCardByUserId(userB, card.id)).resolves.toBeNull();
  });

  it('applies the extra filter without letting it override the id or the user', async () => {
    const card = await Card.create({ userId: userA, bank: 'BBVA', isDebit: false, isDigital: true });

    await expect(
      repository.findCardByUserId(userA, card.id, { isDigital: false })
    ).resolves.toBeNull();
    await expect(
      repository.findCardByUserId(userA, card.id, { userId: userB, isDigital: true })
    ).resolves.toMatchObject({ id: card.id });
  });

  it('logs and returns undefined when building the query throws', async () => {
    vi.spyOn(Card, 'findOne').mockImplementation(() => {
      throw new Error('bad where');
    });

    await expect(repository.findCardByUserId(userA, 'card-1')).resolves.toBeUndefined();
    expect(logger.error).toHaveBeenCalledWith('Error finding cards and tags bad where');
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
