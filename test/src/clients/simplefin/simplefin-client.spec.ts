const { post: axiosPost, get: axiosGet } = vi.hoisted(() => ({
  post: vi.fn(),
  get: vi.fn(),
}));

vi.mock('axios', () => ({
  default: {
    post: axiosPost,
    get: axiosGet,
  },
}));

import {
  claimAccessUrl,
  fetchAccounts,
  SimplefinTransport,
} from '../../../../src/clients/simplefin/simplefin-client.js';

const token = Buffer.from('https://bridge.simplefin.org/simplefin/claim/demo').toString('base64');

const transport = (
  handlers: Partial<SimplefinTransport>
): SimplefinTransport => ({
  post: handlers.post ?? (async () => ({ status: 500, location: null, data: null })),
  get: handlers.get ?? (async () => ({ status: 500, location: null, data: null })),
});

describe('claimAccessUrl', () => {
  it('posts the claim URL and returns the access URL', async () => {
    const post = vi.fn(async () => ({
      status: 200,
      location: null,
      data: 'https://user:pass@bridge.simplefin.org/simplefin\n',
    }));
    await expect(claimAccessUrl(token, transport({ post }))).resolves.toBe(
      'https://user:pass@bridge.simplefin.org/simplefin'
    );
    expect(post).toHaveBeenCalledWith('https://bridge.simplefin.org/simplefin/claim/demo');
  });

  it('follows a redirect and rejects a claim 403', async () => {
    const post = vi
      .fn()
      .mockResolvedValueOnce({
        status: 302,
        location: 'https://bridge.simplefin.org/simplefin/claim/next',
        data: null,
      })
      .mockResolvedValueOnce({ status: 403, location: null, data: 'no' });
    await expect(claimAccessUrl(token, transport({ post }))).rejects.toMatchObject({
      status: 403,
    });
    expect(post).toHaveBeenCalledTimes(2);
  });

  it('fails when the claim body is not an access URL', async () => {
    const post = vi.fn(async () => ({ status: 200, location: null, data: { nope: true } }));
    await expect(claimAccessUrl(token, transport({ post }))).rejects.toMatchObject({
      status: 200,
    });
  });

  it('fails when the claim request does not succeed', async () => {
    const post = vi.fn(async () => ({ status: 500, location: null, data: null }));
    await expect(claimAccessUrl(token, transport({ post }))).rejects.toMatchObject({
      status: 500,
    });
  });

  it('rejects a claim that returns a non-SimpleFIN access URL', async () => {
    const http = vi.fn(async () => ({
      status: 200,
      location: null,
      data: 'http://bridge.simplefin.org/simplefin',
    }));
    await expect(claimAccessUrl(token, transport({ post: http }))).rejects.toThrow(
      'SimpleFIN URL must be https on a SimpleFIN host'
    );
    const other = vi.fn(async () => ({
      status: 200,
      location: null,
      data: 'https://evil.example/simplefin',
    }));
    await expect(claimAccessUrl(token, transport({ post: other }))).rejects.toThrow(
      'SimpleFIN URL must be https on a SimpleFIN host'
    );
  });

  it('does not send a second request when a redirect leaves the allowlist', async () => {
    const post = vi.fn(async () => ({
      status: 302,
      location: 'https://example.com/steal',
      data: null,
    }));
    await expect(claimAccessUrl(token, transport({ post }))).rejects.toThrow(
      'SimpleFIN URL must be https on a SimpleFIN host'
    );
    expect(post).toHaveBeenCalledTimes(1);
  });
});

