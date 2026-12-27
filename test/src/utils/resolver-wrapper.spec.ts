import { GraphQLResolveInfo } from 'graphql';

vi.mock('../../../src/logger.js', () => ({
  logger: { info: vi.fn(), error: vi.fn() },
}));

import { withErrorHandling } from '../../../src/utils/resolver-wrapper.js';
import { logger } from '../../../src/logger.js';

type Args = { id: string };
type Ctx = { userId: string };

const info = {} as GraphQLResolveInfo;
const context = { userId: 'user-1' };

beforeEach(() => vi.mocked(logger.error).mockClear());

describe('withErrorHandling', () => {
  it('calls a function resolver with its arguments and returns its result', async () => {
    const resolver = vi.fn(async (_parent: unknown, args: Args) => `found ${args.id}`);

    const wrapped = withErrorHandling<string, unknown, Ctx, Args>('expenseById', resolver);

    await expect(wrapped({}, { id: 'e-1' }, context, info)).resolves.toBe('found e-1');
    expect(resolver).toHaveBeenCalledWith({}, { id: 'e-1' }, context, info);
    expect(logger.error).not.toHaveBeenCalled();
  });

  it('unwraps a resolver given as an object with resolve', async () => {
    const resolve = vi.fn(async () => 'resolved');

    const wrapped = withErrorHandling<string, unknown, Ctx, Args>('goal', { resolve });

    await expect(wrapped({}, { id: 'g-1' }, context, info)).resolves.toBe('resolved');
    expect(resolve).toHaveBeenCalledWith({}, { id: 'g-1' }, context, info);
  });

  it('logs the error with the resolver name and stack and rethrows it', async () => {
    const error = new Error('boom');
    const wrapped = withErrorHandling<string, unknown, Ctx, Args>('cardList', async () => {
      throw error;
    });

    await expect(wrapped({}, { id: 'c-1' }, context, info)).rejects.toBe(error);
    expect(logger.error).toHaveBeenCalledWith('[cardList] boom', { stack: error.stack });
  });
});
