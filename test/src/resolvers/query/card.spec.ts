import { Card } from '../../../../src/models/index.js';
import { logger } from '../../../../src/logger.js';
import { CurrencyCode } from '../../../../src/generated/graphql.js';
import { execute, userId } from '../graphql-test-server.js';

vi.mock('../../../../src/logger.js', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));

const buildCard = (overrides: Partial<Pick<Card, 'id' | 'alias' | 'currency'>> = {}) =>
  Card.build({
    id: 'card-1',
    userId,
    bank: 'BBVA',
    alias: 'Main',
    isDebit: true,
    isDigital: false,
    currency: null,
    ...overrides,
  });

beforeEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe('cardList query', () => {
  it('returns the cards of the user', async () => {
    const findAll = vi
      .spyOn(Card, 'findAll')
      .mockResolvedValue([buildCard(), buildCard({ id: 'card-2', alias: 'Travel', currency: CurrencyCode.USD })]);

    const result = await execute('{ cardList { id userId bank alias isDebit isDigital currency } }');

    expect(findAll).toHaveBeenCalledWith({ where: { userId } });
    expect(logger.info).toHaveBeenCalledWith('returning 2 cards');
    expect(result.data).toEqual({
      cardList: [
        { id: 'card-1', userId, bank: 'BBVA', alias: 'Main', isDebit: true, isDigital: false, currency: null },
        { id: 'card-2', userId, bank: 'BBVA', alias: 'Travel', isDebit: true, isDigital: false, currency: 'USD' },
      ],
    });
  });
});

describe('cardById query', () => {
  const CARD_QUERY = 'query Card($cardId: ID!) { cardById(cardId: $cardId) { id bank } }';

  it('returns the card scoped to the user', async () => {
    const findOne = vi.spyOn(Card, 'findOne').mockResolvedValue(buildCard());

    const result = await execute(CARD_QUERY, { cardId: 'card-1' });

    expect(findOne).toHaveBeenCalledWith({ where: { id: 'card-1', userId } });
    expect(result.data).toEqual({ cardById: { id: 'card-1', bank: 'BBVA' } });
  });

  it('fails when the card does not belong to the user', async () => {
    vi.spyOn(Card, 'findOne').mockResolvedValue(null);

    const result = await execute(CARD_QUERY, { cardId: 'other' });

    expect(result.data).toEqual({ cardById: null });
    expect(result.errors?.[0]).toMatchObject({ message: 'The card id doesnt exists', path: ['cardById'] });
    expect(logger.error).toHaveBeenCalledWith('[cardById] The card id doesnt exists', expect.anything());
  });
});
