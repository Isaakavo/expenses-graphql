import { BankAccount } from '../../../../src/models/bank-account.js';
import { BankConnection } from '../../../../src/models/bank-connection.js';
import { BankTransaction } from '../../../../src/models/bank-transaction.js';
import { Card } from '../../../../src/models/card.js';
import { useSqliteModels } from '../../repository/sqlite-test-db.js';
import { execute, userId } from '../graphql-test-server.js';

vi.mock('../../../../src/logger.js', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));

describe('bank inbox mutations', () => {
  useSqliteModels();

  const setup = async () => {
    const debit = await Card.create({ userId, bank: 'BofA', isDebit: true });
    const connection = await BankConnection.create({
      userId,
      credentialCiphertext: 'cipher',
      credentialIv: 'iv',
      credentialAuthTag: 'tag',
      keyVersion: 1,
      importStartDate: '2026-12-01',
      status: 'ACTIVE',
    });
    const account = await BankAccount.create({
      userId,
      connectionId: connection.id,
      providerAccountId: 'chk-1',
      name: 'Checking',
      currency: 'USD',
      cardId: debit.id,
      importEnabled: true,
    });
    const transaction = await BankTransaction.create({
      userId,
      accountId: account.id,
      cardId: debit.id,
      providerTransactionId: 'txn-1',
      amountCents: '-1250',
      currency: 'USD',
      description: 'Coffee Shop',
      normalizedDescription: 'coffee shop',
      postedOn: '2026-12-10',
      status: 'TO_REVIEW',
    });
    return transaction;
  };

  it('ignores and restores a review row', async () => {
    const transaction = await setup();
    const ignored = await execute<{ ignoreBankTransaction: { status: string } }>(
      `mutation { ignoreBankTransaction(bankTransactionId: "${transaction.id}") { status } }`
    );
    expect(ignored.errors).toBeUndefined();
    expect(ignored.data?.ignoreBankTransaction.status).toBe('IGNORED');

    const restored = await execute<{ restoreBankTransaction: { status: string } }>(
      `mutation { restoreBankTransaction(bankTransactionId: "${transaction.id}") { status } }`
    );
    expect(restored.errors).toBeUndefined();
    expect(restored.data?.restoreBankTransaction.status).toBe('TO_REVIEW');
    await expect(transaction.reload()).resolves.toMatchObject({
      status: 'TO_REVIEW',
      suggestedKind: 'EXPENSE',
    });
  });
});
