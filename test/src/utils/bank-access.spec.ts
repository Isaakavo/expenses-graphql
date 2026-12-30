import { assertBankConnectAvailable, realBankCallsAllowed } from '../../../src/utils/bank-access.js';
import { bankSecretConfigured } from '../../../src/utils/secret-box.js';

const key = Buffer.alloc(32, 7).toString('base64');

describe('bank access', () => {
  const previous = {
    key: process.env.BANK_SECRET_KEY,
    allow: process.env.BANK_SYNC_ALLOW_REAL,
    nodeEnv: process.env.NODE_ENV,
  };

  afterEach(() => {
    if (previous.key == null) {
      delete process.env.BANK_SECRET_KEY;
    } else {
      process.env.BANK_SECRET_KEY = previous.key;
    }
    if (previous.allow == null) {
      delete process.env.BANK_SYNC_ALLOW_REAL;
    } else {
      process.env.BANK_SYNC_ALLOW_REAL = previous.allow;
    }
    process.env.NODE_ENV = previous.nodeEnv;
  });

  it('accepts a 32-byte key and rejects a missing or short key', () => {
    process.env.BANK_SECRET_KEY = key;
    expect(bankSecretConfigured()).toBe(true);
    delete process.env.BANK_SECRET_KEY;
    expect(bankSecretConfigured()).toBe(false);
    process.env.BANK_SECRET_KEY = Buffer.alloc(16, 1).toString('base64');
    expect(bankSecretConfigured()).toBe(false);
  });

  it('allows real calls in production or when BANK_SYNC_ALLOW_REAL is true', () => {
    process.env.NODE_ENV = 'production';
    delete process.env.BANK_SYNC_ALLOW_REAL;
    expect(realBankCallsAllowed()).toBe(true);
    process.env.NODE_ENV = 'dev';
    expect(realBankCallsAllowed()).toBe(false);
    process.env.BANK_SYNC_ALLOW_REAL = 'true';
    expect(realBankCallsAllowed()).toBe(true);
  });

  it('throws BANK_SYNC_UNAVAILABLE when the key or the real-call flag is missing', () => {
    process.env.NODE_ENV = 'dev';
    process.env.BANK_SECRET_KEY = key;
    delete process.env.BANK_SYNC_ALLOW_REAL;
    expect(() => assertBankConnectAvailable()).toThrow(
      expect.objectContaining({ extensions: expect.objectContaining({ code: 'BANK_SYNC_UNAVAILABLE' }) })
    );
    process.env.BANK_SYNC_ALLOW_REAL = 'true';
    delete process.env.BANK_SECRET_KEY;
    expect(() => assertBankConnectAvailable()).toThrow(
      expect.objectContaining({ extensions: expect.objectContaining({ code: 'BANK_SYNC_UNAVAILABLE' }) })
    );
    process.env.BANK_SECRET_KEY = key;
    expect(() => assertBankConnectAvailable()).not.toThrow();
  });
});
