import { BankProviderFailure } from '../../../../src/clients/bank/errors.js';
import { BankConnectRequest } from '../../../../src/clients/bank/types.js';
import { SimplefinTransport } from '../../../../src/clients/simplefin/simplefin-client.js';
import {
  createSimplefinProvider,
  normalizeAccountSet,
} from '../../../../src/clients/simplefin/simplefin-provider.js';
import { logger } from '../../../../src/logger.js';

const token = Buffer.from('https://bridge.simplefin.org/simplefin/claim/demo').toString('base64');
const access = { credential: 'https://user:pass@bridge.simplefin.org/simplefin' };

const transport = (
  handlers: Partial<SimplefinTransport>
): SimplefinTransport => ({
  post: handlers.post ?? (async () => ({ status: 500, location: null, data: null })),
  get: handlers.get ?? (async () => ({ status: 500, location: null, data: null })),
});

describe('normalizeAccountSet', () => {
  it('maps balances, civil dates and sanitized errors', () => {
    const posted = Date.parse('2026-12-30T20:00:00Z') / 1000;
    expect(
      normalizeAccountSet({
        errors: [
          {
            code: 'act.failed',
            message: 'Unavailable',
            connectionId: 'CON-1',
            accountId: 'acc-1',
          },
        ],
        accounts: [
          {
            id: 'acc-1',
            name: 'Checking',
            connectionId: 'CON-1',
            currency: 'USD',
            balance: '10.50',
            balanceDate: posted,
            transactions: [
              {
                id: 'tx-1',
                amountCents: -350n,
                description: 'Cafe',
                posted: 0,
                transactedAt: posted,
                pending: true,
                civilDate: '2026-12-30',
              },
            ],
          },
        ],
      })
    ).toEqual({
      errors: [
        {
          scope: 'account',
          code: 'act.failed',
          message: 'Unavailable',
          connectionId: 'CON-1',
          accountId: 'acc-1',
        },
      ],
      accounts: [
        {
          id: 'acc-1',
          connectionId: 'CON-1',
          name: 'Checking',
          currency: 'USD',
          balanceCents: 1050n,
          balanceOn: '2026-12-30',
          transactions: [
            {
              id: 'tx-1',
              amountCents: -350n,
              description: 'Cafe',
              civilDate: '2026-12-30',
              pending: true,
            },
          ],
        },
      ],
    });
  });
});

