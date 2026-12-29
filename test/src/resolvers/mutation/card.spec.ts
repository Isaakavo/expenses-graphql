import { Card } from '../../../../src/models/card.js';
import { useSqliteModels } from '../../repository/sqlite-test-db.js';
import { execute, userId } from '../graphql-test-server.js';

vi.mock('../../../../src/logger.js', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));

const CREATE =
  'mutation Create($input: CreateCardInput) { createCard(input: $input) { id bank alias isDebit isDigital currency } }';
const UPDATE =
  'mutation Update($input: UpdateCardInput) { updateCard(input: $input) { id bank alias isDebit currency } }';
const DELETE = 'mutation Delete($id: ID!) { deleteCard(id: $id) }';

const invalid = (argumentName: string) => ({
  extensions: { code: 'VALIDATION_ERROR', argumentName },
});
const notFound = { extensions: { code: 'NOT_FOUND' } };

useSqliteModels();

const seed = (overrides: Partial<Pick<Card, 'userId'>> = {}) =>
  Card.create({ userId, bank: 'BBVA', alias: 'Main', isDebit: true, isDigital: false, ...overrides });

describe('createCard mutation', () => {
  it('creates a trimmed card with its currency for the user', async () => {
    const result = await execute(CREATE, {
      input: { bank: ' BBVA ', alias: ' Main ', isDebit: true, isDigital: false, currency: 'USD' },
    });

    expect(result.data?.createCard).toMatchObject({
      bank: 'BBVA',
      alias: 'Main',
      isDebit: true,
      isDigital: false,
      currency: 'USD',
    });
    await expect(Card.findOne()).resolves.toMatchObject({ userId });
  });

  it('stores a blank alias as null', async () => {
    const result = await execute(CREATE, { input: { bank: 'Nu', alias: '  ' } });

    expect(result.data?.createCard).toMatchObject({ alias: null, currency: null });
  });

  it.each([
    ['bank', { bank: ' ' }],
    ['bank', { bank: 'a'.repeat(51) }],
    ['alias', { bank: 'BBVA', alias: 'a'.repeat(51) }],
  ])('rejects an invalid %s without creating anything', async (argumentName, input) => {
    const result = await execute(CREATE, { input });

    expect(result.errors?.[0]).toMatchObject(invalid(argumentName));
    await expect(Card.count()).resolves.toBe(0);
  });
});

describe('updateCard mutation', () => {
  it('changes only the sent fields', async () => {
    const card = await seed();

    const result = await execute(UPDATE, { input: { id: card.id, bank: 'Nu', currency: 'USD' } });

    expect(result.data?.updateCard).toEqual({
      id: card.id,
      bank: 'Nu',
      alias: 'Main',
      isDebit: true,
      currency: 'USD',
    });
  });

  it('keeps the stored currency when it is omitted or null', async () => {
    const card = await seed();
    await execute(UPDATE, { input: { id: card.id, bank: 'BBVA', currency: 'MXN' } });

    await execute(UPDATE, { input: { id: card.id, bank: 'BBVA' } });
    const result = await execute(UPDATE, { input: { id: card.id, bank: 'BBVA', currency: null } });

    expect(result.data?.updateCard).toMatchObject({ currency: 'MXN' });
  });

  it('clears the alias with an empty string and changes the type', async () => {
    const card = await seed();

    const result = await execute(UPDATE, {
      input: { id: card.id, bank: 'BBVA', alias: '', isDebit: false, isDigital: true },
    });

    expect(result.data?.updateCard).toMatchObject({ alias: null, isDebit: false });
  });

  it('does not touch the card of another user', async () => {
    const card = await seed({ userId: 'someone-else' });

    const result = await execute(UPDATE, { input: { id: card.id, bank: 'Nu' } });

    expect(result.errors?.[0]).toMatchObject(notFound);
    await expect(Card.findByPk(card.id)).resolves.toMatchObject({ bank: 'BBVA' });
  });
});

describe('deleteCard mutation', () => {
  it('deletes the card of the user', async () => {
    const card = await seed();

    const result = await execute(DELETE, { id: card.id });

    expect(result.data).toEqual({ deleteCard: true });
    await expect(Card.count()).resolves.toBe(0);
  });

  it('does not delete the card of another user', async () => {
    const card = await seed({ userId: 'someone-else' });

    const result = await execute(DELETE, { id: card.id });

    expect(result.errors?.[0]).toMatchObject(notFound);
    await expect(Card.count()).resolves.toBe(1);
  });
});