describe('fetchAccounts', () => {
  const accessUrl = 'https://user:pass@bridge.simplefin.org/simplefin';

  it('requests pending transactions for the window', async () => {
    const get = vi.fn(async () => ({
      status: 200,
      location: null,
      data: { errlist: [], accounts: [] },
    }));
    await expect(
      fetchAccounts(accessUrl, { startDate: 10, endDate: 20 }, transport({ get }))
    ).resolves.toEqual({ errors: [], accounts: [] });
    expect(get).toHaveBeenCalledWith('https://user:pass@bridge.simplefin.org/simplefin/accounts', {
      version: '2',
      pending: '1',
      'start-date': '10',
      'end-date': '20',
    });
  });

  it('requests balances only when no window is given', async () => {
    const get = vi.fn(async () => ({
      status: 200,
      location: null,
      data: { errlist: [], accounts: [] },
    }));
    await fetchAccounts(`${accessUrl}/`, null, transport({ get }));
    expect(get).toHaveBeenCalledWith('https://user:pass@bridge.simplefin.org/simplefin/accounts', {
      version: '2',
      pending: '1',
      'balances-only': '1',
    });
  });

  it('maps 402 and other failures', async () => {
    const payment = vi.fn(async () => ({ status: 402, location: null, data: null }));
    await expect(fetchAccounts(accessUrl, null, transport({ get: payment }))).rejects.toMatchObject({
      status: 402,
    });
    const revoked = vi.fn(async () => ({ status: 403, location: null, data: null }));
    await expect(fetchAccounts(accessUrl, null, transport({ get: revoked }))).rejects.toMatchObject({
      status: 403,
    });
    const failed = vi.fn(async () => ({ status: 500, location: null, data: null }));
    await expect(fetchAccounts(accessUrl, null, transport({ get: failed }))).rejects.toMatchObject({
      status: 500,
    });
  });

  it('stops when a redirect has no location or too many hops', async () => {
    const missing = vi.fn(async () => ({ status: 302, location: null, data: null }));
    await expect(fetchAccounts(accessUrl, null, transport({ get: missing }))).rejects.toThrow(
      'SimpleFIN redirect could not be followed'
    );

    const looping = vi.fn(async () => ({
      status: 302,
      location: 'https://bridge.simplefin.org/simplefin/accounts',
      data: null,
    }));
    await expect(fetchAccounts(accessUrl, null, transport({ get: looping }))).rejects.toThrow(
      'SimpleFIN redirect could not be followed'
    );
    expect(looping).toHaveBeenCalledTimes(4);
  });

  it('does not call get when the stored access URL is not allowed', async () => {
    const get = vi.fn(async () => ({
      status: 200,
      location: null,
      data: { errlist: [], accounts: [] },
    }));
    await expect(
      fetchAccounts('https://evil.example/simplefin', null, transport({ get }))
    ).rejects.toThrow('SimpleFIN URL must be https on a SimpleFIN host');
    expect(get).not.toHaveBeenCalled();
  });

  it('uses axios when no transport is passed', async () => {
    axiosGet.mockImplementation(async (_url, config: {
      validateStatus: (status: number) => boolean;
      maxRedirects: number;
      timeout: number;
    }) => {
      expect(config.validateStatus(200)).toBe(true);
      expect(config.maxRedirects).toBe(0);
      expect(config.timeout).toBe(15000);
      return {
        status: 200,
        headers: { location: '' },
        data: { errlist: [], accounts: [] },
      };
    });
    await expect(fetchAccounts(accessUrl, null)).resolves.toEqual({
      errors: [],
      accounts: [],
    });
    expect(axiosGet).toHaveBeenCalled();
  });
});

describe('claimAccessUrl with axios', () => {
  it('reads a redirect location from axios', async () => {
    axiosPost
      .mockImplementationOnce(async (_url, _body, config: {
        validateStatus: (status: number) => boolean;
        maxRedirects: number;
        timeout: number;
      }) => {
        expect(config.validateStatus(302)).toBe(true);
        expect(config.maxRedirects).toBe(0);
        expect(config.timeout).toBe(15000);
        return {
          status: 302,
          headers: { location: 'https://bridge.simplefin.org/simplefin/claim/next' },
          data: null,
        };
      })
      .mockImplementationOnce(async (_url, _body, config: {
        validateStatus: (status: number) => boolean;
        maxRedirects: number;
        timeout: number;
      }) => {
        expect(config.validateStatus(200)).toBe(true);
        expect(config.maxRedirects).toBe(0);
        expect(config.timeout).toBe(15000);
        return {
          status: 200,
          headers: {},
          data: 'https://user:pass@bridge.simplefin.org/simplefin',
        };
      });
    await expect(claimAccessUrl(token)).resolves.toBe(
      'https://user:pass@bridge.simplefin.org/simplefin'
    );
  });
});
