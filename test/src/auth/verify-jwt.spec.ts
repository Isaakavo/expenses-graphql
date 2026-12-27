import { generateKeyPairSync } from 'crypto';
import jwt from 'jsonwebtoken';
import { GraphQLError } from 'graphql';

const { getSigningKey } = vi.hoisted(() => ({ getSigningKey: vi.fn() }));

vi.mock('../../../src/auth/client.js', () => ({
  jwksClientInstance: { getSigningKey },
}));
vi.mock('../../../src/logger.js', () => ({
  logger: { info: vi.fn(), error: vi.fn() },
}));

import { verifyJwt } from '../../../src/auth/verify-jwt.js';
import { logger } from '../../../src/logger.js';

const keyPair = () =>
  generateKeyPairSync('rsa', {
    modulusLength: 2048,
    publicKeyEncoding: { type: 'spki', format: 'pem' },
    privateKeyEncoding: { type: 'pkcs8', format: 'pem' },
  });

const signingKeys = keyPair();
const otherKeys = keyPair();

const sign = (payload: object, options: jwt.SignOptions = {}) =>
  jwt.sign(payload, signingKeys.privateKey, {
    algorithm: 'RS256',
    keyid: 'kid-1',
    ...options,
  });

const serveKey = (publicKey: string) =>
  getSigningKey.mockResolvedValue({ getPublicKey: () => publicKey });

const rejection = async (token: string) => {
  const error = await verifyJwt(token).catch((thrown: unknown) => thrown);
  if (!(error instanceof Error)) {
    throw new Error('verifyJwt resolved');
  }
  return error;
};

beforeEach(() => {
  getSigningKey.mockReset();
  vi.mocked(logger.error).mockClear();
});

describe('verifyJwt', () => {
  it('maps the verified Cognito claims to a user, using the key of the token kid', async () => {
    serveKey(signingKeys.publicKey);
    const exp = Math.floor(Date.now() / 1000) + 3600;
    const token = sign({ username: 'user-1', exp, token_use: 'access', auth_time: 1700000000 });

    const user = await verifyJwt(token);

    expect(user).toEqual({
      userId: 'user-1',
      exp,
      tokenUse: 'access',
      authTime: 1700000000,
    });
    expect(getSigningKey).toHaveBeenCalledWith('kid-1');
  });

  it('returns no userId when the verified token has no username', async () => {
    serveKey(signingKeys.publicKey);

    const user = await verifyJwt(sign({ token_use: 'access' }));

    expect(user.userId).toBeUndefined();
    expect(user.tokenUse).toBe('access');
  });

  it('throws EXPIRED_JWT with HTTP 401 and the expiry date for an expired token', async () => {
    serveKey(signingKeys.publicKey);
    const exp = Math.floor(Date.now() / 1000) - 60;

    const error = await rejection(sign({ username: 'user-1', exp }));

    expect(error).toBeInstanceOf(GraphQLError);
    const { extensions } = error as GraphQLError;
    expect(error.message).toBe('jwt expired');
    expect(extensions.code).toBe('EXPIRED_JWT');
    expect(extensions.http).toEqual({ status: 401 });
    expect(extensions.expiredAt).toEqual(new Date(exp * 1000));
  });

  it('rejects a token that is not a JWT without asking for a signing key', async () => {
    const error = await rejection('not-a-jwt');

    expect(error).not.toBeInstanceOf(GraphQLError);
    expect(error.message).toBe('Invalid kid found');
    expect(logger.error).toHaveBeenCalledWith('Invalid kid found');
    expect(getSigningKey).not.toHaveBeenCalled();
  });

  it('rejects a token whose header has no kid', async () => {
    const token = jwt.sign({ username: 'user-1' }, signingKeys.privateKey, { algorithm: 'RS256' });

    const error = await rejection(token);

    expect(error.message).toBe('Invalid kid found');
    expect(getSigningKey).not.toHaveBeenCalled();
  });

  it('rejects and logs when the signing key cannot be fetched', async () => {
    getSigningKey.mockRejectedValue(new Error('jwks unavailable'));

    const error = await rejection(sign({ username: 'user-1' }));

    expect(error).toBeInstanceOf(jwt.JsonWebTokenError);
    expect(error).not.toBeInstanceOf(GraphQLError);
    expect(error.message).toContain('jwks unavailable');
    expect(logger.error).toHaveBeenCalledWith('Error getting sign in key jwks unavailable');
  });

  it('rejects a token signed with another key as it is', async () => {
    serveKey(otherKeys.publicKey);

    const error = await rejection(sign({ username: 'user-1' }));

    expect(error).toBeInstanceOf(jwt.JsonWebTokenError);
    expect(error).not.toBeInstanceOf(GraphQLError);
    expect(error.message).toBe('invalid signature');
  });
});
