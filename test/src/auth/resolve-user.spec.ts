import { IncomingMessage } from 'http';
import { GraphQLError } from 'graphql';

vi.mock('../../../src/auth/verify-jwt.js', () => ({ verifyJwt: vi.fn() }));

import { resolverUser, validateUserToken } from '../../../src/auth/resolve-user.js';
import { verifyJwt } from '../../../src/auth/verify-jwt.js';
import { User } from '../../../src/index.js';

const request = (headers: IncomingMessage['headers']) => ({ headers }) as IncomingMessage;

const invalidJwt = (run: () => unknown) => {
  try {
    run();
  } catch (error) {
    return error;
  }
  throw new Error('expected INVALID_JWT');
};

beforeEach(() => vi.mocked(verifyJwt).mockReset());

describe('resolverUser', () => {
  it('verifies the x-session-key header and returns the user', async () => {
    const user = { userId: 'user-1', exp: 10 };
    vi.mocked(verifyJwt).mockResolvedValue(user);

    await expect(resolverUser(request({ 'x-session-key': 'token-1' }))).resolves.toEqual(user);
    expect(verifyJwt).toHaveBeenCalledWith('token-1');
  });

  it('verifies an empty token when the header is missing', async () => {
    vi.mocked(verifyJwt).mockRejectedValueOnce(new Error('Invalid kid found'));

    await expect(resolverUser(request({}))).rejects.toThrow('Invalid kid found');
    expect(verifyJwt).toHaveBeenCalledWith('');
  });

  it('throws INVALID_JWT when the verified token has no username', async () => {
    vi.mocked(verifyJwt).mockResolvedValue({ userId: undefined } as unknown as User);

    const error = await resolverUser(request({ 'x-session-key': 'token-1' })).catch(
      (thrown: unknown) => thrown
    );

    expect(error).toBeInstanceOf(GraphQLError);
    expect((error as GraphQLError).extensions).toEqual({
      code: 'INVALID_JWT',
      http: { status: 403 },
    });
  });
});

describe('validateUserToken', () => {
  it('returns a user that has a userId', () => {
    const user = { userId: 'user-1' };

    expect(validateUserToken(user)).toBe(user);
  });

  it.each([
    ['no user', null],
    ['an empty userId', { userId: '' }],
  ])('throws INVALID_JWT for %s', (_label, user) => {
    const error = invalidJwt(() => validateUserToken(user as unknown as User));

    expect(error).toBeInstanceOf(GraphQLError);
    expect((error as GraphQLError).message).toBe('User token is not valid');
    expect((error as GraphQLError).extensions.code).toBe('INVALID_JWT');
  });
});