describe('createSimplefinProvider', () => {
  it('claims a setup token and returns an opaque credential', async () => {
    const post = vi.fn(async () => ({
      status: 200,
      location: null,
      data: 'https://user:pass@bridge.simplefin.org/simplefin',
    }));
    const provider = createSimplefinProvider(transport({ post }));
    await expect(
      provider.connect({ provider: 'simplefin', setupToken: token })
    ).resolves.toEqual(access);
  });

  it('rejects a connect request meant for another provider', async () => {
    const provider = createSimplefinProvider(transport({}));
    const request = { provider: 'plaid', setupToken: token } as unknown as BankConnectRequest;
    await expect(provider.connect(request)).rejects.toMatchObject({
      code: 'INVALID_CONNECT',
    });
  });

  it('maps claim, URL and account failures onto shared codes', async () => {
    const rejected = createSimplefinProvider(
      transport({
        post: async () => ({ status: 403, location: null, data: 'no' }),
      })
    );
    await expect(
      rejected.connect({ provider: 'simplefin', setupToken: token })
    ).rejects.toMatchObject({ code: 'SETUP_TOKEN_REJECTED' });

    const invalid = createSimplefinProvider(transport({}));
    await expect(
      invalid.connect({ provider: 'simplefin', setupToken: '%%%' })
    ).rejects.toMatchObject({ code: 'INVALID_CONNECT' });

    const claimFailed = createSimplefinProvider(
      transport({
        post: async () => ({ status: 500, location: null, data: null }),
      })
    );
    await expect(
      claimFailed.connect({ provider: 'simplefin', setupToken: token })
    ).rejects.toMatchObject({ code: 'REQUEST_FAILED' });

    const payment = createSimplefinProvider(
      transport({
        get: async () => ({ status: 402, location: null, data: null }),
      })
    );
    await expect(payment.fetchAccounts(access, { mode: 'balances' })).rejects.toMatchObject({
      code: 'PAYMENT_REQUIRED',
    });

    const revoked = createSimplefinProvider(
      transport({
        get: async () => ({ status: 403, location: null, data: null }),
      })
    );
    await expect(revoked.fetchAccounts(access, { mode: 'balances' })).rejects.toMatchObject({
      code: 'ACCESS_REVOKED',
    });

    const failed = createSimplefinProvider(
      transport({
        get: async () => ({ status: 500, location: null, data: null }),
      })
    );
    await expect(failed.fetchAccounts(access, { mode: 'balances' })).rejects.toMatchObject({
      code: 'REQUEST_FAILED',
    });
  });

  it('fetches balances and a civil-date window as normalized accounts', async () => {
    const posted = Date.parse('2026-12-30T20:00:00Z') / 1000;
    const get = vi.fn(async (_url: string, params: Record<string, string>) => ({
      status: 200,
      location: null,
      data: {
        errlist: [],
        accounts: [
          {
            id: 'acc-1',
            name: 'Checking',
            conn_id: 'CON-1',
            currency: 'USD',
            balance: '1.00',
            'balance-date': posted,
            transactions: params['balances-only'] === '1' ? [] : [
              {
                id: 'tx-1',
                posted,
                amount: '-2.00',
                description: 'Store',
              },
            ],
          },
        ],
      },
    }));
    const provider = createSimplefinProvider(transport({ get }));
    const balances = await provider.fetchAccounts(access, { mode: 'balances' });
    expect(balances.accounts[0].transactions).toEqual([]);
    expect(balances.accounts[0].balanceCents).toBe(100n);

    const listed = await provider.fetchAccounts(access, {
      mode: 'transactions',
      startOn: '2026-12-01',
      endOnExclusive: '2026-12-31',
    });
    expect(listed.accounts[0].transactions).toEqual([
      {
        id: 'tx-1',
        amountCents: -200n,
        description: 'Store',
        civilDate: '2026-12-30',
        pending: false,
      },
    ]);
    expect(get).toHaveBeenLastCalledWith(
      'https://user:pass@bridge.simplefin.org/simplefin/accounts',
      {
        version: '2',
        pending: '1',
        'start-date': String(Date.parse('2026-12-01T08:00:00Z') / 1000),
        'end-date': String(Date.parse('2026-12-31T08:00:00Z') / 1000),
      }
    );
  });

  it('maps a malformed account payload to a request failure', async () => {
    const provider = createSimplefinProvider(
      transport({
        get: async () => ({ status: 200, location: null, data: null }),
      })
    );
    await expect(provider.fetchAccounts(access, { mode: 'balances' })).rejects.toBeInstanceOf(
      BankProviderFailure
    );
  });

  it('plans 85-day civil windows', () => {
    const provider = createSimplefinProvider(transport({}));
    expect(provider.planWindows('2026-01-01', '2026-01-10')).toEqual([
      { startOn: '2026-01-01', endOnExclusive: '2026-01-10' },
    ]);
  });

  it('does not leak credentials when the transport rejects', async () => {
    const warn = vi.spyOn(logger, 'warn').mockImplementation(() => logger);
    const provider = createSimplefinProvider(
      transport({
        get: async () => {
          throw new Error('timeout for https://user:pass@bridge.simplefin.org/simplefin');
        },
      })
    );
    try {
      await provider.fetchAccounts(access, { mode: 'balances' });
      throw new Error('expected fetch to fail');
    } catch (error) {
      expect(error).toBeInstanceOf(BankProviderFailure);
      const failure = error as BankProviderFailure;
      expect(failure.code).toBe('REQUEST_FAILED');
      expect(failure.message).toBe('Bank request failed');
      expect(failure.stack ?? '').not.toContain('user:pass');
      expect('cause' in failure).toBe(false);
    }
    expect(warn.mock.calls.flat().join(' ')).not.toContain('user:pass');
    warn.mockRestore();
  });
});
