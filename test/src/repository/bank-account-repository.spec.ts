import { Card } from '../../../src/models/card.js';
import { BankAccount } from '../../../src/models/bank-account.js';
import { BankAccountRepository } from '../../../src/repository/bank-account-repository.js';
import { BankConnectionRepository } from '../../../src/repository/bank-connection-repository.js';
import { useSqliteModels } from './sqlite-test-db.js';

const connections = new BankConnectionRepository('user-a');
const owner = new BankAccountRepository('user-a');
const stranger = new BankAccountRepository('user-b');

const sealed = {
  credentialCiphertext: 'cipher',
  credentialIv: 'iv',
  credentialAuthTag: 'tag',
  keyVersion: 1,
  importStartDate: '2026-12-01',
  status: 'ACTIVE' as const,
};

describe('BankAccountRepository', () => {
  useSqliteModels();

  const connect = () => connections.create(sealed);

  it('lists and finds accounts of the user by connection and provider id', async () => {
    const connection = await connect();
    const checking = await owner.create({
      connectionId: connection.id,
      providerAccountId: 'acct-1',
      name: 'Checking',
      currency: 'USD',
    });
    await owner.create({
      connectionId: connection.id,
      providerAccountId: 'acct-2',
      name: 'Card',
      currency: 'USD',
    });

    expect((await owner.listForConnection(connection.id)).map((row) => row.name)).toEqual(['Card', 'Checking']);
    await expect(owner.find(checking.id)).resolves.toMatchObject({ providerAccountId: 'acct-1' });
    await expect(owner.findByProviderAccountId(connection.id, 'acct-1')).resolves.toMatchObject({ id: checking.id });
    await expect(stranger.listForConnection(connection.id)).resolves.toEqual([]);
    await expect(stranger.find(checking.id)).resolves.toBeNull();
    await expect(stranger.findByProviderAccountId(connection.id, 'acct-1')).resolves.toBeNull();
  });

  it('maps a card and deletes accounts of a connection only for the owner', async () => {
    const connection = await connect();
    const card = await Card.create({ userId: 'user-a', bank: 'BofA', isDebit: true });
    const account = await owner.create({
      connectionId: connection.id,
      providerAccountId: 'acct-1',
      name: 'Checking',
      currency: 'USD',
    });

    await expect(stranger.update(account.id, { cardId: card.id })).resolves.toBeNull();
    await expect(
      owner.update(account.id, { cardId: card.id, importEnabled: false, balanceCents: '1250' })
    ).resolves.toMatchObject({ cardId: card.id, importEnabled: false, balanceCents: '1250' });
    await expect(owner.findByCardId(connection.id, card.id)).resolves.toMatchObject({ id: account.id });
    await expect(stranger.findByCardId(connection.id, card.id)).resolves.toBeNull();
    await expect(stranger.delete(account.id)).resolves.toBe(0);
    await expect(owner.delete(account.id)).resolves.toBe(1);
    await expect(stranger.deleteForConnection(connection.id)).resolves.toBe(0);
    await expect(owner.deleteForConnection(connection.id)).resolves.toBe(0);
    await expect(BankAccount.count()).resolves.toBe(0);
  });
});
