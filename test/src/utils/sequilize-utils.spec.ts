import { GraphQLError } from 'graphql';
import { Model } from 'sequelize';

vi.mock('../../../src/logger.js', () => ({
  logger: { info: vi.fn(), error: vi.fn() },
}));

import { deleteElement, updateElement, validateId } from '../../../src/utils/sequilize-utils.js';
import { logger } from '../../../src/logger.js';

const fakeModel = () => {
  const methods = { findOne: vi.fn(), update: vi.fn(), destroy: vi.fn() };
  const model = { name: 'Card', ...methods } as unknown as typeof Model;
  return { model, ...methods };
};

const caught = async (promise: Promise<unknown>) => {
  const error = await promise.catch((thrown: unknown) => thrown);
  if (!(error instanceof GraphQLError)) {
    throw new Error('expected a GraphQLError');
  }
  return error;
};

beforeEach(() => {
  vi.mocked(logger.info).mockClear();
  vi.mocked(logger.error).mockClear();
});

describe('validateId', () => {
  it('returns the row of the user with that id', async () => {
    const { model, findOne } = fakeModel();
    const row = { id: 'card-1' };
    findOne.mockResolvedValue(row);

    await expect(validateId(model, 'user-1', 'card-1')).resolves.toBe(row);
    expect(findOne).toHaveBeenCalledWith({ where: { userId: 'user-1', id: 'card-1' } });
  });

  it('throws NOT_FOUND with HTTP 404 when the user has no such row', async () => {
    const { model, findOne } = fakeModel();
    findOne.mockResolvedValue(null);

    const error = await caught(validateId(model, 'user-1', 'card-9'));

    expect(error.message).toBe('Card id not found');
    expect(error.extensions).toEqual({ code: 'NOT_FOUND', http: { status: 404 } });
    expect(logger.info).toHaveBeenCalledWith('Couldnt find Card with id card-9');
  });
});

describe('updateElement', () => {
  it('updates only the row of the user and returns the updated rows', async () => {
    const { model, update } = fakeModel();
    const updated = [{ id: 'card-1', alias: 'new' }];
    update.mockResolvedValue([1, updated]);

    await expect(updateElement(model, 'user-1', 'card-1', { alias: 'new' })).resolves.toBe(updated);
    expect(update).toHaveBeenCalledWith(
      { alias: 'new' },
      { where: { id: 'card-1', userId: 'user-1' }, returning: true }
    );
    expect(logger.info).toHaveBeenCalledWith('Updated Card, affectedCount 1');
  });

  it('throws and logs NOT_FOUND when no row of the user was updated', async () => {
    const { model, update } = fakeModel();
    update.mockResolvedValue([0, []]);

    const error = await caught(updateElement(model, 'user-1', 'card-9', { alias: 'x' }));

    expect(error.extensions.code).toBe('NOT_FOUND');
    expect(logger.info).toHaveBeenCalledWith('Couldn\'t update Card, id doesnt exists');
    expect(logger.error).toHaveBeenCalledWith(error);
  });

  it('logs and rethrows a database failure', async () => {
    const { model, update } = fakeModel();
    const failure = new Error('connection lost');
    update.mockRejectedValueOnce(failure);

    await expect(updateElement(model, 'user-1', 'card-1', {})).rejects.toBe(failure);
    expect(logger.error).toHaveBeenCalledWith(failure);
  });
});

describe('deleteElement', () => {
  it('deletes only the row of the user', async () => {
    const { model, destroy } = fakeModel();
    destroy.mockResolvedValue(1);

    await expect(deleteElement(model, 'user-1', 'card-1')).resolves.toBe(true);
    expect(destroy).toHaveBeenCalledWith({ where: { id: 'card-1', userId: 'user-1' } });
    expect(logger.info).toHaveBeenCalledWith('Deleted 1 Card');
  });

  it('throws CONFLICT with HTTP 409 when nothing was deleted', async () => {
    const { model, destroy } = fakeModel();
    destroy.mockResolvedValue(0);

    const error = await caught(deleteElement(model, 'user-1', 'card-9'));

    expect(error.message).toBe('Couldnt delete Card');
    expect(error.extensions).toEqual({ code: 'CONFLICT', http: { status: 409 } });
  });
});
