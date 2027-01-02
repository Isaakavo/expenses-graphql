import { readFileSync } from 'fs';
import { buildSchema, graphql } from 'graphql';
import { adaptBankTransaction } from '../../../../src/adapters/bank-adapter.js';
import { BankAccount } from '../../../../src/models/bank-account.js';
import { BankConnection } from '../../../../src/models/bank-connection.js';
import { BankTransaction } from '../../../../src/models/bank-transaction.js';
import { Card } from '../../../../src/models/card.js';
import { Period } from '../../../../src/models/periods.js';
import { useSqliteModels } from '../../repository/sqlite-test-db.js';
import { execute, userId } from '../graphql-test-server.js';

vi.mock('../../../../src/logger.js', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));

describe('bank inbox queries', () => {
  useSqliteModels();

  it('returns an empty inbox when the user has not connected a bank', async () => {
    const result = await execute<{ bankInbox: unknown[]; bankInboxCount: number }>(
      'query { bankInbox { id } bankInboxCount }'
    );
    expect(result.errors).toBeUndefined();
    expect(result.data).toEqual({ bankInbox: [], bankInboxCount: 0 });
  });

  it('returns review rows with formatted amounts and a period label', async () => {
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
    await Period.create({
      userId,
      type: 'FORTNIGHTLY',
      startDate: new Date('2026-12-01T00:00:00Z'),
      endDate: new Date('2026-12-14T00:00:00Z'),
    });
    await BankTransaction.create({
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

    const result = await execute<{
      bankInbox: {
        amount: string;
        suggestedKind: string;
        periodLabel: string;
        accountId: string;
        cardId: string;
      }[];
      bankInboxCount: number;
    }>(
      'query { bankInbox { amount suggestedKind periodLabel accountId cardId } bankInboxCount }'
    );

    expect(result.errors).toBeUndefined();
    expect(result.data?.bankInboxCount).toBe(1);
    expect(result.data?.bankInbox).toEqual([
      {
        amount: '-$12.50',
        suggestedKind: 'EXPENSE',
        periodLabel: '2026-12-01 - 2026-12-14',
        accountId: account.id,
        cardId: debit.id,
      },
    ]);
  });

  it('reads one row of any status by id and rejects an unknown id', async () => {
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
    const ignored = await BankTransaction.create({
      userId,
      accountId: account.id,
      cardId: debit.id,
      providerTransactionId: 'txn-1',
      amountCents: '-1250',
      currency: 'USD',
      description: 'Coffee Shop',
      normalizedDescription: 'coffee shop',
      postedOn: '2026-12-10',
      status: 'IGNORED',
    });
    const query = 'query ($id: ID!) { bankTransaction(id: $id) { id status suggestedKind } }';

    const found = await execute<{ bankTransaction: { id: string; status: string } }>(query, { id: ignored.id });
    const missing = await execute(query, { id: '00000000-0000-0000-0000-000000000000' });

    expect(found.errors).toBeUndefined();
    expect(found.data?.bankTransaction).toEqual({ id: ignored.id, status: 'IGNORED', suggestedKind: 'EXPENSE' });
    expect(missing.errors?.[0].extensions?.code).toBe('BANK_TRANSACTION_NOT_FOUND');
  });

  it('serializes a kept row whose account and card ids are null', async () => {
    const schema = buildSchema(
      readFileSync(new URL('../../../../schema.graphql', import.meta.url), 'utf8')
    );
    const kept = adaptBankTransaction({
      id: 'kept-1',
      accountId: null,
      cardId: null,
      amountCents: '-400',
      currency: 'USD',
      description: 'Kept',
      postedOn: '2026-12-10',
      pending: false,
      status: 'LINKED',
      suggestedKind: 'EXPENSE',
      suggestedCategoryId: null,
      suggestedSubcategoryId: null,
      pairId: null,
      pairedTransactionId: null,
      matchExpenseId: null,
      matchCardPaymentId: null,
      matchIncomeId: null,
      periodId: null,
      periodLabel: '',
      periodWillBeCreated: false,
      startsBeforeFirstPeriod: false,
      badge: null,
    });
    const result = await graphql({
      schema,
      source: 'query { bankInbox { id accountId cardId } }',
      rootValue: {
        bankInbox: () => [kept],
        bankInboxCount: () => 0,
      },
    });

    expect(result.errors).toBeUndefined();
    expect(result.data?.bankInbox).toEqual([
      { id: 'kept-1', accountId: null, cardId: null },
    ]);
  });
});
