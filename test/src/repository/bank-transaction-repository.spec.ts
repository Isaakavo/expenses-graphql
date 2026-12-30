import { BankTransaction } from '../../../src/models/bank-transaction.js';
import { BankAccountRepository } from '../../../src/repository/bank-account-repository.js';
import { BankConnectionRepository } from '../../../src/repository/bank-connection-repository.js';
import { BankTransactionRepository } from '../../../src/repository/bank-transaction-repository.js';
import { useSqliteModels } from './sqlite-test-db.js';

const connections = new BankConnectionRepository('user-a');
const accounts = new BankAccountRepository('user-a');
const owner = new BankTransactionRepository('user-a');
const stranger = new BankTransactionRepository('user-b');

const sealed = {
  credentialCiphertext: 'cipher',
  credentialIv: 'iv',
  credentialAuthTag: 'tag',
  keyVersion: 1,
  importStartDate: '2026-12-01',
  status: 'ACTIVE' as const,
};

describe('BankTransactionRepository', () => {
  useSqliteModels();

  const setup = async () => {
    const connection = await connections.create(sealed);
    const account = await accounts.create({
      connectionId: connection.id,
      providerAccountId: 'acct-1',
      name: 'Checking',
      currency: 'USD',
    });
    return account;
  };

  const movement = (accountId: string, providerTransactionId: string, postedOn: string | null) => ({
    accountId,
    providerTransactionId,
    amountCents: '-1250',
    currency: 'USD',
    description: 'Coffee',
    normalizedDescription: 'coffee',
    postedOn,
    status: 'TO_REVIEW' as const,
  });

  it('finds movements of the user by id and provider id', async () => {
    const account = await setup();
    const created = await owner.create(movement(account.id, 'txn-1', '2026-12-15'));

    await expect(owner.find(created.id)).resolves.toMatchObject({ providerTransactionId: 'txn-1' });
    await expect(owner.findByProviderTransactionId(account.id, 'txn-1')).resolves.toMatchObject({ id: created.id });
    await expect(stranger.find(created.id)).resolves.toBeNull();
    await expect(stranger.findByProviderTransactionId(account.id, 'txn-1')).resolves.toBeNull();
  });

  it('lists movements with an optional status and pending rows for an account', async () => {
    const account = await setup();
    await owner.create(movement(account.id, 'txn-1', '2026-12-10'));
    await owner.create({
      ...movement(account.id, 'txn-2', '2026-12-20'),
      pending: true,
      status: 'NEEDS_DATE',
      postedOn: null,
    });
    await owner.create({
      ...movement(account.id, 'txn-3', '2026-12-18'),
      pending: true,
    });

    expect((await owner.list()).map((row) => row.providerTransactionId)).toEqual(['txn-3', 'txn-1', 'txn-2']);
    expect((await owner.list('TO_REVIEW')).map((row) => row.providerTransactionId)).toEqual(['txn-3', 'txn-1']);
    expect((await owner.listForAccount(account.id)).map((row) => row.providerTransactionId)).toEqual([
      'txn-3',
      'txn-1',
      'txn-2',
    ]);
    expect((await owner.listPendingReview(account.id, '2026-12-15')).map((row) => row.providerTransactionId)).toEqual([
      'txn-3',
    ]);
    await expect(stranger.list()).resolves.toEqual([]);
    await expect(stranger.listForAccount(account.id)).resolves.toEqual([]);
    await expect(stranger.listPendingReview(account.id, '2026-12-01')).resolves.toEqual([]);
  });

  it('updates and deletes a movement only for its owner', async () => {
    const account = await setup();
    const created = await owner.create(movement(account.id, 'txn-1', '2026-12-15'));

    await expect(stranger.update(created.id, { status: 'IGNORED' })).resolves.toBeNull();
    await expect(owner.update(created.id, { status: 'IGNORED', pending: false })).resolves.toMatchObject({
      status: 'IGNORED',
    });
    await expect(stranger.delete(created.id)).resolves.toBe(0);
    await expect(owner.delete(created.id)).resolves.toBe(1);
    await expect(BankTransaction.count()).resolves.toBe(0);
  });
});
