import { instance } from '../../../src/auth/axios-instance.js';

describe('Cognito axios instance', () => {
  it('targets InitiateAuth on the us-east-2 Cognito endpoint with a 2 s timeout', () => {
    expect(instance.defaults.baseURL).toBe('https://cognito-idp.us-east-2.amazonaws.com');
    expect(instance.defaults.timeout).toBe(2000);
    expect(instance.defaults.headers['X-Amz-Target']).toBe(
      'AWSCognitoIdentityProviderService.InitiateAuth'
    );
    expect(instance.defaults.headers['Content-Type']).toBe('application/x-amz-json-1.1');
  });
});
