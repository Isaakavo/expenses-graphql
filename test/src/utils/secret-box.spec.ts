import { bankSecretConfigured, openSecret, sealSecret } from '../../../src/utils/secret-box.js';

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

  it('uses a different IV for each seal', () => {
    const first = sealSecret('same');
    const second = sealSecret('same');
    expect(first.iv).not.toBe(second.iv);
    expect(first.ciphertext).not.toBe(second.ciphertext);
  });

  it('rejects a missing key', () => {
    delete process.env.BANK_SECRET_KEY;
    expect(bankSecretConfigured()).toBe(false);
    expect(() => sealSecret('secret')).toThrow('BANK_SECRET_KEY is not set');
  });

  it('reports a configured 32-byte key', () => {
    expect(bankSecretConfigured()).toBe(true);
  });

  it('rejects a key that is not 32 bytes', () => {
    process.env.BANK_SECRET_KEY = Buffer.alloc(16, 1).toString('base64');
    expect(() => sealSecret('secret')).toThrow('BANK_SECRET_KEY must decode to 32 bytes');
    process.env.BANK_SECRET_KEY = Buffer.alloc(33, 1).toString('base64');
    expect(() => sealSecret('secret')).toThrow('BANK_SECRET_KEY must decode to 32 bytes');
  });

  it('rejects an unsupported key version', () => {
    const sealed = sealSecret('secret');
    expect(() => openSecret({ ...sealed, keyVersion: 2 })).toThrow(
      'Unsupported bank secret key version'
    );
  });

  it('rejects a tampered ciphertext, tag or IV', () => {
    const sealed = sealSecret('secret');
    const flip = (value: string): string => {
      const bytes = Buffer.from(value, 'base64');
      bytes[0] = bytes[0] ^ 1;
      return bytes.toString('base64');
    };
    expect(() => openSecret({ ...sealed, ciphertext: flip(sealed.ciphertext) })).toThrow();
    expect(() => openSecret({ ...sealed, authTag: flip(sealed.authTag) })).toThrow();
    expect(() => openSecret({ ...sealed, iv: flip(sealed.iv) })).toThrow();
  });

  it('rejects a truncated auth tag', () => {
    const sealed = sealSecret('secret');
    const truncated = Buffer.from(sealed.authTag, 'base64').subarray(0, 4).toString('base64');
    expect(() => openSecret({ ...sealed, authTag: truncated })).toThrow(
      'Bank secret auth tag is not valid'
    );
  });

  it('rejects a different 32-byte key', () => {
    const sealed = sealSecret('secret');
    process.env.BANK_SECRET_KEY = Buffer.alloc(32, 9).toString('base64');
    expect(() => openSecret(sealed)).toThrow();
  });
});
