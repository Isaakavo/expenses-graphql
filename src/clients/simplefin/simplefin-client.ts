import axios from 'axios';
import { logger } from '../../logger.js';
import {
  assertSimplefinUrl,
  claimUrlFromSetupToken,
  resolveRedirect,
} from './simplefin-url.js';
import { parseAccountSet, SimplefinAccountSet } from './simplefin-parse.js';
import { UnixWindow } from './simplefin-dates.js';

const MAX_REDIRECTS = 3;
const REQUEST_TIMEOUT_MS = 15000;

export class SimplefinHttpError extends Error {
  status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'SimplefinHttpError';
    this.status = status;
  }
}

export type SimplefinHttpResponse = {
  status: number;
  location: string | null;
  data: unknown;
};

export type SimplefinTransport = {
  post: (url: string) => Promise<SimplefinHttpResponse>;
  get: (url: string, params: Record<string, string>) => Promise<SimplefinHttpResponse>;
};

const headerLocation = (value: unknown): string | null =>
  typeof value === 'string' && value.length > 0 ? value : null;

const axiosTransport = (): SimplefinTransport => ({
  post: async (url) => {
    const response = await axios.post(url, null, {
      timeout: REQUEST_TIMEOUT_MS,
      maxRedirects: 0,
      validateStatus: () => true,
      headers: { 'Content-Length': '0' },
    });
    return {
      status: response.status,
      location: headerLocation(response.headers.location),
      data: response.data,
    };
  },
  get: async (url, params) => {
    const response = await axios.get(url, {
      params,
      timeout: REQUEST_TIMEOUT_MS,
      maxRedirects: 0,
      validateStatus: () => true,
    });
    return {
      status: response.status,
      location: headerLocation(response.headers.location),
      data: response.data,
    };
  },
});

const follow = async (
  startUrl: string,
  send: (url: string) => Promise<SimplefinHttpResponse>,
  redirectsLeft: number
): Promise<SimplefinHttpResponse> => {
  assertSimplefinUrl(startUrl);
  const response = await send(startUrl);
  if (response.status < 300 || response.status >= 400) {
    return response;
  }
  if (response.location == null || redirectsLeft === 0) {
    throw new SimplefinHttpError(response.status, 'SimpleFIN redirect could not be followed');
  }
  return follow(resolveRedirect(startUrl, response.location), send, redirectsLeft - 1);
};

const accountsUrl = (accessUrl: string): string => {
  const url = assertSimplefinUrl(accessUrl);
  const path = url.pathname.endsWith('/') ? `${url.pathname}accounts` : `${url.pathname}/accounts`;
  url.pathname = path;
  return url.toString();
};

export const claimAccessUrl = async (
  setupToken: string,
  transport: SimplefinTransport = axiosTransport()
): Promise<string> => {
  const claimUrl = claimUrlFromSetupToken(setupToken);
  const response = await follow(claimUrl, (url) => transport.post(url), MAX_REDIRECTS);
  if (response.status === 403) {
    throw new SimplefinHttpError(403, 'SimpleFIN setup token was rejected');
  }
  if (response.status !== 200 || typeof response.data !== 'string') {
    throw new SimplefinHttpError(response.status, 'SimpleFIN claim failed');
  }
  const accessUrl = response.data.trim();
  assertSimplefinUrl(accessUrl);
  logger.info('SimpleFIN setup token claimed');
  return accessUrl;
};

export const fetchAccounts = async (
  accessUrl: string,
  window: UnixWindow | null,
  transport: SimplefinTransport = axiosTransport()
): Promise<SimplefinAccountSet> => {
  const params: Record<string, string> = {
    version: '2',
    pending: '1',
  };
  if (window == null) {
    params['balances-only'] = '1';
  } else {
    params['start-date'] = String(window.startDate);
    params['end-date'] = String(window.endDate);
  }
  const response = await follow(
    accountsUrl(accessUrl),
    (url) => transport.get(url, params),
    MAX_REDIRECTS
  );
  if (response.status === 402 || response.status === 403) {
    throw new SimplefinHttpError(response.status, 'SimpleFIN accounts request was rejected');
  }
  if (response.status !== 200) {
    throw new SimplefinHttpError(response.status, 'SimpleFIN accounts request failed');
  }
  return parseAccountSet(response.data);
};
