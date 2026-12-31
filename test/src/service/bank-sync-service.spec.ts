import { GraphQLError } from 'graphql';
import { BankProvider } from '../../../src/clients/bank/bank-provider.js';
import { BankProviderFailure } from '../../../src/clients/bank/errors.js';
import { BankAccountSet } from '../../../src/clients/bank/types.js';
import { logger } from '../../../src/logger.js';
import { BankAccount } from '../../../src/models/bank-account.js';
import { BankConnection } from '../../../src/models/bank-connection.js';
import { BankSyncRequest } from '../../../src/models/bank-sync-request.js';
import { BankTransaction } from '../../../src/models/bank-transaction.js';
import { Card } from '../../../src/models/card.js';
import { Category } from '../../../src/models/category.js';
import { Expense } from '../../../src/models/expense.js';
import { Period } from '../../../src/models/periods.js';
import { SubCategory } from '../../../src/models/sub-category.js';
import { BankConnectionRepository } from '../../../src/repository/bank-connection-repository.js';
import { BankSyncRequestRepository } from '../../../src/repository/bank-sync-request-repository.js';
import { BankTransactionRepository } from '../../../src/repository/bank-transaction-repository.js';
import { BankConnectionService } from '../../../src/service/bank-connection-service.js';
import { BankSyncService } from '../../../src/service/bank-sync-service.js';
import { ExpensesService } from '../../../src/service/expenses-service.js';
import { sealSecret } from '../../../src/utils/secret-box.js';
import { useSqliteModels } from '../repository/sqlite-test-db.js';

const { provider } = vi.hoisted(() => ({
  provider: {
    id: 'simplefin' as const,
    connect: vi.fn(),
    fetchAccounts: vi.fn(),
    planWindows: vi.fn(),
  },
}));

vi.mock('../../../src/clients/bank/index.js', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../../../src/clients/bank/index.js')>();
  return { ...actual, getBankProvider: () => provider as BankProvider };
});

vi.mock('../../../src/logger.js', () => ({
  logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() },
}));

const key = Buffer.alloc(32, 5).toString('base64');
const credential = 'https://user:pass@bridge.simplefin.org/simplefin';
const now = new Date('2026-12-30T20:00:00Z');
const connections = new BankConnectionService('user-a');
const sync = new BankSyncService('user-a');
const requests = new BankSyncRequestRepository('user-a');

const codeOf = async (work: Promise<unknown>): Promise<string | undefined> => {
  try {
    await work;
    return undefined;
  } catch (error) {
    return error instanceof GraphQLError ? String(error.extensions.code) : 'thrown';
  }
};

const movement = (
  id: string,
  amountCents: bigint,
  description: string,
  pending: boolean,
  civilDate: string | null = '2026-12-20'
) => ({ id, amountCents, description, civilDate, pending });

const accountSet = (overrides: Partial<BankAccountSet> = {}): BankAccountSet => ({
  errors: [],
  accounts: [
    {
      id: 'chk-1',
      connectionId: 'conn-1',
      name: 'Adv Plus Checking',
      currency: 'USD',
      balanceCents: 8800n,
      balanceOn: '2026-12-30',
      transactions: [movement('txn-1', -1250n, 'Coffee Shop', false)],
    },
  ],
  ...overrides,
});

