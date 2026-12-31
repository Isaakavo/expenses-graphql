import { BankAccount } from '../../../../src/models/bank-account.js';
import { BankConnection } from '../../../../src/models/bank-connection.js';
import { useSqliteModels } from '../../repository/sqlite-test-db.js';
import { execute, userId } from '../graphql-test-server.js';

vi.mock('../../../../src/logger.js', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));

describe('bankConnection query', () => {
  useSqliteModels();

  it('returns null when the user has not connected a bank', async () => {
    const result = await execute('query { bankConnection { status } }');
    expect(result.errors).toBeUndefined();
    expect(result.data?.bankConnection).toBeNull();
  });

  it('returns the connected bank and its accounts', async () => {
    const connection = await BankConnection.create({
      userId,
      credentialCiphertext: 'cipher',
      credentialIv: 'iv',
      credentialAuthTag: 'tag',
      keyVersion: 1,
      importStartDate: '2026-12-01',
      status: 'ACTIVE',
    });
    await BankAccount.create({
      userId,
      connectionId: connection.id,
      providerAccountId: 'chk-1',
      name: 'Adv Plus Checking',
      currency: 'USD',
      balanceCents: '5000',
      importEnabled: true,
    });

    const result = await execute<{
      bankConnection: {
        status: string;
        importStartDate: string;
        accounts: { name: string; balance: string | null }[];
      };
    }>('query { bankConnection { status importStartDate accounts { name balance } } }');

    expect(result.errors).toBeUndefined();
    expect(result.data?.bankConnection).toEqual({
      status: 'ACTIVE',
      importStartDate: '2026-12-01',
      accounts: [{ name: 'Adv Plus Checking', balance: '$50.00' }],
    });
    expect(JSON.stringify(result.data)).not.toContain('cipher');
  });
});
