import { GraphQLError } from 'graphql';
import { BankProviderFailure } from '../../../src/clients/bank/errors.js';
import { BankProvider } from '../../../src/clients/bank/bank-provider.js';
import { BankAccountSet } from '../../../src/clients/bank/types.js';
import { logger } from '../../../src/logger.js';
import { BankAccount } from '../../../src/models/bank-account.js';
import { BankConnection } from '../../../src/models/bank-connection.js';
import { BankTransaction } from '../../../src/models/bank-transaction.js';
import { Card } from '../../../src/models/card.js';
import { Category } from '../../../src/models/category.js';
import { Expense } from '../../../src/models/expense.js';
import { Period } from '../../../src/models/periods.js';
import { SubCategory } from '../../../src/models/sub-category.js';
import { BankAccountRepository } from '../../../src/repository/bank-account-repository.js';
import { BankConnectionRepository } from '../../../src/repository/bank-connection-repository.js';
import { BankConnectionService } from '../../../src/service/bank-connection-service.js';
import { openSecret } from '../../../src/utils/secret-box.js';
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

vi.mock('../../../src/logger.js', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));

const key = Buffer.alloc(32, 3).toString('base64');
const credential = 'https://user:pass@bridge.simplefin.org/simplefin';
const service = new BankConnectionService('user-a');

const accountSet = (overrides: Partial<BankAccountSet> = {}): BankAccountSet => ({
  errors: [],
  accounts: [
    {
      id: 'chk-1',
      connectionId: 'conn-1',
      name: 'Adv Plus Checking',
      currency: 'USD',
      balanceCents: 125050n,
      balanceOn: '2026-12-01',
      transactions: [],
    },
    {
      id: 'cc-1',
      connectionId: 'conn-1',
      name: 'Customized Cash Rewards Visa',
      currency: 'USD',
      balanceCents: -4020n,
      balanceOn: '2026-12-01',
      transactions: [],
    },
    {
      id: 'sav-1',
      connectionId: 'conn-1',
      name: 'AMEX Savings',
      currency: 'USD',
      balanceCents: 10n,
      balanceOn: '2026-12-01',
      transactions: [],
    },
    {
      id: 'mxn-1',
      connectionId: 'conn-1',
      name: 'Peso Checking',
      currency: 'MXN',
      balanceCents: 10n,
      balanceOn: '2026-12-01',
      transactions: [],
    },
    {
      id: 'unk-1',
      connectionId: 'conn-1',
      name: 'Advantage Plus',
      currency: 'USD',
      balanceCents: 20n,
      balanceOn: '2026-12-01',
      transactions: [],
    },
  ],
  ...overrides,
});

const codeOf = async (work: Promise<unknown>): Promise<string | undefined> => {
  try {
    await work;
    return undefined;
  } catch (error) {
    return error instanceof GraphQLError ? String(error.extensions.code) : 'thrown';
  }
};

