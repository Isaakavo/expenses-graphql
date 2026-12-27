import { logger } from '../../../../src/logger.js';
import type { User } from '../../../../src/index.js';
import { buildContext, execute, userId } from '../graphql-test-server.js';

vi.mock('../../../../src/logger.js', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));

const login = (user: User | undefined) => execute<{ login: { status: string } }>('{ login { status } }', {}, buildContext({ user }));

beforeEach(() => {
  vi.clearAllMocks();
});

describe('login query', () => {
  it('is authenticated when the token has a user and an expiration', async () => {
    const result = await login({ userId, exp: 1893456000 });

    expect(result.data).toEqual({ login: { status: 'AUTHENTICATED' } });
    expect(logger.info).toHaveBeenCalledWith('JWT is valid, authenticated');
  });

  it.each([
    ['the user id', { userId: '', exp: 1893456000 }],
    ['the expiration', { userId }],
  ])('is unauthenticated when the token misses %s', async (_, user) => {
    const result = await login(user);

    expect(result.data).toEqual({ login: { status: 'UNAUTHENTICATED' } });
    expect(logger.error).toHaveBeenCalledWith('userId or expiration time missing');
  });

  it('is unauthenticated when the context has no user', async () => {
    const result = await login(undefined);

    expect(result.data).toEqual({ login: { status: 'UNAUTHENTICATED' } });
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('Error while trying to validate user TypeError'));
  });
});
