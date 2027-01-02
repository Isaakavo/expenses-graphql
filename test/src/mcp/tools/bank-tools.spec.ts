import { BankAccount } from '../../../../src/models/bank-account.js';
import { BankConnection } from '../../../../src/models/bank-connection.js';
import { BankTransaction } from '../../../../src/models/bank-transaction.js';
import { Card } from '../../../../src/models/card.js';
import { registerBankTools } from '../../../../src/mcp/tools/bank-tools.js';
import { useSqliteModels } from '../../repository/sqlite-test-db.js';
import { connectTools, resultJson, resultText } from '../mcp-test-client.js';

vi.mock('../../../../src/logger.js', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));
vi.mock('../../../../src/database/client.js', () => ({ sequelizeClient: {} }));

const userId = 'user-1';

describe('bank MCP tools', () => {
  useSqliteModels();

  it('reads a missing connection, an empty inbox count and an empty review list', async () => {
    const client = await connectTools((server) => registerBankTools(server, userId));

    expect(resultJson(await client.callTool({ name: 'get-bank-connection' }))).toBeNull();
    expect(resultJson(await client.callTool({ name: 'bank-inbox-count' }))).toEqual({ count: 0 });
    expect(resultJson(await client.callTool({ name: 'list-bank-inbox' }))).toEqual([]);
  });

  it('returns the live connection status', async () => {
    await BankConnection.create({
      userId,
      credentialCiphertext: 'cipher',
      credentialIv: 'iv',
      credentialAuthTag: 'tag',
      keyVersion: 1,
      importStartDate: '2026-12-01',
      status: 'ACTIVE',
    });
    const client = await connectTools((server) => registerBankTools(server, userId));

    expect(resultJson(await client.callTool({ name: 'get-bank-connection' }))).toMatchObject({
      status: 'ACTIVE',
      importStartDate: '2026-12-01',
    });
  });

  it('returns an error response when a read fails', async () => {
    const client = await connectTools((server) => registerBankTools(server, userId));
    const findCurrent = vi
      .spyOn(BankConnection, 'findOne')
      .mockRejectedValue(new Error('connection lost'));

    const result = await client.callTool({ name: 'get-bank-connection' });

    expect(result.isError).toBe(true);
    expect(resultText(result)).toBe('Error: connection lost');
    findCurrent.mockRestore();
  });

  it('leaves bank rows unchanged when the inbox tools read review rows', async () => {
    const debit = await Card.create({ userId, bank: 'BofA', isDebit: true });
    const credit = await Card.create({ userId, bank: 'Chase', isDebit: false });
    const connection = await BankConnection.create({
      userId,
      credentialCiphertext: 'cipher',
      credentialIv: 'iv',
      credentialAuthTag: 'tag',
      keyVersion: 1,
      importStartDate: '2026-12-01',
      status: 'ACTIVE',
    });
    const checking = await BankAccount.create({
      userId,
      connectionId: connection.id,
      providerAccountId: 'chk-1',
      name: 'Checking',
      currency: 'USD',
      cardId: debit.id,
      importEnabled: true,
    });
    const cardAccount = await BankAccount.create({
      userId,
      connectionId: connection.id,
      providerAccountId: 'cc-1',
      name: 'Card',
      currency: 'USD',
      cardId: credit.id,
      importEnabled: true,
    });
    await BankTransaction.create({
      userId,
      accountId: checking.id,
      cardId: debit.id,
      providerTransactionId: 'pay-d',
      amountCents: '-2500',
      currency: 'USD',
      description: 'Chase payment',
      normalizedDescription: 'chase payment',
      postedOn: '2026-12-10',
      status: 'TO_REVIEW',
    });
    await BankTransaction.create({
      userId,
      accountId: cardAccount.id,
      cardId: credit.id,
      providerTransactionId: 'pay-c',
      amountCents: '2500',
      currency: 'USD',
      description: 'Payment thank you',
      normalizedDescription: 'payment thank you',
      postedOn: '2026-12-11',
      status: 'TO_REVIEW',
    });
    await BankTransaction.create({
      userId: 'user-2',
      accountId: checking.id,
      cardId: debit.id,
      providerTransactionId: 'other-1',
      amountCents: '-100',
      currency: 'USD',
      description: 'Other',
      normalizedDescription: 'other',
      postedOn: '2026-12-10',
      status: 'TO_REVIEW',
    });
    const client = await connectTools((server) => registerBankTools(server, userId));

    expect(resultJson(await client.callTool({ name: 'bank-inbox-count' }))).toEqual({ count: 2 });
    expect(resultJson(await client.callTool({ name: 'list-bank-inbox' }))).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ description: 'Chase payment', pairId: null }),
      ])
    );
    await expect(BankTransaction.findOne({ where: { providerTransactionId: 'pay-d' } })).resolves.toMatchObject(
      { suggestedKind: null, pairId: null, status: 'TO_REVIEW' }
    );
    await expect(BankTransaction.findOne({ where: { providerTransactionId: 'pay-c' } })).resolves.toMatchObject(
      { suggestedKind: null, pairId: null, status: 'TO_REVIEW' }
    );
  });

  it('returns an error response when the inbox count or list fails', async () => {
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
    await BankAccount.create({
      userId,
      connectionId: connection.id,
      providerAccountId: 'chk-1',
      name: 'Checking',
      currency: 'USD',
      cardId: debit.id,
      importEnabled: true,
    });
    const client = await connectTools((server) => registerBankTools(server, userId));
    const findAll = vi.spyOn(BankTransaction, 'findAll').mockRejectedValue(new Error('inbox down'));

    const count = await client.callTool({ name: 'bank-inbox-count' });
    const list = await client.callTool({ name: 'list-bank-inbox' });

    expect(resultText(count)).toBe('Error: inbox down');
    expect(resultText(list)).toBe('Error: inbox down');
    findAll.mockRestore();
  });
});
