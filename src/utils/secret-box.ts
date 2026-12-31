import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const KEY_VERSION = 1;
const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;

export type SealedSecret = {
  ciphertext: string;
  iv: string;
  authTag: string;
  keyVersion: number;
};

const readKey = (): Buffer => {
  const encoded = process.env.BANK_SECRET_KEY;
  if (!encoded) {
    throw new Error('BANK_SECRET_KEY is not set');
  }
  const key = Buffer.from(encoded, 'base64');
  if (key.length !== 32) {
    throw new Error('BANK_SECRET_KEY must decode to 32 bytes');
  }
  return key;
};

export const bankSecretConfigured = (): boolean => {
  try {
    readKey();
    return true;
  } catch {
    return false;
  }
};

export const sealSecret = (plain: string): SealedSecret => {
  const iv = randomBytes(IV_BYTES);
  const cipher = createCipheriv('aes-256-gcm', readKey(), iv, { authTagLength: AUTH_TAG_BYTES });
  const ciphertext = Buffer.concat([cipher.update(plain, 'utf8'), cipher.final()]);
  return {
    ciphertext: ciphertext.toString('base64'),
    iv: iv.toString('base64'),
    authTag: cipher.getAuthTag().toString('base64'),
    keyVersion: KEY_VERSION,
  };
};

export const openSecret = (sealed: SealedSecret): string => {
  if (sealed.keyVersion !== KEY_VERSION) {
    throw new Error('Unsupported bank secret key version');
  }
  const authTag = Buffer.from(sealed.authTag, 'base64');
  if (authTag.length !== AUTH_TAG_BYTES) {
    throw new Error('Bank secret auth tag is not valid');
  }
  const decipher = createDecipheriv(
    'aes-256-gcm',
    readKey(),
    Buffer.from(sealed.iv, 'base64'),
    { authTagLength: AUTH_TAG_BYTES }
  );
  decipher.setAuthTag(authTag);
  return Buffer.concat([
    decipher.update(Buffer.from(sealed.ciphertext, 'base64')),
    decipher.final(),
  ]).toString('utf8');
};
