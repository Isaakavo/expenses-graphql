import { openSecret, sealSecret } from '../../../src/utils/secret-box.js';

const key = Buffer.alloc(32, 7).toString('base64');

describe('secret-box', () => {
  const previous = process.env.BANK_SECRET_KEY;

  beforeEach(() => {
    process.env.BANK_SECRET_KEY = key;
  });

  afterEach(() => {
    if (previous == null) {
      delete process.env.BANK_SECRET_KEY;
    } else {
      process.env.BANK_SECRET_KEY = previous;
    }
  });

  it('seals and opens a secret', () => {
    const sealed = sealSecret('https://user:pass@bridge.simplefin.org/simplefin');
    expect(sealed.keyVersion).toBe(1);
    expect(sealed.ciphertext).not.toContain('bridge.simplefin.org');
    expect(openSecret(sealed)).toBe('https://user:pass@bridge.simplefin.org/simplefin');
  });

  it('rejects a missing key', () => {
    delete process.env.BANK_SECRET_KEY;
    expect(() => sealSecret('secret')).toThrow('BANK_SECRET_KEY is not set');
  });

  it('rejects a key that is not 32 bytes', () => {
    process.env.BANK_SECRET_KEY = Buffer.alloc(16, 1).toString('base64');
    expect(() => sealSecret('secret')).toThrow('BANK_SECRET_KEY must decode to 32 bytes');
  });

  it('rejects an unsupported key version', () => {
    const sealed = sealSecret('secret');
    expect(() => openSecret({ ...sealed, keyVersion: 2 })).toThrow(
      'Unsupported bank secret key version'
    );
  });
});
