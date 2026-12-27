import { Card } from '../../../../src/models/index.js';
import { logger } from '../../../../src/logger.js';
import { CurrencyCode } from '../../../../src/generated/graphql.js';
import { execute, userId } from '../graphql-test-server.js';

vi.mock('../../../../src/logger.js', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));

const buildCard = (currency: CurrencyCode | null = null) =>
  Card.build({ id: 'card-1', userId, bank: 'BBVA', alias: 'Main', isDebit: true, isDigital: false, currency });

beforeEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe('createCard mutation', () => {
  const CREATE_MUTATION = 'mutation Create($input: CreateCardInput) { createCard(input: $input) { id bank alias isDebit isDigital } }';

  it('creates the card for the user', async () => {
    const create = vi.spyOn(Card, 'create').mockResolvedValue(buildCard());

    const result = await execute(CREATE_MUTATION, {
      input: { bank: 'BBVA', alias: 'Main', isDebit: true, isDigital: false },
    });

    expect(create).toHaveBeenCalledWith({ userId, alias: 'Main', bank: 'BBVA', isDebit: true, isDigital: false });
    expect(result.data).toEqual({
      createCard: { id: 'card-1', bank: 'BBVA', alias: 'Main', isDebit: true, isDigital: false },
    });
  });

  it('rejects an empty bank without creating anything', async () => {
    const create = vi.spyOn(Card, 'create');

    const result = await execute(CREATE_MUTATION, { input: { bank: '' } });

    expect(create).not.toHaveBeenCalled();
    expect(result.errors?.[0]).toMatchObject({ message: 'You need to pass a bank value', path: ['createCard'] });
    expect(logger.error).toHaveBeenCalledWith('Error creating card You need to pass a bank value');
  });

  it('logs and rethrows database errors', async () => {
    vi.spyOn(Card, 'create').mockRejectedValue(new Error('connection lost'));

    const result = await execute(CREATE_MUTATION, { input: { bank: 'BBVA' } });

    expect(result.errors?.[0].message).toBe('connection lost');
    expect(logger.error).toHaveBeenCalledWith('Error creating card connection lost');
    expect(logger.error).toHaveBeenCalledWith('[createCard] connection lost', expect.anything());
  });
});

describe('updateCard mutation', () => {
  const UPDATE_MUTATION = 'mutation Update($input: UpdateCardInput) { updateCard(input: $input) { id bank currency } }';

  it('updates the card scoped to the user and sets the currency when sent', async () => {
    const update = vi.spyOn(Card, 'update').mockResolvedValue([1, [buildCard(CurrencyCode.USD)]]);

    const result = await execute(UPDATE_MUTATION, {
      input: { id: 'card-1', bank: 'BBVA', alias: 'Main', isDebit: true, isDigital: false, currency: 'USD' },
    });

    expect(update).toHaveBeenCalledWith(
      { bank: 'BBVA', alias: 'Main', isDebit: true, isDigital: false, currency: 'USD' },
      { where: { id: 'card-1', userId }, returning: true }
    );
    expect(result.data).toEqual({ updateCard: { id: 'card-1', bank: 'BBVA', currency: 'USD' } });
  });

  it('leaves the currency untouched when it is not sent', async () => {
    const update = vi.spyOn(Card, 'update').mockResolvedValue([1, [buildCard()]]);

    await execute(UPDATE_MUTATION, { input: { id: 'card-1', bank: 'BBVA' } });

    expect(update.mock.calls[0][0]).toEqual({ bank: 'BBVA', alias: undefined, isDebit: undefined, isDigital: undefined });
  });

  it('returns NOT_FOUND when the card does not belong to the user', async () => {
    vi.spyOn(Card, 'update').mockResolvedValue([0, []]);

    const result = await execute(UPDATE_MUTATION, { input: { id: 'other', bank: 'BBVA' } });

    expect(result.errors?.[0]).toMatchObject({ path: ['updateCard'], extensions: { code: 'NOT_FOUND' } });
  });
});

describe('deleteCard mutation', () => {
  const DELETE_MUTATION = 'mutation Delete($id: ID!) { deleteCard(id: $id) }';

  it('validates ownership and deletes the card', async () => {
    const findOne = vi.spyOn(Card, 'findOne').mockResolvedValue(buildCard());
    const destroy = vi.spyOn(Card, 'destroy').mockResolvedValue(1);

    const result = await execute(DELETE_MUTATION, { id: 'card-1' });

    expect(findOne).toHaveBeenCalledWith({ where: { userId, id: 'card-1' } });
    expect(destroy).toHaveBeenCalledWith({ where: { id: 'card-1', userId } });
    expect(result.data).toEqual({ deleteCard: true });
  });

  it('returns NOT_FOUND without deleting when the card does not belong to the user', async () => {
    vi.spyOn(Card, 'findOne').mockResolvedValue(null);
    const destroy = vi.spyOn(Card, 'destroy');

    const result = await execute(DELETE_MUTATION, { id: 'other' });

    expect(destroy).not.toHaveBeenCalled();
    expect(result.errors?.[0].extensions).toMatchObject({ code: 'NOT_FOUND' });
  });
});