describe('BankConnectionService', () => {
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
    provider.connect.mockResolvedValue({ credential });
    provider.fetchAccounts.mockResolvedValue(accountSet());
    vi.mocked(logger.info).mockClear();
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
    vi.restoreAllMocks();
  });

  const connect = () => service.connectSimplefin('setup-token', '2026-12-01');

  it('returns null when the user has no connection', async () => {
    await expect(service.getConnection()).resolves.toBeNull();
  });

  it('claims the token, seals the credential and stores USD accounts that are not savings', async () => {
    const result = await connect();

    expect(provider.connect).toHaveBeenCalledWith({
      provider: 'simplefin',
      setupToken: 'setup-token',
    });
    expect(provider.fetchAccounts).toHaveBeenCalledWith({ credential }, { mode: 'balances' });
    expect(result.connection.importStartDate).toBe('2026-12-01');
    expect(result.connection.status).toBe('ACTIVE');
    expect(result.accounts.map((account) => account.name)).toEqual([
      'Adv Plus Checking',
      'Advantage Plus',
      'Customized Cash Rewards Visa',
    ]);
    const stored = await BankConnection.findOne();
    expect(stored?.credentialCiphertext).not.toContain('bridge.simplefin.org');
    expect(
      openSecret({
        ciphertext: stored!.credentialCiphertext,
        iv: stored!.credentialIv,
        authTag: stored!.credentialAuthTag,
        keyVersion: stored!.keyVersion,
      })
    ).toBe(credential);
    expect(JSON.stringify(vi.mocked(logger.info).mock.calls)).not.toContain(credential);
    expect(JSON.stringify(vi.mocked(logger.info).mock.calls)).not.toContain('setup-token');
    await expect(service.getConnection()).resolves.toMatchObject({
      connection: { id: result.connection.id },
    });
  });

  it('rejects a second live connection and a missing key or real-call flag', async () => {
    await connect();
    await expect(codeOf(connect())).resolves.toBe('CONFLICT');

    await new BankConnectionRepository('user-a').delete((await BankConnection.findOne())!.id);
    delete process.env.BANK_SECRET_KEY;
    await expect(codeOf(connect())).resolves.toBe('BANK_SYNC_UNAVAILABLE');
    process.env.BANK_SECRET_KEY = key;
    delete process.env.BANK_SYNC_ALLOW_REAL;
    await expect(codeOf(connect())).resolves.toBe('BANK_SYNC_UNAVAILABLE');
    expect(provider.connect).toHaveBeenCalledTimes(1);
  });

  it('allows a real connect in production without BANK_SYNC_ALLOW_REAL', async () => {
    process.env.NODE_ENV = 'production';
    delete process.env.BANK_SYNC_ALLOW_REAL;
    await expect(connect()).resolves.toMatchObject({ connection: { status: 'ACTIVE' } });
  });

  it('validates the setup token and the import start date', async () => {
    await expect(codeOf(service.connectSimplefin('  ', '2026-12-01'))).resolves.toBe(
      'VALIDATION_ERROR'
    );
    await expect(codeOf(service.connectSimplefin('setup-token', '12/01/2026'))).resolves.toBe(
      'VALIDATION_ERROR'
    );
    expect(provider.connect).not.toHaveBeenCalled();
  });

  it.each([
    ['INVALID_CONNECT', 'VALIDATION_ERROR'],
    ['SETUP_TOKEN_REJECTED', 'SETUP_TOKEN_REJECTED'],
    ['PAYMENT_REQUIRED', 'BANK_PAYMENT_REQUIRED'],
    ['ACCESS_REVOKED', 'BANK_CONNECTION_REVOKED'],
    ['UNKNOWN_PROVIDER', 'BANK_SYNC_UNAVAILABLE'],
    ['REQUEST_FAILED', 'BANK_NEEDS_ATTENTION'],
  ] as const)('maps a claim failure %s to %s', async (failure, code) => {
    provider.connect.mockRejectedValue(new BankProviderFailure(failure, 'nope'));
    await expect(codeOf(connect())).resolves.toBe(code);
    await expect(BankConnection.count()).resolves.toBe(0);
  });

  it('maps an unexpected claim error to BANK_NEEDS_ATTENTION', async () => {
    provider.connect.mockRejectedValue(new Error('socket'));
    await expect(codeOf(connect())).resolves.toBe('BANK_NEEDS_ATTENTION');
  });

  it('keeps the sealed credential when the balances fetch fails', async () => {
    provider.fetchAccounts.mockRejectedValue(
      new BankProviderFailure('PAYMENT_REQUIRED', 'Bank payment is required')
    );
    const paid = await connect();
    expect(paid.connection.status).toBe('PAYMENT_REQUIRED');
    expect(paid.connection.lastErrors).toContain('Bank payment is required');
    expect(paid.accounts).toEqual([]);

    await new BankConnectionRepository('user-a').delete(paid.connection.id);
    provider.fetchAccounts.mockRejectedValue(
      new BankProviderFailure('ACCESS_REVOKED', 'Bank access was revoked')
    );
    await expect(connect()).resolves.toMatchObject({ connection: { status: 'REVOKED' } });

    await new BankConnectionRepository('user-a').delete((await BankConnection.findOne())!.id);
    provider.fetchAccounts.mockRejectedValue(new Error('timeout'));
    await expect(connect()).resolves.toMatchObject({
      connection: { status: 'NEEDS_ATTENTION', lastErrors: '["Bank request failed"]' },
    });
    await expect(service.updateImportStart('2026-12-02')).resolves.toMatchObject({
      connection: { importStartDate: '2026-12-02' },
      accounts: [],
    });
  });

  it('marks the connection when the balances response carries errors', async () => {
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
    await expect(connect()).resolves.toMatchObject({
      connection: { status: 'NEEDS_ATTENTION', lastErrors: '["Sign in again"]' },
    });
  });

  it('maps connect errlist codes the way a sync run does', async () => {
    provider.fetchAccounts.mockResolvedValue(
      accountSet({
        errors: [
          {
            scope: 'account',
            code: 'act.failed',
            message: 'Card unavailable',
            connectionId: 'conn-1',
            accountId: 'cc-1',
          },
        ],
      })
    );
    const warned = await connect();
    expect(warned.connection.status).toBe('ACTIVE');
    expect(warned.connection.lastErrors).toBe('["Card unavailable"]');
    expect(warned.accounts.length).toBeGreaterThan(0);

    await new BankConnectionRepository('user-a').delete(warned.connection.id);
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
    await expect(connect()).resolves.toMatchObject({ connection: { status: 'REVOKED' } });

    await new BankConnectionRepository('user-a').delete((await BankConnection.findOne())!.id);
    provider.fetchAccounts.mockResolvedValue(
      accountSet({
        errors: [
          {
            scope: 'general',
            code: 'gen.api',
            message: 'Bad request',
            connectionId: null,
            accountId: null,
          },
        ],
      })
    );
    await expect(connect()).resolves.toMatchObject({
      connection: { status: 'NEEDS_ATTENTION', lastErrors: '["Bad request"]' },
    });
    expect(vi.mocked(logger.error).mock.calls.flat().join(' ')).toContain('gen.api');
    expect(vi.mocked(logger.error).mock.calls.flat().join(' ')).not.toContain(credential);
  });

  it('does not treat a store failure as a bank request failure', async () => {
    const spy = vi
      .spyOn(BankAccountRepository.prototype, 'create')
      .mockRejectedValue(new Error('disk'));
    await expect(connect()).rejects.toThrow('disk');
    expect(vi.mocked(logger.error).mock.calls.flat().join(' ')).not.toContain(credential);
    expect(vi.mocked(logger.error).mock.calls.flat().join(' ')).not.toContain('setup-token');
    const stored = await BankConnection.findOne();
    expect(stored?.status).toBe('ACTIVE');
    expect(stored?.lastErrors).toBeNull();
    await expect(BankAccount.count()).resolves.toBe(0);
    spy.mockRestore();
  });

  it('turns a unique live-connection race into CONFLICT', async () => {
    const spy = vi
      .spyOn(BankConnectionRepository.prototype, 'create')
      .mockRejectedValue({ name: 'SequelizeUniqueConstraintError' });
    await expect(codeOf(connect())).resolves.toBe('CONFLICT');
    spy.mockRestore();
  });

  it('rethrows a create failure that is not a unique race', async () => {
    const spy = vi.spyOn(BankConnectionRepository.prototype, 'create').mockRejectedValue(new Error('disk'));
    await expect(connect()).rejects.toThrow('disk');
    spy.mockRestore();
  });

  it('falls back to the created row when the reload misses it', async () => {
    const spy = vi.spyOn(BankConnectionRepository.prototype, 'find').mockResolvedValue(null);
    await expect(connect()).resolves.toMatchObject({ connection: { status: 'ACTIVE' } });
    spy.mockRestore();
  });

  it('maps accounts under the debit and credit rules', async () => {
    const connected = await connect();
    const checking = connected.accounts.find((account) => account.name.includes('Checking'))!;
    const unknown = connected.accounts.find((account) => account.name === 'Advantage Plus')!;
    const cardAccount = connected.accounts.find((account) => account.name.includes('Visa'))!;
    const debit = await Card.create({
      userId: 'user-a',
      bank: 'BofA',
      isDebit: true,
      currency: 'USD',
    });
    const credit = await Card.create({
      userId: 'user-a',
      bank: 'BofA',
      isDebit: false,
      currency: 'USD',
    });
    const tracked = await Card.create({
      userId: 'user-a',
      bank: 'Chase',
      isDebit: false,
      currency: 'USD',
      paymentMode: 'STATEMENT',
      balanceSince: '2026-01-01',
    });

    await expect(
      codeOf(service.updateAccount({ accountId: cardAccount.id, cardId: credit.id, importEnabled: true }))
    ).resolves.toBe('CARD_NOT_TRACKED');
    await expect(
      codeOf(service.updateAccount({ accountId: cardAccount.id, cardId: debit.id, importEnabled: true }))
    ).resolves.toBe('VALIDATION_ERROR');
    await expect(
      codeOf(service.updateAccount({ accountId: checking.id, cardId: tracked.id, importEnabled: true }))
    ).resolves.toBe('VALIDATION_ERROR');

    await connected.connection.update({
      syncedThrough: '2026-12-20',
      historyDeliveredFrom: '2026-12-01',
    });
    await expect(
      service.updateAccount({ accountId: checking.id, cardId: debit.id, importEnabled: true })
    ).resolves.toMatchObject({ cardId: debit.id, importEnabled: true });
    await expect(connected.connection.reload()).resolves.toMatchObject({
      syncedThrough: null,
      historyDeliveredFrom: null,
    });
    await expect(
      service.updateAccount({ accountId: cardAccount.id, cardId: tracked.id, importEnabled: false })
    ).resolves.toMatchObject({ cardId: tracked.id, importEnabled: false });
    await connected.connection.update({
      syncedThrough: '2026-12-18',
      historyDeliveredFrom: '2026-12-02',
    });
    await service.updateAccount({
      accountId: cardAccount.id,
      cardId: tracked.id,
      importEnabled: true,
    });
    await expect(connected.connection.reload()).resolves.toMatchObject({
      syncedThrough: null,
      historyDeliveredFrom: null,
    });
    const secondDebit = await Card.create({
      userId: 'user-a',
      bank: 'Other',
      isDebit: true,
      currency: 'USD',
    });
    await expect(
      service.updateAccount({ accountId: unknown.id, cardId: secondDebit.id, importEnabled: true })
    ).resolves.toMatchObject({ cardId: secondDebit.id });
    await expect(
      service.updateAccount({ accountId: checking.id, cardId: debit.id, importEnabled: true })
    ).resolves.toMatchObject({ cardId: debit.id });
    await expect(
      codeOf(service.updateAccount({ accountId: cardAccount.id, cardId: debit.id, importEnabled: true }))
    ).resolves.toBe('VALIDATION_ERROR');
  });

  it('rejects a missing, archived or non-USD card and a card already mapped', async () => {
    const connected = await connect();
    const checking = connected.accounts[0];
    const other = connected.accounts[1];
    const debit = await Card.create({ userId: 'user-a', bank: 'BofA', isDebit: true, currency: 'USD' });
    const archived = await Card.create({
      userId: 'user-a',
      bank: 'Old',
      isDebit: true,
      archivedAt: new Date(),
    });
    const pesos = await Card.create({
      userId: 'user-a',
      bank: 'BBVA',
      isDebit: true,
      currency: 'MXN',
    });

    await expect(
      codeOf(service.updateAccount({ accountId: checking.id, cardId: archived.id, importEnabled: true }))
    ).resolves.toBe('VALIDATION_ERROR');
    await expect(
      codeOf(
        service.updateAccount({
          accountId: checking.id,
          cardId: '00000000-0000-4000-8000-000000000000',
          importEnabled: true,
        })
      )
    ).resolves.toBe('NOT_FOUND');
    await expect(
      codeOf(service.updateAccount({ accountId: checking.id, cardId: pesos.id, importEnabled: true }))
    ).resolves.toBe('VALIDATION_ERROR');
    await service.updateAccount({ accountId: checking.id, cardId: debit.id, importEnabled: true });
    await expect(
      codeOf(service.updateAccount({ accountId: other.id, cardId: debit.id, importEnabled: true }))
    ).resolves.toBe('CONFLICT');
    await expect(
      service.updateAccount({ accountId: checking.id, cardId: null, importEnabled: false })
    ).resolves.toMatchObject({ cardId: null, importEnabled: false });
  });

  it('refuses mapping when there is no live connection or the account is missing', async () => {
    await expect(
      codeOf(
        service.updateAccount({
          accountId: '00000000-0000-4000-8000-000000000000',
          cardId: null,
          importEnabled: true,
        })
      )
    ).resolves.toBe('BANK_NOT_CONNECTED');
    await connect();
    await expect(
      codeOf(
        service.updateAccount({
          accountId: '00000000-0000-4000-8000-000000000000',
          importEnabled: true,
        })
      )
    ).resolves.toBe('NOT_FOUND');
  });

  it('reports NOT_FOUND when the account disappears during the update', async () => {
    const connected = await connect();
    const spy = vi.spyOn(BankAccountRepository.prototype, 'update').mockResolvedValue(null);
    await expect(
      codeOf(
        service.updateAccount({
          accountId: connected.accounts[0].id,
          cardId: null,
          importEnabled: true,
        })
      )
    ).resolves.toBe('NOT_FOUND');
    spy.mockRestore();
  });

  it('rejects mapping a leftover savings account', async () => {
    const connected = await connect();
    const savings = await BankAccount.create({
      userId: 'user-a',
      connectionId: connected.connection.id,
      providerAccountId: 'sav-1',
      name: 'AMEX Savings',
      currency: 'USD',
    });
    const debit = await Card.create({ userId: 'user-a', bank: 'BofA', isDebit: true });
    await expect(
      codeOf(service.updateAccount({ accountId: savings.id, cardId: debit.id, importEnabled: true }))
    ).resolves.toBe('VALIDATION_ERROR');
  });

  it('moves the import start and ignores earlier rows still in review', async () => {
    const connected = await connect();
    const account = connected.accounts[0];
    const review = await BankTransaction.create({
      userId: 'user-a',
      accountId: account.id,
      providerTransactionId: 'txn-1',
      amountCents: '-100',
      currency: 'USD',
      description: 'Coffee',
      normalizedDescription: 'coffee',
      postedOn: '2026-12-02',
      status: 'TO_REVIEW',
    });
    const later = await BankTransaction.create({
      userId: 'user-a',
      accountId: account.id,
      providerTransactionId: 'txn-2',
      amountCents: '-200',
      currency: 'USD',
      description: 'Tea',
      normalizedDescription: 'tea',
      postedOn: '2026-12-10',
      status: 'TO_REVIEW',
    });

    await connected.connection.update({
      syncedThrough: '2026-12-20',
      historyDeliveredFrom: '2026-12-01',
    });
    const earlier = await service.updateImportStart('2026-11-01');
    expect(earlier.connection.importStartDate).toBe('2026-11-01');
    expect(earlier.connection.syncedThrough).toBeNull();
    expect(earlier.connection.historyDeliveredFrom).toBeNull();
    await expect(review.reload()).resolves.toMatchObject({ status: 'TO_REVIEW' });

    const moved = await service.updateImportStart('2026-12-05');
    expect(moved.connection.importStartDate).toBe('2026-12-05');
    await expect(review.reload()).resolves.toMatchObject({ status: 'IGNORED' });
    await expect(later.reload()).resolves.toMatchObject({ status: 'TO_REVIEW' });
  });

  it('falls back when the import-start reload misses the row', async () => {
    await connect();
    const spy = vi.spyOn(BankConnectionRepository.prototype, 'update').mockResolvedValue(null);
    await expect(service.updateImportStart('2026-12-02')).resolves.toMatchObject({
      connection: { importStartDate: '2026-12-01' },
    });
    spy.mockRestore();
  });

  it('requires a live connection to change the import start', async () => {
    await expect(codeOf(service.updateImportStart('2026-12-01'))).resolves.toBe('BANK_NOT_CONNECTED');
  });

  it('disconnects by deleting the credential and accounts when nothing must stay', async () => {
    await connect();
    await expect(service.disconnect(false)).resolves.toBe(true);
    await expect(BankConnection.count()).resolves.toBe(0);
    await expect(BankAccount.count()).resolves.toBe(0);
    await expect(service.getConnection()).resolves.toBeNull();
  });

  it('keeps linked movements and deletes unreviewed rows when the flag is true', async () => {
    const connected = await connect();
    const account = connected.accounts[0];
    const debit = await Card.create({
      userId: 'user-a',
      bank: 'BofA',
      isDebit: true,
      currency: 'USD',
    });
    await service.updateAccount({ accountId: account.id, cardId: debit.id, importEnabled: true });
    const category = await Category.create({ name: 'Food' });
    const subcategory = await SubCategory.create({ name: 'Out', categoryId: category.id });
    const period = await Period.create({
      userId: '11111111-1111-4111-8111-111111111111',
      type: 'FORTNIGHTLY',
      startDate: new Date('2026-12-01T00:00:00Z'),
      endDate: new Date('2026-12-14T00:00:00Z'),
    });
    const expense = await Expense.create({
      userId: '11111111-1111-4111-8111-111111111111',
      subCategoryId: subcategory.id,
      periodId: period.id,
      concept: 'Lunch',
      total: 2,
      payBefore: new Date('2026-12-03T00:00:00Z'),
    });
    await BankTransaction.create({
      userId: 'user-a',
      accountId: account.id,
      providerTransactionId: 'txn-review',
      amountCents: '-100',
      currency: 'USD',
      description: 'Coffee',
      normalizedDescription: 'coffee',
      postedOn: '2026-12-02',
      status: 'TO_REVIEW',
    });
    const linked = await BankTransaction.create({
      userId: 'user-a',
      accountId: account.id,
      providerTransactionId: 'txn-linked',
      amountCents: '-200',
      currency: 'USD',
      description: 'Lunch',
      normalizedDescription: 'lunch',
      postedOn: '2026-12-03',
      status: 'LINKED',
      expenseId: expense.id,
    });

    await expect(service.disconnect(true)).resolves.toBe(true);
    await expect(BankConnection.count()).resolves.toBe(0);
    await expect(BankAccount.count()).resolves.toBe(0);
    await expect(service.getConnection()).resolves.toBeNull();
    await expect(Expense.findByPk(expense.id)).resolves.toMatchObject({ id: expense.id });
    await expect(linked.reload()).resolves.toMatchObject({
      status: 'LINKED',
      accountId: null,
      cardId: debit.id,
      expenseId: expense.id,
    });
    await expect(BankTransaction.count()).resolves.toBe(1);
  });

  it('keeps review rows with a null account when disconnect does not delete them', async () => {
    const connected = await connect();
    const review = await BankTransaction.create({
      userId: 'user-a',
      accountId: connected.accounts[0].id,
      providerTransactionId: 'txn-review',
      amountCents: '-100',
      currency: 'USD',
      description: 'Coffee',
      normalizedDescription: 'coffee',
      postedOn: '2026-12-02',
      status: 'TO_REVIEW',
    });
    await service.disconnect(false);
    await expect(review.reload()).resolves.toMatchObject({
      status: 'TO_REVIEW',
      accountId: null,
    });
    await expect(BankConnection.count()).resolves.toBe(0);
    await expect(BankAccount.count()).resolves.toBe(0);
    await expect(service.getConnection()).resolves.toBeNull();
  });

  it('rejects disconnect when nothing is connected', async () => {
    await expect(codeOf(service.disconnect(true))).resolves.toBe('BANK_NOT_CONNECTED');
  });
});
