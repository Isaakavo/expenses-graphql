import { Card } from '../../../../src/models/card.js';
import { useSqliteModels } from '../../repository/sqlite-test-db.js';
import { execute, userId } from '../graphql-test-server.js';

vi.mock('../../../../src/logger.js', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));

useSqliteModels();

const seed = (bank: string, owner = userId) =>
  Card.create({ userId: owner, bank, isDebit: true, isDigital: false });

describe('cardList query', () => {
  it('returns only the cards of the user', async () => {
    await seed('BBVA');
    await seed('Nu', 'someone-else');

    const result = await execute('{ cardList { bank userId currency } }');

    expect(result.data).toEqual({ cardList: [{ bank: 'BBVA', userId, currency: null }] });
  });
});

describe('cardById query', () => {
  const CARD_QUERY = 'query Card($cardId: ID!) { cardById(cardId: $cardId) { id bank } }';

  it('returns the card of the user', async () => {
    const card = await seed('BBVA');

    const result = await execute(CARD_QUERY, { cardId: card.id });

    expect(result.data).toEqual({ cardById: { id: card.id, bank: 'BBVA' } });
  });

  it('answers NOT_FOUND for the card of another user', async () => {
    const card = await seed('BBVA', 'someone-else');

    const result = await execute(CARD_QUERY, { cardId: card.id });

    expect(result.errors?.[0]).toMatchObject({ extensions: { code: 'NOT_FOUND' } });
  });
});
