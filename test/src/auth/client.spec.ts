const { JwksClient } = vi.hoisted(() => ({ JwksClient: vi.fn() }));

vi.mock('jwks-rsa', () => ({ JwksClient }));

import { jwksClientInstance } from '../../../src/auth/client.js';

const constructorCalls = JwksClient.mock.calls.map((args) => args);
const createdClients = [...JwksClient.mock.instances];

describe('jwksClientInstance', () => {
  it('reads the signing keys of the Cognito user pool', () => {
    expect(constructorCalls).toEqual([
      [
        {
          jwksUri:
            'https://cognito-idp.us-east-2.amazonaws.com/us-east-2_R894BlMpq/.well-known/jwks.json',
        },
      ],
    ]);
    expect(createdClients).toHaveLength(1);
    expect(createdClients[0]).toBe(jwksClientInstance);
  });
});
