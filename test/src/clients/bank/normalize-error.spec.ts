import {
  bankErrorScope,
  toBankAccountError,
} from '../../../../src/clients/bank/normalize-error.js';

describe('bankErrorScope', () => {
  it('maps SimpleFIN prefixes onto shared scopes', () => {
    expect(bankErrorScope('gen.api')).toBe('general');
    expect(bankErrorScope('con.auth')).toBe('connection');
    expect(bankErrorScope('act.failed')).toBe('account');
    expect(bankErrorScope('other')).toBe('general');
  });
});

describe('toBankAccountError', () => {
  it('keeps the sanitized message and ids', () => {
    expect(
      toBankAccountError({
        code: 'con.auth',
        message: 'Login required',
        connectionId: 'CON-1',
        accountId: 'acc-1',
      })
    ).toEqual({
      scope: 'connection',
      code: 'con.auth',
      message: 'Login required',
      connectionId: 'CON-1',
      accountId: 'acc-1',
    });
  });
});
