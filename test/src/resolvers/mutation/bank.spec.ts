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

vi.mock('../../../../src/logger.js', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));

const key = Buffer.alloc(32, 4).toString('base64');

const CONNECTION = `
  status importStartDate lastErrors
  accounts { id name currency cardId balance balanceAt importEnabled }
`;

describe('bank connection mutations', () => {
  useSqliteModels();

  const previous = {
    key: process.env.BANK_SECRET_KEY,
    allow: process.env.BANK_SYNC_ALLOW_REAL,
  };

  beforeEach(() => {
    process.env.BANK_SECRET_KEY = key;
    process.env.BANK_SYNC_ALLOW_REAL = 'true';
    provider.connect.mockResolvedValue({ credential: 'https://user:pass@bridge.simplefin.org/simplefin' });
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

  it('connects, maps, changes the start date and disconnects', async () => {
    const connected = await execute<{
      connectSimplefin: { accounts: { id: string; balance: string }[] };
    }>(
      `mutation Connect($token: String!, $start: String!) {
        connectSimplefin(setupToken: $token, importStartDate: $start) { ${CONNECTION} }
      }`,
      { token: 'setup-token', start: '2026-12-01' }
    );
    expect(connected.errors).toBeUndefined();
    expect(connected.data?.connectSimplefin.accounts[0].balance).toBe('$50.00');
    expect(JSON.stringify(connected.data)).not.toContain('bridge.simplefin.org');

    const accountId = connected.data!.connectSimplefin.accounts[0].id;
    const debit = await Card.create({ userId, bank: 'BofA', isDebit: true, currency: 'USD' });
    const mapped = await execute(
      `mutation Map($input: UpdateBankAccountInput!) {
        updateBankAccount(input: $input) { cardId importEnabled }
      }`,
      { input: { accountId, cardId: debit.id, importEnabled: true } }
    );
    expect(mapped.data?.updateBankAccount).toEqual({ cardId: debit.id, importEnabled: true });

    const moved = await execute(
      'mutation Start($start: String!) { updateBankImportStart(importStartDate: $start) { importStartDate } }',
      { start: '2026-11-15' }
    );
    expect(moved.data?.updateBankImportStart).toEqual({ importStartDate: '2026-11-15' });

    const disconnected = await execute(
      'mutation { disconnectBank(deleteUnreviewed: true) }'
    );
    expect(disconnected.data?.disconnectBank).toBe(true);

    const current = await execute('query { bankConnection { status } }');
    expect(current.data?.bankConnection).toBeNull();
  });

  it('returns BANK_SYNC_UNAVAILABLE when real calls are not allowed', async () => {
    delete process.env.BANK_SYNC_ALLOW_REAL;
    const result = await execute(
      'mutation { connectSimplefin(setupToken: "setup-token", importStartDate: "2026-12-01") { status } }'
    );
    expect(result.errors?.[0].extensions?.code).toBe('BANK_SYNC_UNAVAILABLE');
  });
});
