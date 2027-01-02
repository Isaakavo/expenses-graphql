import { BankProvider } from '../../../../src/clients/bank/bank-provider.js';
import { Card } from '../../../../src/models/card.js';
import { useSqliteModels } from '../../repository/sqlite-test-db.js';
import { execute, userId } from '../graphql-test-server.js';

const { provider } = vi.hoisted(() => ({
  provider: {
    id: 'simplefin' as const,
    connect: vi.fn(),
    fetchAccounts: vi.fn(),
    planWindows: vi.fn(),
  },
}));

vi.mock('../../../../src/clients/bank/index.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../../src/clients/bank/index.js')>();
  return { ...actual, getBankProvider: () => provider as BankProvider };
});

vi.mock('../../../../src/logger.js', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() },
}));

const key = Buffer.alloc(32, 6).toString('base64');

describe('syncBankNow', () => {
  useSqliteModels();

  const previous = {
    key: process.env.BANK_SECRET_KEY,
    allow: process.env.BANK_SYNC_ALLOW_REAL,
  };

  beforeEach(() => {
    process.env.BANK_SECRET_KEY = key;
    process.env.BANK_SYNC_ALLOW_REAL = 'true';
    provider.connect.mockResolvedValue({
      credential: 'https://user:pass@bridge.simplefin.org/simplefin',
    });
    provider.fetchAccounts.mockResolvedValue({
      errors: [],
      accounts: [
        {
          id: 'chk-1',
          connectionId: 'conn-1',
          name: 'Adv Plus Checking',
          currency: 'USD',
          balanceCents: 5000n,
          balanceOn: '2026-12-01',
          transactions: [],
        },
      ],
    });
    provider.planWindows.mockImplementation((startOn: string, endOnExclusive: string) => [
      { startOn, endOnExclusive },
    ]);
  });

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
  });

  it('syncs the connected bank and returns moreRemaining', async () => {
    const connected = await execute<{
      connectSimplefin: { accounts: { id: string }[] };
    }>(
      'mutation { connectSimplefin(setupToken: "setup-token", importStartDate: "2026-12-01") { accounts { id } } }'
    );
    const debit = await Card.create({ userId, bank: 'BofA', isDebit: true, currency: 'USD' });
    await execute(
      `mutation Map($input: UpdateBankAccountInput!) {
        updateBankAccount(input: $input) { cardId }
      }`,
      { input: { accountId: connected.data!.connectSimplefin.accounts[0].id, cardId: debit.id, importEnabled: true } }
    );

    const result = await execute<{
      syncBankNow: { moreRemaining: boolean; connection: { status: string; syncedThrough: string } };
    }>('mutation { syncBankNow { moreRemaining connection { status syncedThrough } } }');

    expect(result.errors).toBeUndefined();
    expect(result.data?.syncBankNow.moreRemaining).toBe(false);
    expect(result.data?.syncBankNow.connection.status).toBe('ACTIVE');
    expect(result.data?.syncBankNow.connection.syncedThrough).toMatch(/^\d{4}-\d{2}-\d{2}$/);
  });
});

describe('syncBankIfStale', () => {
  useSqliteModels();

  const previous = {
    key: process.env.BANK_SECRET_KEY,
    allow: process.env.BANK_SYNC_ALLOW_REAL,
  };

  beforeEach(() => {
    process.env.BANK_SECRET_KEY = key;
    process.env.BANK_SYNC_ALLOW_REAL = 'true';
    provider.connect.mockResolvedValue({
      credential: 'https://user:pass@bridge.simplefin.org/simplefin',
    });
    provider.fetchAccounts.mockResolvedValue({
      errors: [],
      accounts: [
        {
          id: 'chk-1',
          connectionId: 'conn-1',
          name: 'Adv Plus Checking',
          currency: 'USD',
          balanceCents: 5000n,
          balanceOn: '2026-12-01',
          transactions: [],
        },
      ],
    });
    provider.planWindows.mockImplementation((startOn: string, endOnExclusive: string) => [
      { startOn, endOnExclusive },
    ]);
  });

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
  });

  it('syncs a stale connection and then returns it unchanged inside 24 hours', async () => {
    const connected = await execute<{
      connectSimplefin: { accounts: { id: string }[] };
    }>(
      'mutation { connectSimplefin(setupToken: "setup-token", importStartDate: "2026-12-01") { accounts { id } } }'
    );
    const debit = await Card.create({ userId, bank: 'BofA', isDebit: true, currency: 'USD' });
    await execute(
      `mutation Map($input: UpdateBankAccountInput!) {
        updateBankAccount(input: $input) { cardId }
      }`,
      { input: { accountId: connected.data!.connectSimplefin.accounts[0].id, cardId: debit.id, importEnabled: true } }
    );

    const first = await execute<{
      syncBankIfStale: { moreRemaining: boolean; connection: { status: string; lastSyncedAt: string } };
    }>('mutation { syncBankIfStale { moreRemaining connection { status lastSyncedAt } } }');
    expect(first.errors).toBeUndefined();
    expect(first.data?.syncBankIfStale.moreRemaining).toBe(false);
    expect(first.data?.syncBankIfStale.connection.status).toBe('ACTIVE');
    expect(first.data?.syncBankIfStale.connection.lastSyncedAt).toBeTruthy();

    provider.fetchAccounts.mockClear();
    const second = await execute<{
      syncBankIfStale: { moreRemaining: boolean; connection: { status: string } };
    }>('mutation { syncBankIfStale { moreRemaining connection { status } } }');
    expect(second.errors).toBeUndefined();
    expect(second.data?.syncBankIfStale.moreRemaining).toBe(false);
    expect(second.data?.syncBankIfStale.connection.status).toBe('ACTIVE');
    expect(provider.fetchAccounts).not.toHaveBeenCalled();
  });
});
