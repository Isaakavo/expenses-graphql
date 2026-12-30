import {
  assertSimplefinUrl,
  claimUrlFromSetupToken,
  resolveRedirect,
} from '../../../../src/clients/simplefin/simplefin-url.js';

describe('assertSimplefinUrl', () => {
  it('accepts the Bridge hosts over https', () => {
    expect(assertSimplefinUrl('https://bridge.simplefin.org/simplefin/claim/demo').hostname).toBe(
      'bridge.simplefin.org'
    );
    expect(
      assertSimplefinUrl('https://user:pass@beta-bridge.simplefin.org/simplefin').hostname
    ).toBe('beta-bridge.simplefin.org');
  });

  it('rejects http, another host and a malformed URL', () => {
    expect(() => assertSimplefinUrl('http://bridge.simplefin.org/simplefin')).toThrow(
      'SimpleFIN URL must be https on a SimpleFIN host'
    );
    expect(() => assertSimplefinUrl('https://example.com/simplefin')).toThrow(
      'SimpleFIN URL must be https on a SimpleFIN host'
    );
    expect(() => assertSimplefinUrl('not a url')).toThrow('SimpleFIN URL is not valid');
  });
});

describe('claimUrlFromSetupToken', () => {
  it('decodes a setup token', () => {
    const token = Buffer.from('https://beta-bridge.simplefin.org/simplefin/claim/demo').toString(
      'base64'
    );
    expect(claimUrlFromSetupToken(` ${token} `)).toBe(
      'https://beta-bridge.simplefin.org/simplefin/claim/demo'
    );
  });

  it('rejects a token that decodes to another host', () => {
    const token = Buffer.from('https://evil.example/claim').toString('base64');
    expect(() => claimUrlFromSetupToken(token)).toThrow(
      'SimpleFIN URL must be https on a SimpleFIN host'
    );
  });
});

describe('resolveRedirect', () => {
  it('resolves a relative redirect on the same host', () => {
    expect(
      resolveRedirect('https://bridge.simplefin.org/simplefin/claim/demo', '/simplefin/accounts')
    ).toBe('https://bridge.simplefin.org/simplefin/accounts');
  });

  it('rejects a redirect to another host', () => {
    expect(() =>
      resolveRedirect('https://bridge.simplefin.org/simplefin', 'https://example.com/steal')
    ).toThrow('SimpleFIN URL must be https on a SimpleFIN host');
    expect(() =>
      resolveRedirect(
        'https://user:pass@bridge.simplefin.org/simplefin',
        'https://example.com/steal'
      )
    ).toThrow('SimpleFIN URL must be https on a SimpleFIN host');
  });

  it('keeps credentials on a relative redirect and copies them onto an absolute same-host redirect', () => {
    expect(
      resolveRedirect(
        'https://user:pass@bridge.simplefin.org/simplefin/accounts',
        '/simplefin/next'
      )
    ).toBe('https://user:pass@bridge.simplefin.org/simplefin/next');
    expect(
      resolveRedirect(
        'https://user:pass@bridge.simplefin.org/simplefin/accounts',
        'https://bridge.simplefin.org/simplefin/next'
      )
    ).toBe('https://user:pass@bridge.simplefin.org/simplefin/next');
  });

  it('does not copy credentials onto a redirect to the other Bridge host', () => {
    expect(
      resolveRedirect(
        'https://user:pass@bridge.simplefin.org/simplefin',
        'https://beta-bridge.simplefin.org/simplefin'
      )
    ).toBe('https://beta-bridge.simplefin.org/simplefin');
  });
});