describe('BankSyncService', () => {
  useSqliteModels();

  const previous = {
    key: process.env.BANK_SECRET_KEY,
    allow: process.env.BANK_SYNC_ALLOW_REAL,
    nodeEnv: process.env.NODE_ENV,
  };

  beforeEach(() => {
    process.env.BANK_SECRET_KEY = key;
    process.env.BANK_SYNC_ALLOW_REAL = 'true';
    process.env.NODE_ENV = 'test';
    provider.connect.mockReset();
    provider.fetchAccounts.mockReset();
    provider.planWindows.mockReset();
    provider.connect.mockResolvedValue({ credential });
    provider.fetchAccounts.mockResolvedValue(accountSet());
    provider.planWindows.mockImplementation((startOn: string, endOnExclusive: string) =>
      endOnExclusive <= startOn ? [] : [{ startOn, endOnExclusive }]
    );
    vi.mocked(logger.error).mockClear();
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
    process.env.NODE_ENV = previous.nodeEnv;
    vi.useRealTimers();
  });

  const connectAndMap = async () => {
    const connected = await connections.connectSimplefin('setup-token', '2026-12-01');
    const debit = await Card.create({
      userId: 'user-a',
      bank: 'BofA',
      isDebit: true,
      currency: 'USD',
    });
    await connections.updateAccount({
      accountId: connected.accounts[0].id,
      cardId: debit.id,
      importEnabled: true,
    });
    return { connected, debit };
  };

  it('fetches one window, stores mapped transactions and finishes the lease', async () => {
    const { connected, debit } = await connectAndMap();
    provider.fetchAccounts.mockClear();
    const result = await sync.syncNow(now);

    expect(provider.fetchAccounts).toHaveBeenCalledWith(
      { credential },
      { mode: 'transactions', startOn: '2026-12-01', endOnExclusive: '2026-12-31' }
    );
    expect(result.moreRemaining).toBe(false);
    expect(result.connection.syncedThrough).toBe('2026-12-31');
    expect(result.connection.lastSyncedAt).not.toBeNull();
    expect(String(result.accounts[0].balanceCents)).toBe('8800');
    const rows = await BankTransaction.findAll();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      providerTransactionId: 'txn-1',
      amountCents: -1250,
      status: 'TO_REVIEW',
      pending: false,
      cardId: debit.id,
    });
    await expect(BankConnection.findByPk(connected.connection.id)).resolves.toMatchObject({
      syncLeaseUntil: null,
    });
    expect(
      (await requests.listSince(new Date('2026-12-30T08:00:00Z'))).map((row) => row.kind).sort()
    ).toEqual(['BACKFILL', 'MANUAL']);
    expect(JSON.stringify(vi.mocked(logger.error).mock.calls)).not.toContain(credential);
  });

  it('copies the mapped card onto a row that was stored without one', async () => {
    const { connected, debit } = await connectAndMap();
    await BankTransaction.create({
      userId: 'user-a',
      accountId: connected.accounts[0].id,
      providerTransactionId: 'txn-1',
      amountCents: '-1250',
      currency: 'USD',
      description: 'Coffee Shop',
      normalizedDescription: 'coffee shop',
      postedOn: '2026-12-20',
      pending: false,
      status: 'TO_REVIEW',
    });

    await sync.syncNow(now);
    await expect(
      BankTransaction.findOne({ where: { providerTransactionId: 'txn-1' } })
    ).resolves.toMatchObject({ cardId: debit.id });
  });

  it('starts the next sync at an earlier import date after B3 clears the watermark', async () => {
    await connectAndMap();
    await sync.syncNow(now);
    await connections.updateImportStart('2026-11-01');
    await expect(BankConnection.findOne()).resolves.toMatchObject({
      importStartDate: '2026-11-01',
      syncedThrough: null,
    });
    provider.fetchAccounts.mockClear();

    await sync.syncNow(new Date('2026-12-30T20:31:00Z'));
    expect(provider.fetchAccounts).toHaveBeenCalledWith(
      { credential },
      { mode: 'transactions', startOn: '2026-11-01', endOnExclusive: '2026-12-31' }
    );
  });

  it('returns moreRemaining after two windows and lets a continuation finish', async () => {
    await connectAndMap();
    provider.planWindows.mockImplementation((startOn: string, endOnExclusive: string) => {
      const windows = [
        { startOn: '2026-12-01', endOnExclusive: '2026-12-10' },
        { startOn: '2026-12-10', endOnExclusive: '2026-12-20' },
        { startOn: '2026-12-20', endOnExclusive: '2026-12-31' },
      ];
      return windows.filter((window) => window.endOnExclusive > startOn && window.startOn < endOnExclusive);
    });
    provider.fetchAccounts.mockClear();

    const first = await sync.syncNow(now);
    expect(first.moreRemaining).toBe(true);
    expect(first.connection.syncedThrough).toBe('2026-12-20');
    expect(first.connection.lastSyncedAt).toBeNull();
    expect(provider.fetchAccounts).toHaveBeenCalledTimes(2);

    const second = await sync.syncNow(new Date('2026-12-30T20:01:00Z'));
    expect(second.moreRemaining).toBe(false);
    expect(second.connection.syncedThrough).toBe('2026-12-31');
    expect(second.connection.lastSyncedAt).toEqual(new Date('2026-12-30T20:01:00Z'));
    expect((await BankSyncRequest.findAll()).filter((row) => row.kind === 'MANUAL')).toHaveLength(1);
  });

  it('keeps the previous sync time on a partial run and rate-limits a retry after a failed first sync', async () => {
    const { connected } = await connectAndMap();
    await sync.syncNow(now);
    const syncedAt = (await BankConnection.findByPk(connected.connection.id))?.lastSyncedAt;
    provider.planWindows.mockReturnValue([
      { startOn: '2026-12-01', endOnExclusive: '2026-12-16' },
      { startOn: '2026-12-16', endOnExclusive: '2026-12-24' },
      { startOn: '2026-12-24', endOnExclusive: '2026-12-31' },
    ]);
    await new BankConnectionRepository('user-a').update(connected.connection.id, {
      syncedThrough: null,
    });
    const partial = await sync.syncNow(new Date('2026-12-30T20:31:00Z'));
    expect(partial.moreRemaining).toBe(true);
    expect(partial.connection.lastSyncedAt).toEqual(syncedAt);
    expect(partial.connection.syncContinuationUntil).toEqual(new Date('2026-12-30T20:36:00Z'));

    await new BankConnectionRepository('user-a').update(connected.connection.id, {
      lastSyncedAt: null,
      syncedThrough: null,
      syncContinuationUntil: null,
      status: 'ACTIVE',
    });
    await BankSyncRequest.destroy({ where: {} });
    provider.fetchAccounts.mockRejectedValue(
      new BankProviderFailure('REQUEST_FAILED', 'Bank request failed')
    );
    await expect(codeOf(sync.syncNow(now))).resolves.toBe('BANK_NEEDS_ATTENTION');
    await new BankConnectionRepository('user-a').update(connected.connection.id, {
      status: 'ACTIVE',
    });
    provider.fetchAccounts.mockResolvedValue(accountSet());
    await expect(codeOf(sync.syncNow(new Date('2026-12-30T20:10:00Z')))).resolves.toBe(
      'BANK_SYNC_RATE_LIMITED'
    );
  });

  it('stops after 20 seconds of work and leaves remaining windows', async () => {
    await connectAndMap();
    provider.planWindows.mockReturnValue([
      { startOn: '2026-12-01', endOnExclusive: '2026-12-16' },
      { startOn: '2026-12-16', endOnExclusive: '2026-12-31' },
    ]);
    let current = now.getTime();
    vi.spyOn(Date, 'now').mockImplementation(() => current);
    provider.fetchAccounts.mockClear();
    provider.fetchAccounts.mockImplementation(async () => {
      current += 21_000;
      return accountSet();
    });

    const result = await sync.syncNow(now);
    expect(result.moreRemaining).toBe(true);
    expect(result.connection.syncedThrough).toBe('2026-12-16');
    expect(provider.fetchAccounts).toHaveBeenCalledTimes(1);
    vi.mocked(Date.now).mockRestore();
  });

  it('rejects a held lease, a missing connection and a revoked connection', async () => {
    await expect(codeOf(sync.syncNow(now))).resolves.toBe('BANK_NOT_CONNECTED');
    const { connected } = await connectAndMap();
    await new BankConnectionRepository('user-a').update(connected.connection.id, {
      syncLeaseUntil: new Date('2026-12-30T20:00:20Z'),
    });
    await expect(codeOf(sync.syncNow(now))).resolves.toBe('BANK_SYNC_IN_PROGRESS');

    await new BankConnectionRepository('user-a').update(connected.connection.id, {
      status: 'REVOKED',
      syncLeaseUntil: null,
    });
    await expect(codeOf(sync.syncNow(now))).resolves.toBe('BANK_CONNECTION_REVOKED');
  });

  it('returns unavailable without spending quota when real calls or the key are missing', async () => {
    await connectAndMap();
    const before = await BankSyncRequest.count();
    delete process.env.BANK_SYNC_ALLOW_REAL;
    await expect(codeOf(sync.syncNow(now))).resolves.toBe('BANK_SYNC_UNAVAILABLE');
    process.env.BANK_SYNC_ALLOW_REAL = 'true';
    delete process.env.BANK_SECRET_KEY;
    await expect(codeOf(sync.syncNow(now))).resolves.toBe('BANK_SYNC_UNAVAILABLE');
    await expect(BankSyncRequest.count()).resolves.toBe(before);
    expect(provider.fetchAccounts).toHaveBeenCalledTimes(1);
  });

  it('rate-limits a second manual sync inside 30 minutes and a daily fetch cap', async () => {
    await connectAndMap();
    await sync.syncNow(now);
    await expect(codeOf(sync.syncNow(new Date('2026-12-30T20:10:00Z')))).resolves.toBe(
      'BANK_SYNC_RATE_LIMITED'
    );

    const connection = (await BankConnection.findOne())!;
    await Promise.all(
      [...Array(15).keys()].map((index) =>
        requests.create({
          connectionId: connection.id,
          kind: 'MANUAL',
          requestedAt: new Date(`2026-12-30T${String(8 + (index % 10)).padStart(2, '0')}:00:00Z`),
        })
      )
    );
    await new BankConnectionRepository('user-a').update(connection.id, {
      lastSyncedAt: new Date('2026-12-29T20:00:00Z'),
    });
    await expect(codeOf(sync.syncNow(now))).resolves.toBe('BANK_SYNC_RATE_LIMITED');
  });

  it('rate-limits when the civil day already has 20 account fetches', async () => {
    const { connected } = await connectAndMap();
    await Promise.all(
      [...Array(19).keys()].map(() =>
        requests.create({
          connectionId: connected.connection.id,
          kind: 'BACKFILL',
          requestedAt: now,
        })
      )
    );
    await expect(codeOf(sync.syncNow(now))).resolves.toBe('BANK_SYNC_RATE_LIMITED');
  });

  it('updates a pending row when the posted transaction arrives', async () => {
    const { connected } = await connectAndMap();
    await BankTransaction.create({
      userId: 'user-a',
      accountId: connected.accounts[0].id,
      providerTransactionId: 'pending-1',
      amountCents: '-1250',
      currency: 'USD',
      description: 'Coffee Shop',
      normalizedDescription: 'coffee shop',
      postedOn: '2026-12-28',
      pending: true,
      status: 'TO_REVIEW',
    });
    provider.fetchAccounts.mockResolvedValue(
      accountSet({
        accounts: [
          {
            id: 'chk-1',
            connectionId: 'conn-1',
            name: 'Adv Plus Checking',
            currency: 'USD',
            balanceCents: 8800n,
            balanceOn: '2026-12-30',
            transactions: [movement('posted-1', -1250n, 'Coffee Shop', false, '2026-12-28')],
          },
        ],
      })
    );

    await sync.syncNow(now);
    const rows = await BankTransaction.findAll();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({
      providerTransactionId: 'posted-1',
      pending: false,
      status: 'TO_REVIEW',
    });
  });

  it('replaces a pending row that keeps the same provider id', async () => {
    const { connected } = await connectAndMap();
    await BankTransaction.create({
      userId: 'user-a',
      accountId: connected.accounts[0].id,
      providerTransactionId: 'txn-1',
      amountCents: '-1250',
      currency: 'USD',
      description: 'Coffee Shop',
      normalizedDescription: 'coffee shop',
      postedOn: '2026-12-20',
      pending: true,
      status: 'LINKED',
    });
    await sync.syncNow(now);
    await expect(BankTransaction.findOne()).resolves.toMatchObject({
      providerTransactionId: 'txn-1',
      pending: false,
      status: 'LINKED',
    });
  });

  it('marks a missing pending review row as REMOVED', async () => {
    const { connected } = await connectAndMap();
    await BankTransaction.create({
      userId: 'user-a',
      accountId: connected.accounts[0].id,
      providerTransactionId: 'gone-1',
      amountCents: '-500',
      currency: 'USD',
      description: 'Gone',
      normalizedDescription: 'gone',
      postedOn: '2026-12-20',
      pending: true,
      status: 'TO_REVIEW',
    });

    await sync.syncNow(now);
    await expect(
      BankTransaction.findOne({ where: { providerTransactionId: 'gone-1' } })
    ).resolves.toMatchObject({ status: 'REMOVED' });
  });

  it('stores transactions only for mapped import-enabled accounts', async () => {
    const connected = await connections.connectSimplefin('setup-token', '2026-12-01');
    provider.fetchAccounts.mockResolvedValue(
      accountSet({
        accounts: [
          {
            id: 'chk-1',
            connectionId: 'conn-1',
            name: 'Adv Plus Checking',
            currency: 'USD',
            balanceCents: 100n,
            balanceOn: '2026-12-30',
            transactions: [movement('txn-1', -100n, 'Coffee', false)],
          },
        ],
      })
    );
    await sync.syncNow(now);
    await expect(BankTransaction.count()).resolves.toBe(0);
    const stored = await BankAccount.findByPk(connected.accounts[0].id);
    expect(String(stored?.balanceCents)).toBe('100');
  });

  it('stores historyDeliveredFrom when the provider starts after the import date', async () => {
    await connectAndMap();
    provider.fetchAccounts.mockResolvedValue(accountSet({ historyFrom: '2026-12-10' }));
    const result = await sync.syncNow(now);
    expect(result.connection.historyDeliveredFrom).toBe('2026-12-10');
  });

  it('maps fetch failures onto connection status', async () => {
    await connectAndMap();
    provider.fetchAccounts.mockRejectedValue(
      new BankProviderFailure('PAYMENT_REQUIRED', 'Bank payment is required')
    );
    await expect(codeOf(sync.syncNow(now))).resolves.toBe('BANK_PAYMENT_REQUIRED');
    await expect(BankConnection.findOne()).resolves.toMatchObject({ status: 'PAYMENT_REQUIRED' });

    await new BankConnectionRepository('user-a').update((await BankConnection.findOne())!.id, {
      status: 'ACTIVE',
      lastSyncedAt: null,
    });
    provider.fetchAccounts.mockRejectedValue(
      new BankProviderFailure('ACCESS_REVOKED', 'Bank access was revoked')
    );
    await expect(codeOf(sync.syncNow(new Date('2026-12-30T21:00:00Z')))).resolves.toBe(
      'BANK_CONNECTION_REVOKED'
    );
  });

  it('sets REVOKED on gen.auth and NEEDS_ATTENTION on con.auth, and skips act.* accounts', async () => {
    const { connected } = await connectAndMap();
    provider.fetchAccounts.mockResolvedValue(
      accountSet({
        errors: [
          {
            scope: 'general',
            code: 'gen.auth',
            message: 'Access revoked',
            connectionId: null,
            accountId: null,
          },
        ],
      })
    );
    await expect(codeOf(sync.syncNow(now))).resolves.toBe('BANK_CONNECTION_REVOKED');

    await new BankConnectionRepository('user-a').update(connected.connection.id, {
      status: 'ACTIVE',
      lastSyncedAt: null,
      syncedThrough: null,
    });
    await BankSyncRequest.destroy({ where: { kind: 'MANUAL' } });
    provider.fetchAccounts.mockResolvedValue(
      accountSet({
        errors: [
          {
            scope: 'connection',
            code: 'con.auth',
            message: 'Sign in again',
            connectionId: 'conn-1',
            accountId: null,
          },
        ],
      })
    );
    const attention = await sync.syncNow(now);
    expect(attention.connection.status).toBe('NEEDS_ATTENTION');
    expect(attention.connection.syncedThrough).toBeNull();

    await new BankConnectionRepository('user-a').update(connected.connection.id, {
      status: 'ACTIVE',
      lastSyncedAt: new Date('2026-12-29T00:00:00Z'),
    });
    provider.fetchAccounts.mockResolvedValue(
      accountSet({
        errors: [
          {
            scope: 'account',
            code: 'act.failed',
            message: 'Card unavailable',
            connectionId: 'conn-1',
            accountId: 'chk-1',
          },
        ],
        accounts: [
          {
            id: 'chk-1',
            connectionId: 'conn-1',
            name: 'Adv Plus Checking',
            currency: 'USD',
            balanceCents: 1n,
            balanceOn: '2026-12-30',
            transactions: [movement('skip-1', -100n, 'Skip', false)],
          },
        ],
      })
    );
    const warned = await sync.syncNow(new Date(Date.now() + 31 * 60 * 1000));
    expect(warned.connection.lastErrors).toBe('["Card unavailable"]');
    await expect(
      BankTransaction.findOne({ where: { providerTransactionId: 'skip-1' } })
    ).resolves.toBeNull();
  });

  it('logs gen.api without the credential and needs attention', async () => {
    await connectAndMap();
    provider.fetchAccounts.mockResolvedValue(
      accountSet({
        errors: [
          {
            scope: 'general',
            code: 'gen.api',
            message: 'Temporary bank error',
            connectionId: null,
            accountId: null,
          },
        ],
      })
    );
    const result = await sync.syncNow(now);
    expect(result.connection.status).toBe('NEEDS_ATTENTION');
    expect(logger.error).toHaveBeenCalledWith('Bank provider reported a general API error');
    expect(JSON.stringify(vi.mocked(logger.error).mock.calls)).not.toContain('bridge.simplefin.org');
  });

  it('creates a NEEDS_DATE row when the civil date is missing', async () => {
    await connectAndMap();
    provider.fetchAccounts.mockResolvedValue(
      accountSet({
        accounts: [
          {
            id: 'chk-1',
            connectionId: 'conn-1',
            name: 'Adv Plus Checking',
            currency: 'USD',
            balanceCents: 1n,
            balanceOn: '2026-12-30',
            transactions: [movement('nodate', -100n, 'Mystery', true, null)],
          },
        ],
      })
    );
    await sync.syncNow(now);
    await expect(BankTransaction.findOne()).resolves.toMatchObject({ status: 'NEEDS_DATE' });
  });

  it('keeps a pending row that still arrives and stores a newly seen account', async () => {
    const { connected } = await connectAndMap();
    await BankTransaction.create({
      userId: 'user-a',
      accountId: connected.accounts[0].id,
      providerTransactionId: 'txn-1',
      amountCents: '-1250',
      currency: 'USD',
      description: 'Coffee Shop',
      normalizedDescription: 'coffee shop',
      postedOn: '2026-12-20',
      pending: true,
      status: 'TO_REVIEW',
    });
    provider.fetchAccounts.mockResolvedValue(
      accountSet({
        accounts: [
          {
            id: 'chk-1',
            connectionId: 'conn-1',
            name: 'Adv Plus Checking',
            currency: 'USD',
            balanceCents: 8800n,
            balanceOn: '2026-12-30',
            transactions: [movement('txn-1', -1250n, 'Coffee Shop', true)],
          },
          {
            id: 'chk-2',
            connectionId: 'conn-1',
            name: 'Second Checking',
            currency: 'USD',
            balanceCents: 400n,
            balanceOn: '2026-12-30',
            transactions: [movement('new-1', -200n, 'New', false)],
          },
          {
            id: 'sav-1',
            connectionId: 'conn-1',
            name: 'AMEX Savings',
            currency: 'USD',
            balanceCents: 10n,
            balanceOn: '2026-12-30',
            transactions: [],
          },
          {
            id: 'eur-1',
            connectionId: 'conn-1',
            name: 'Euro Checking',
            currency: 'EUR',
            balanceCents: 10n,
            balanceOn: '2026-12-30',
            transactions: [],
          },
        ],
      })
    );

    await sync.syncNow(now);
    await expect(
      BankTransaction.findOne({ where: { providerTransactionId: 'txn-1' } })
    ).resolves.toMatchObject({ status: 'TO_REVIEW', pending: true });
    await expect(BankAccount.findOne({ where: { providerAccountId: 'chk-2' } })).resolves.toMatchObject({
      name: 'Second Checking',
      importEnabled: true,
    });
    await expect(BankAccount.count({ where: { providerAccountId: ['sav-1', 'eur-1'] } })).resolves.toBe(
      0
    );
    await expect(
      BankTransaction.findOne({ where: { providerTransactionId: 'new-1' } })
    ).resolves.toBeNull();
  });

  it('maps unknown, failed and dropped fetches', async () => {
    const { connected } = await connectAndMap();
    provider.fetchAccounts.mockRejectedValue(
      new BankProviderFailure('UNKNOWN_PROVIDER', 'Unknown bank provider')
    );
    await expect(codeOf(sync.syncNow(now))).resolves.toBe('BANK_SYNC_UNAVAILABLE');

    await new BankConnectionRepository('user-a').update(connected.connection.id, {
      status: 'ACTIVE',
      lastSyncedAt: null,
      syncedThrough: null,
    });
    await BankSyncRequest.destroy({ where: { kind: 'MANUAL' } });
    provider.fetchAccounts.mockRejectedValue(
      new BankProviderFailure('REQUEST_FAILED', 'Bank request failed')
    );
    await expect(codeOf(sync.syncNow(now))).resolves.toBe('BANK_NEEDS_ATTENTION');
    await expect(BankSyncRequest.findOne({ where: { kind: 'MANUAL' } })).resolves.toMatchObject({
      httpStatus: null,
    });

    await new BankConnectionRepository('user-a').update(connected.connection.id, {
      status: 'ACTIVE',
      lastSyncedAt: null,
      syncedThrough: null,
    });
    await BankSyncRequest.destroy({ where: { kind: 'MANUAL' } });
    provider.fetchAccounts.mockRejectedValue(new Error('socket'));
    await expect(codeOf(sync.syncNow(now))).resolves.toBe('BANK_NEEDS_ATTENTION');
    await expect(BankConnection.findByPk(connected.connection.id)).resolves.toMatchObject({
      status: 'NEEDS_ATTENTION',
      lastErrors: '["Bank request failed"]',
    });
  });

  it('keeps needs-attention when windows remain', async () => {
    await connectAndMap();
    provider.planWindows.mockReturnValue([
      { startOn: '2026-12-01', endOnExclusive: '2026-12-16' },
      { startOn: '2026-12-16', endOnExclusive: '2026-12-24' },
      { startOn: '2026-12-24', endOnExclusive: '2026-12-31' },
    ]);
    provider.fetchAccounts.mockResolvedValue(
      accountSet({
        errors: [
          {
            scope: 'connection',
            code: 'con.auth',
            message: 'Sign in again',
            connectionId: 'conn-1',
            accountId: null,
          },
        ],
      })
    );

    const result = await sync.syncNow(now);
    expect(result.moreRemaining).toBe(false);
    expect(result.connection.status).toBe('NEEDS_ATTENTION');
    expect(result.connection.syncedThrough).toBeNull();
    expect(result.connection.lastSyncedAt).toBeNull();

    await BankSyncRequest.destroy({ where: { kind: 'MANUAL' } });
    await new BankConnectionRepository('user-a').update(result.connection.id, {
      lastSyncedAt: null,
      syncedThrough: null,
      status: 'ACTIVE',
    });
    provider.fetchAccounts.mockResolvedValue(accountSet());
    const update = vi.spyOn(BankConnectionRepository.prototype, 'update').mockResolvedValue(null);
    const partial = await sync.syncNow(now);
    expect(partial.moreRemaining).toBe(true);
    update.mockRestore();
  });

  it('falls back when the connection or transaction row disappears mid-sync', async () => {
    await connectAndMap();
    const update = vi.spyOn(BankConnectionRepository.prototype, 'update').mockResolvedValue(null);

    const missing = await sync.syncNow(now);
    expect(missing.moreRemaining).toBe(false);
    update.mockRestore();

    await new BankConnectionRepository('user-a').update((await BankConnection.findOne())!.id, {
      lastSyncedAt: new Date('2026-12-29T00:00:00Z'),
    });
    const txnUpdate = vi.spyOn(BankTransactionRepository.prototype, 'update').mockResolvedValue(null);
    await expect(sync.syncNow(new Date(Date.now() + 31 * 60 * 1000))).resolves.toMatchObject({
      moreRemaining: false,
    });
    txnUpdate.mockRestore();
  });

  it('keeps a pending that is still in the feed when a posted row has the same amount', async () => {
    const { connected } = await connectAndMap();
    await BankTransaction.create({
      userId: 'user-a',
      accountId: connected.accounts[0].id,
      providerTransactionId: 'pending-a',
      amountCents: '-500',
      currency: 'USD',
      description: 'Cafe',
      normalizedDescription: 'cafe',
      postedOn: '2026-12-28',
      pending: true,
      status: 'LINKED',
    });
    provider.fetchAccounts.mockResolvedValue(
      accountSet({
        accounts: [
          {
            id: 'chk-1',
            connectionId: 'conn-1',
            name: 'Adv Plus Checking',
            currency: 'USD',
            balanceCents: 8800n,
            balanceOn: '2026-12-30',
            transactions: [
              movement('pending-a', -500n, 'Cafe', true, '2026-12-28'),
              movement('posted-b', -500n, 'Cafe', false, '2026-12-28'),
            ],
          },
        ],
      })
    );

    await sync.syncNow(now);
    const rows = await BankTransaction.findAll({ order: [['providerTransactionId', 'ASC']] });
    expect(rows.map((row) => row.providerTransactionId)).toEqual(['pending-a', 'posted-b']);
    expect(rows[0]).toMatchObject({ pending: true, status: 'LINKED' });
    expect(rows[1]).toMatchObject({ pending: false, status: 'TO_REVIEW' });
  });

  it('does not remove pendings or advance the watermark when delivery failed', async () => {
    const { connected } = await connectAndMap();
    await BankTransaction.create({
      userId: 'user-a',
      accountId: connected.accounts[0].id,
      providerTransactionId: 'keep-1',
      amountCents: '-500',
      currency: 'USD',
      description: 'Keep',
      normalizedDescription: 'keep',
      postedOn: '2026-12-20',
      pending: true,
      status: 'TO_REVIEW',
    });
    provider.fetchAccounts.mockResolvedValue(
      accountSet({
        errors: [
          {
            scope: 'general',
            code: 'gen.auth',
            message: 'Access revoked',
            connectionId: null,
            accountId: null,
          },
        ],
        accounts: [
          {
            id: 'chk-1',
            connectionId: 'conn-1',
            name: 'Adv Plus Checking',
            currency: 'USD',
            balanceCents: 1n,
            balanceOn: '2026-12-30',
            transactions: [],
          },
        ],
      })
    );
    await expect(codeOf(sync.syncNow(now))).resolves.toBe('BANK_CONNECTION_REVOKED');
    await expect(
      BankTransaction.findOne({ where: { providerTransactionId: 'keep-1' } })
    ).resolves.toMatchObject({ status: 'TO_REVIEW' });
    await expect(BankConnection.findByPk(connected.connection.id)).resolves.toMatchObject({
      syncedThrough: null,
    });

    await new BankConnectionRepository('user-a').update(connected.connection.id, {
      status: 'ACTIVE',
      lastSyncedAt: null,
      syncedThrough: null,
    });
    await BankSyncRequest.destroy({ where: { kind: 'MANUAL' } });
    provider.fetchAccounts.mockResolvedValue(
      accountSet({
        errors: [
          {
            scope: 'account',
            code: 'act.failed',
            message: 'Card unavailable',
            connectionId: 'conn-1',
            accountId: 'chk-1',
          },
        ],
        accounts: [
          {
            id: 'chk-1',
            connectionId: 'conn-1',
            name: 'Adv Plus Checking',
            currency: 'USD',
            balanceCents: 1n,
            balanceOn: '2026-12-30',
            transactions: [],
          },
        ],
      })
    );
    const held = await sync.syncNow(now);
    expect(held.connection.syncedThrough).toBeNull();
    await expect(
      BankTransaction.findOne({ where: { providerTransactionId: 'keep-1' } })
    ).resolves.toMatchObject({ status: 'TO_REVIEW' });
  });

  it('does not recreate a connection that disconnect deleted during sync', async () => {
    const { connected, debit } = await connectAndMap();
    await BankTransaction.create({
      userId: 'user-a',
      accountId: connected.accounts[0].id,
      cardId: debit.id,
      providerTransactionId: 'linked-1',
      amountCents: '-500',
      currency: 'USD',
      description: 'Linked',
      normalizedDescription: 'linked',
      postedOn: '2026-12-20',
      pending: false,
      status: 'LINKED',
    });
    provider.fetchAccounts.mockImplementation(async () => {
      await connections.disconnect(false);
      return accountSet();
    });

    await expect(codeOf(sync.syncNow(now))).resolves.toBe('BANK_NOT_CONNECTED');
    await expect(BankConnection.findByPk(connected.connection.id)).resolves.toBeNull();
    await expect(BankConnection.count()).resolves.toBe(0);
    await expect(BankAccount.count()).resolves.toBe(0);
    await expect(
      BankTransaction.findOne({ where: { providerTransactionId: 'linked-1' } })
    ).resolves.toMatchObject({
      status: 'LINKED',
      accountId: null,
      cardId: debit.id,
    });
    await expect(
      BankTransaction.findOne({ where: { providerTransactionId: 'txn-1' } })
    ).resolves.toBeNull();
  });

  it('returns revoked when the connection is no longer live at the end of sync', async () => {
    const { connected } = await connectAndMap();
    provider.fetchAccounts.mockImplementation(async () => {
      await BankConnection.update({ status: 'REVOKED' }, { where: { id: connected.connection.id } });
      return accountSet();
    });

    await expect(codeOf(sync.syncNow(now))).resolves.toBe('BANK_CONNECTION_REVOKED');
    await expect(BankConnection.findByPk(connected.connection.id)).resolves.toMatchObject({
      status: 'REVOKED',
    });
  });

  it('rejects an unreadable credential', async () => {
    const sealed = sealSecret(credential);
    await BankConnection.create({
      userId: 'user-a',
      credentialCiphertext: sealed.ciphertext,
      credentialIv: sealed.iv,
      credentialAuthTag: 'AAAAAAAAAAAAAAAAAAAAAA==',
      keyVersion: sealed.keyVersion,
      importStartDate: '2026-12-01',
      status: 'ACTIVE',
    });
    await expect(codeOf(sync.syncNow(now))).resolves.toBe('BANK_SYNC_UNAVAILABLE');
  });

  it('syncs when stale and records the first fetch as DAILY', async () => {
    await connectAndMap();
    provider.fetchAccounts.mockClear();
    const result = await sync.syncIfStale(now);

    expect(provider.fetchAccounts).toHaveBeenCalledTimes(1);
    expect(result.moreRemaining).toBe(false);
    expect(result.connection.lastSyncedAt).toEqual(now);
    expect(
      (await requests.listSince(new Date('2026-12-30T08:00:00Z'))).map((row) => row.kind).sort()
    ).toEqual(['BACKFILL', 'DAILY']);
  });

  it('skips a daily sync inside 24 hours and spends no quota', async () => {
    await connectAndMap();
    await sync.syncIfStale(now);
    provider.fetchAccounts.mockClear();
    const before = await BankSyncRequest.count();

    const skipped = await sync.syncIfStale(new Date('2026-12-30T21:00:00Z'));
    expect(skipped.moreRemaining).toBe(false);
    expect(skipped.connection.lastSyncedAt).toEqual(now);
    expect(provider.fetchAccounts).not.toHaveBeenCalled();
    await expect(BankSyncRequest.count()).resolves.toBe(before);
  });

  it('runs a daily sync once lastSyncedAt is 24 hours old', async () => {
    await connectAndMap();
    await sync.syncIfStale(now);
    provider.fetchAccounts.mockClear();

    const later = await sync.syncIfStale(new Date('2026-12-31T20:00:00Z'));
    expect(provider.fetchAccounts).toHaveBeenCalledTimes(1);
    expect(later.connection.lastSyncedAt).toEqual(new Date('2026-12-31T20:00:00Z'));
  });

  it('continues a partial daily sync inside the 24-hour window as BACKFILL', async () => {
    await connectAndMap();
    provider.planWindows.mockImplementation((startOn: string, endOnExclusive: string) =>
      [
        { startOn: '2026-12-01', endOnExclusive: '2026-12-16' },
        { startOn: '2026-12-16', endOnExclusive: '2026-12-24' },
        { startOn: '2026-12-24', endOnExclusive: '2026-12-31' },
      ].filter((window) => window.endOnExclusive > startOn && window.startOn < endOnExclusive)
    );
    provider.fetchAccounts.mockClear();

    const partial = await sync.syncIfStale(now);
    expect(partial.moreRemaining).toBe(true);
    expect(partial.connection.lastSyncedAt).toBeNull();
    expect(partial.connection.syncContinuationUntil).toEqual(new Date('2026-12-30T20:05:00Z'));
    expect((await BankSyncRequest.findAll()).filter((row) => row.kind === 'DAILY')).toHaveLength(1);

    const continued = await sync.syncIfStale(new Date('2026-12-30T20:01:00Z'));
    expect(continued.moreRemaining).toBe(false);
    expect(continued.connection.lastSyncedAt).toEqual(new Date('2026-12-30T20:01:00Z'));
    expect(provider.fetchAccounts).toHaveBeenCalledTimes(4);
    const kinds = (await BankSyncRequest.findAll()).map((row) => row.kind);
    expect(kinds.filter((kind) => kind === 'DAILY')).toHaveLength(1);
    expect(kinds.filter((kind) => kind === 'BACKFILL').length).toBeGreaterThan(1);
    expect(kinds).not.toContain('MANUAL');
  });

  it('returns the current connection for REVOKED and PAYMENT_REQUIRED without fetching', async () => {
    const { connected } = await connectAndMap();
    await new BankConnectionRepository('user-a').update(connected.connection.id, {
      status: 'REVOKED',
    });
    provider.fetchAccounts.mockClear();
    const revoked = await sync.syncIfStale(now);
    expect(revoked.connection.status).toBe('REVOKED');
    expect(revoked.moreRemaining).toBe(false);
    expect(provider.fetchAccounts).not.toHaveBeenCalled();

    await new BankConnectionRepository('user-a').update(connected.connection.id, {
      status: 'PAYMENT_REQUIRED',
    });
    const unpaid = await sync.syncIfStale(now);
    expect(unpaid.connection.status).toBe('PAYMENT_REQUIRED');
    expect(unpaid.moreRemaining).toBe(false);
    expect(provider.fetchAccounts).not.toHaveBeenCalled();
  });

  it('returns the current connection when another sync holds the lease', async () => {
    const { connected } = await connectAndMap();
    await new BankConnectionRepository('user-a').update(connected.connection.id, {
      syncLeaseUntil: new Date('2026-12-30T20:00:20Z'),
    });
    provider.fetchAccounts.mockClear();
    const idle = await sync.syncIfStale(now);
    expect(idle.moreRemaining).toBe(false);
    expect(idle.connection.status).toBe('ACTIVE');
    expect(provider.fetchAccounts).not.toHaveBeenCalled();

    await new BankConnectionRepository('user-a').update(connected.connection.id, {
      lastSyncedAt: now,
      syncContinuationUntil: new Date('2026-12-30T20:05:00Z'),
    });
    const waiting = await sync.syncIfStale(now);
    expect(waiting.moreRemaining).toBe(true);
    expect(provider.fetchAccounts).not.toHaveBeenCalled();
  });

  it('ignores the manual gap and still applies the daily fetch budget', async () => {
    await connectAndMap();
    await sync.syncNow(now);
    await new BankConnectionRepository('user-a').update((await BankConnection.findOne())!.id, {
      lastSyncedAt: new Date('2026-12-29T20:00:00Z'),
    });
    provider.fetchAccounts.mockClear();
    await expect(sync.syncIfStale(new Date('2026-12-30T20:10:00Z'))).resolves.toMatchObject({
      moreRemaining: false,
    });
    expect(provider.fetchAccounts).toHaveBeenCalledTimes(1);

    const connection = (await BankConnection.findOne())!;
    await Promise.all(
      [...Array(20).keys()].map(() =>
        requests.create({
          connectionId: connection.id,
          kind: 'BACKFILL',
          requestedAt: new Date('2026-12-31T20:00:00Z'),
        })
      )
    );
    await new BankConnectionRepository('user-a').update(connection.id, {
      lastSyncedAt: new Date('2026-12-30T20:10:00Z'),
    });
    await expect(codeOf(sync.syncIfStale(new Date('2026-12-31T20:10:00Z')))).resolves.toBe(
      'BANK_SYNC_RATE_LIMITED'
    );
    await expect(BankConnection.findByPk(connection.id)).resolves.toMatchObject({
      syncLeaseUntil: null,
    });
  });

  it('returns unavailable for a daily sync when real calls or the key are missing', async () => {
    await connectAndMap();
    const before = await BankSyncRequest.count();
    delete process.env.BANK_SYNC_ALLOW_REAL;
    await expect(codeOf(sync.syncIfStale(now))).resolves.toBe('BANK_SYNC_UNAVAILABLE');
    process.env.BANK_SYNC_ALLOW_REAL = 'true';
    delete process.env.BANK_SECRET_KEY;
    await expect(codeOf(sync.syncIfStale(now))).resolves.toBe('BANK_SYNC_UNAVAILABLE');
    await expect(BankSyncRequest.count()).resolves.toBe(before);
  });

  it('rejects a missing connection and a vanished row after a held lease', async () => {
    await expect(codeOf(sync.syncIfStale(now))).resolves.toBe('BANK_NOT_CONNECTED');
    await connectAndMap();
    const acquire = vi
      .spyOn(BankConnectionRepository.prototype, 'tryAcquireLease')
      .mockResolvedValue(false);
    const find = vi.spyOn(BankConnectionRepository.prototype, 'find').mockResolvedValue(null);
    await expect(codeOf(sync.syncIfStale(now))).resolves.toBe('BANK_NOT_CONNECTED');
    acquire.mockRestore();
    find.mockRestore();
  });

  it('syncs a needs-attention connection when the last sync is stale', async () => {
    const { connected } = await connectAndMap();
    await new BankConnectionRepository('user-a').update(connected.connection.id, {
      status: 'NEEDS_ATTENTION',
      lastSyncedAt: new Date('2026-12-29T20:00:00Z'),
    });
    provider.fetchAccounts.mockClear();
    const result = await sync.syncIfStale(now);
    expect(provider.fetchAccounts).toHaveBeenCalledTimes(1);
    expect(result.connection.status).toBe('ACTIVE');
  });

  it('does not fetch again on reopen after a daily run that did not complete', async () => {
    await connectAndMap();
    provider.fetchAccounts.mockResolvedValue(
      accountSet({
        errors: [
          {
            scope: 'connection',
            code: 'con.auth',
            message: 'Sign in again',
            connectionId: 'conn-1',
            accountId: null,
          },
        ],
      })
    );
    const failed = await sync.syncIfStale(now);
    expect(failed.connection.status).toBe('NEEDS_ATTENTION');
    expect(failed.connection.lastSyncedAt).toBeNull();
    expect(failed.moreRemaining).toBe(false);
    provider.fetchAccounts.mockClear();

    const again = await sync.syncIfStale(new Date('2026-12-30T21:00:00Z'));
    expect(again.connection.status).toBe('NEEDS_ATTENTION');
    expect(again.moreRemaining).toBe(false);
    expect(provider.fetchAccounts).not.toHaveBeenCalled();
  });

  it('returns a fresh connection when the daily budget is already spent', async () => {
    const { connected } = await connectAndMap();
    await sync.syncIfStale(now);
    await Promise.all(
      [...Array(20).keys()].map(() =>
        requests.create({
          connectionId: connected.connection.id,
          kind: 'BACKFILL',
          requestedAt: now,
        })
      )
    );
    provider.fetchAccounts.mockClear();

    const skipped = await sync.syncIfStale(new Date('2026-12-30T21:00:00Z'));
    expect(skipped.moreRemaining).toBe(false);
    expect(skipped.connection.lastSyncedAt).toEqual(now);
    expect(provider.fetchAccounts).not.toHaveBeenCalled();
  });

  it('renews the lease from the clock at each fetch', async () => {
    const { connected } = await connectAndMap();
    provider.planWindows.mockReturnValue([
      { startOn: '2026-12-01', endOnExclusive: '2026-12-16' },
      { startOn: '2026-12-16', endOnExclusive: '2026-12-31' },
    ]);
    let current = now.getTime();
    vi.spyOn(Date, 'now').mockImplementation(() => current);
    const renew = vi.spyOn(BankConnectionRepository.prototype, 'renewLease');
    provider.fetchAccounts.mockImplementation(async () => {
      current += 10_000;
      return accountSet();
    });

    await sync.syncIfStale(now);
    expect(renew.mock.calls.map((call) => call[1])).toEqual([
      new Date(now.getTime() + 30_000),
      new Date(now.getTime() + 40_000),
    ]);
    expect(renew.mock.calls.every((call) => call[0] === connected.connection.id)).toBe(true);
    renew.mockRestore();
    vi.mocked(Date.now).mockRestore();
  });

  it('takes over an expired lease and runs the daily sync', async () => {
    const { connected } = await connectAndMap();
    await new BankConnectionRepository('user-a').update(connected.connection.id, {
      syncLeaseUntil: new Date('2026-12-30T19:59:00Z'),
    });
    provider.fetchAccounts.mockClear();

    const result = await sync.syncIfStale(now);
    expect(result.moreRemaining).toBe(false);
    expect(provider.fetchAccounts).toHaveBeenCalledTimes(1);
    await expect(BankConnection.findByPk(connected.connection.id)).resolves.toMatchObject({
      syncLeaseUntil: null,
    });
  });

  it('updates a confirmed expense when a pending posts with another amount', async () => {
    const { connected } = await connectAndMap();
    const debit = await Card.findOne({ where: { userId: 'user-a' } });
    const period = await Period.create({
      userId: 'user-a',
      type: 'FORTNIGHTLY',
      startDate: new Date('2026-12-21T00:00:00Z'),
      endDate: new Date('2027-01-03T00:00:00Z'),
    });
    const category = await Category.create({ name: 'Food' });
    const subcategory = await SubCategory.create({ name: 'Out', categoryId: category.id });
    const expense = await Expense.create({
      userId: 'user-a',
      cardId: debit!.id,
      subCategoryId: subcategory.id,
      periodId: period.id,
      concept: 'Coffee Shop',
      total: 12.5,
      payBefore: new Date('2026-12-28T00:00:00Z'),
    });
    await BankTransaction.create({
      userId: 'user-a',
      accountId: connected.accounts[0].id,
      cardId: debit!.id,
      providerTransactionId: 'pending-1',
      amountCents: '-1250',
      currency: 'USD',
      description: 'Coffee Shop',
      normalizedDescription: 'coffee shop',
      postedOn: '2026-12-28',
      pending: true,
      status: 'IMPORTED',
      expenseId: expense.id,
      confirmedAmountCents: '-1250',
    });
    provider.fetchAccounts.mockResolvedValue(
      accountSet({
        accounts: [
          {
            id: 'chk-1',
            connectionId: 'conn-1',
            name: 'Adv Plus Checking',
            currency: 'USD',
            balanceCents: 8800n,
            balanceOn: '2026-12-30',
            transactions: [movement('pending-1', -1300n, 'Coffee Shop', false, '2026-12-28')],
          },
        ],
      })
    );

    await sync.syncNow(now);
    await expect(Expense.findByPk(expense.id)).resolves.toMatchObject({ total: 13 });
    await expect(BankTransaction.findOne()).resolves.toMatchObject({
      amountCents: -1300,
      confirmedAmountCents: -1250,
      status: 'IMPORTED',
      pending: false,
    });
  });

  it('does not absorb a confirmed pending when the posted id and amount both differ', async () => {
    const { connected } = await connectAndMap();
    const debit = await Card.findOne({ where: { userId: 'user-a' } });
    const period = await Period.create({
      userId: 'user-a',
      type: 'FORTNIGHTLY',
      startDate: new Date('2026-12-21T00:00:00Z'),
      endDate: new Date('2027-01-03T00:00:00Z'),
    });
    const category = await Category.create({ name: 'Food' });
    const subcategory = await SubCategory.create({ name: 'Out', categoryId: category.id });
    const expense = await Expense.create({
      userId: 'user-a',
      cardId: debit!.id,
      subCategoryId: subcategory.id,
      periodId: period.id,
      concept: 'Coffee Shop',
      total: 12.5,
      payBefore: new Date('2026-12-28T00:00:00Z'),
    });
    await BankTransaction.create({
      userId: 'user-a',
      accountId: connected.accounts[0].id,
      cardId: debit!.id,
      providerTransactionId: 'pending-1',
      amountCents: '-1250',
      currency: 'USD',
      description: 'Coffee Shop',
      normalizedDescription: 'coffee shop',
      postedOn: '2026-12-28',
      pending: true,
      status: 'IMPORTED',
      expenseId: expense.id,
      confirmedAmountCents: '-1250',
    });
    provider.fetchAccounts.mockResolvedValue(
      accountSet({
        accounts: [
          {
            id: 'chk-1',
            connectionId: 'conn-1',
            name: 'Adv Plus Checking',
            currency: 'USD',
            balanceCents: 8800n,
            balanceOn: '2026-12-30',
            transactions: [movement('posted-1', -1300n, 'Coffee Shop', false, '2026-12-28')],
          },
        ],
      })
    );

    await sync.syncNow(now);
    await expect(Expense.findByPk(expense.id)).resolves.toMatchObject({ total: 12.5 });
    await expect(
      BankTransaction.findOne({ where: { providerTransactionId: 'pending-1' } })
    ).resolves.toMatchObject({ status: 'IMPORTED', amountCents: -1250 });
    await expect(
      BankTransaction.findOne({ where: { providerTransactionId: 'posted-1' } })
    ).resolves.toMatchObject({ status: 'TO_REVIEW', amountCents: -1300 });
  });

  it('returns a confirmed pending to review when the posted amount fails validation', async () => {
    const { connected } = await connectAndMap();
    const debit = await Card.findOne({ where: { userId: 'user-a' } });
    const period = await Period.create({
      userId: 'user-a',
      type: 'FORTNIGHTLY',
      startDate: new Date('2026-12-21T00:00:00Z'),
      endDate: new Date('2027-01-03T00:00:00Z'),
    });
    const category = await Category.create({ name: 'Food' });
    const subcategory = await SubCategory.create({ name: 'Out', categoryId: category.id });
    const expense = await Expense.create({
      userId: 'user-a',
      cardId: debit!.id,
      subCategoryId: subcategory.id,
      periodId: period.id,
      concept: 'Coffee Shop',
      total: 12.5,
      payBefore: new Date('2026-12-28T00:00:00Z'),
    });
    await BankTransaction.create({
      userId: 'user-a',
      accountId: connected.accounts[0].id,
      cardId: debit!.id,
      providerTransactionId: 'txn-1',
      amountCents: '-1250',
      currency: 'USD',
      description: 'Coffee Shop',
      normalizedDescription: 'coffee shop',
      postedOn: '2026-12-28',
      pending: true,
      status: 'LINKED',
      expenseId: expense.id,
      confirmedAmountCents: '-1250',
    });
    provider.fetchAccounts.mockResolvedValue(
      accountSet({
        accounts: [
          {
            id: 'chk-1',
            connectionId: 'conn-1',
            name: 'Adv Plus Checking',
            currency: 'USD',
            balanceCents: 8800n,
            balanceOn: '2026-12-30',
            transactions: [movement('txn-1', 0n, 'Coffee Shop', false, '2026-12-28')],
          },
        ],
      })
    );

    await sync.syncNow(now);
    await expect(Expense.findByPk(expense.id)).resolves.toMatchObject({ total: 12.5 });
    await expect(BankTransaction.findOne()).resolves.toMatchObject({
      amountCents: 0,
      status: 'TO_REVIEW',
      expenseId: null,
    });
  });

  it('rethrows a posted-amount failure that is not a validation error', async () => {
    const { connected } = await connectAndMap();
    const debit = await Card.findOne({ where: { userId: 'user-a' } });
    const period = await Period.create({
      userId: 'user-a',
      type: 'FORTNIGHTLY',
      startDate: new Date('2026-12-21T00:00:00Z'),
      endDate: new Date('2027-01-03T00:00:00Z'),
    });
    const category = await Category.create({ name: 'Food' });
    const subcategory = await SubCategory.create({ name: 'Out', categoryId: category.id });
    const expense = await Expense.create({
      userId: 'user-a',
      cardId: debit!.id,
      subCategoryId: subcategory.id,
      periodId: period.id,
      concept: 'Coffee Shop',
      total: 12.5,
      payBefore: new Date('2026-12-28T00:00:00Z'),
    });
    await BankTransaction.create({
      userId: 'user-a',
      accountId: connected.accounts[0].id,
      cardId: debit!.id,
      providerTransactionId: 'txn-1',
      amountCents: '-1250',
      currency: 'USD',
      description: 'Coffee Shop',
      normalizedDescription: 'coffee shop',
      postedOn: '2026-12-28',
      pending: true,
      status: 'LINKED',
      expenseId: expense.id,
      confirmedAmountCents: '-1250',
    });
    provider.fetchAccounts.mockResolvedValue(
      accountSet({
        accounts: [
          {
            id: 'chk-1',
            connectionId: 'conn-1',
            name: 'Adv Plus Checking',
            currency: 'USD',
            balanceCents: 8800n,
            balanceOn: '2026-12-30',
            transactions: [movement('txn-1', -1300n, 'Coffee Shop', false, '2026-12-28')],
          },
        ],
      })
    );
    vi.spyOn(ExpensesService.prototype, 'applyPostedBankAmount').mockRejectedValueOnce(
      new Error('write failed')
    );

    await expect(sync.syncNow(now)).rejects.toThrow('write failed');
    vi.mocked(ExpensesService.prototype.applyPostedBankAmount).mockRestore();
  });
});
