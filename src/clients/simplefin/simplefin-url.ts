const ALLOWED_HOSTS = new Set(['bridge.simplefin.org', 'beta-bridge.simplefin.org']);

export class SimplefinUrlError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SimplefinUrlError';
  }
}

export const assertSimplefinUrl = (raw: string): URL => {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new SimplefinUrlError('SimpleFIN URL is not valid');
  }
  if (url.protocol !== 'https:' || !ALLOWED_HOSTS.has(url.hostname)) {
    throw new SimplefinUrlError('SimpleFIN URL must be https on a SimpleFIN host');
  }
  return url;
};

export const claimUrlFromSetupToken = (setupToken: string): string => {
  const decoded = Buffer.from(setupToken.trim(), 'base64').toString('utf8').trim();
  assertSimplefinUrl(decoded);
  return decoded;
};

export const resolveRedirect = (current: string, location: string): string => {
  const from = assertSimplefinUrl(current);
  const next = new URL(location, current);
  if (next.username === '' && next.password === '' && next.hostname === from.hostname) {
    next.username = from.username;
    next.password = from.password;
  }
  const resolved = next.toString();
  assertSimplefinUrl(resolved);
  return resolved;
};
