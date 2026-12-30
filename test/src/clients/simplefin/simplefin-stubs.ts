import { SimplefinTransport } from '../../../../src/clients/simplefin/simplefin-client.js';

export const setupToken = Buffer.from(
  'https://bridge.simplefin.org/simplefin/claim/demo'
).toString('base64');

export const accessUrl = 'https://user:pass@bridge.simplefin.org/simplefin';

export const simplefinTransport = (
  handlers: Partial<SimplefinTransport>
): SimplefinTransport => ({
  post: handlers.post ?? (async () => ({ status: 500, location: null, data: null })),
  get: handlers.get ?? (async () => ({ status: 500, location: null, data: null })),
});
