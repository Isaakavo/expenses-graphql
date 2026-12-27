import { GraphQLError } from 'graphql';
import { Card } from '../../../../src/models/index.js';
import { logger } from '../../../../src/logger.js';
import { CurrencyCode } from '../../../../src/generated/graphql.js';
import { deleteElement, updateElement, validateId } from '../../../../src/utils/sequilize-utils.js';
import { execute, userId } from '../graphql-test-server.js';

vi.mock('../../../../src/utils/sequilize-utils.js');
vi.mock('../../../../src/logger.js', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));

const buildCard = (currency: CurrencyCode | null = null) =>
  Card.build({ id: 'card-1', userId, bank: 'BBVA', alias: 'Main', isDebit: true, isDigital: false, currency });

const notFound = () => new GraphQLError('Card id not found', { extensions: { code: 'NOT_FOUND' } });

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
    vi.mocked(updateElement).mockResolvedValue([buildCard(CurrencyCode.USD)]);

    const result = await execute(UPDATE_MUTATION, {
      input: { id: 'card-1', bank: 'BBVA', alias: 'Main', isDebit: true, isDigital: false, currency: 'USD' },
    });

    expect(updateElement).toHaveBeenCalledWith(Card, userId, 'card-1', {
      bank: 'BBVA',
      alias: 'Main',
      isDebit: true,
      isDigital: false,
      currency: 'USD',
    });
    expect(result.data).toEqual({ updateCard: { id: 'card-1', bank: 'BBVA', currency: 'USD' } });
  });

  it('leaves the currency untouched when it is not sent', async () => {
    vi.mocked(updateElement).mockResolvedValue([buildCard()]);

    await execute(UPDATE_MUTATION, { input: { id: 'card-1', bank: 'BBVA' } });

    expect(vi.mocked(updateElement).mock.calls[0][3]).toEqual({
      bank: 'BBVA',
      alias: undefined,
      isDebit: undefined,
      isDigital: undefined,
    });
  });

  it('surfaces NOT_FOUND when the card does not belong to the user', async () => {
    vi.mocked(updateElement).mockRejectedValue(notFound());

    const result = await execute(UPDATE_MUTATION, { input: { id: 'other', bank: 'BBVA' } });

    expect(result.errors?.[0]).toMatchObject({ path: ['updateCard'], extensions: { code: 'NOT_FOUND' } });
  });
});

describe('deleteCard mutation', () => {
  const DELETE_MUTATION = 'mutation Delete($id: ID!) { deleteCard(id: $id) }';

  it('validates ownership and deletes the card', async () => {
    vi.mocked(validateId).mockResolvedValue(buildCard());
    vi.mocked(deleteElement).mockResolvedValue(true);

    const result = await execute(DELETE_MUTATION, { id: 'card-1' });

    expect(validateId).toHaveBeenCalledWith(Card, userId, 'card-1');
    expect(deleteElement).toHaveBeenCalledWith(Card, userId, 'card-1');
    expect(result.data).toEqual({ deleteCard: true });
  });

  it('surfaces NOT_FOUND without deleting when the card does not belong to the user', async () => {
    vi.mocked(validateId).mockRejectedValue(notFound());

    const result = await execute(DELETE_MUTATION, { id: 'other' });

    expect(deleteElement).not.toHaveBeenCalled();
    expect(result.errors?.[0]).toMatchObject({ path: ['deleteCard'], extensions: { code: 'NOT_FOUND' } });
  });
});
