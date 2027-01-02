import { Sequelize } from 'sequelize';
import { BankAccount } from '../../../../src/models/bank-account.js';
import { BankConnection } from '../../../../src/models/bank-connection.js';
import { BankTransaction } from '../../../../src/models/bank-transaction.js';
import { Card } from '../../../../src/models/card.js';
import { Category } from '../../../../src/models/category.js';
import { Expense } from '../../../../src/models/expense.js';
import { Period } from '../../../../src/models/periods.js';
import { SubCategory } from '../../../../src/models/sub-category.js';
import { BankInboxService } from '../../../../src/service/bank-inbox-service.js';
import { useSqliteModels } from '../../repository/sqlite-test-db.js';
import { execute, userId } from '../graphql-test-server.js';

vi.mock('../../../../src/logger.js', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));

describe('bank match mutations', () => {
  const db = useSqliteModels();

  it('confirms, dismisses and unlinks a suggested expense', async () => {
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
    const period = await Period.create({
      userId,
      type: 'FORTNIGHTLY',
      startDate: new Date('2026-12-01T00:00:00Z'),
      endDate: new Date('2026-12-14T00:00:00Z'),
    });
    const category = await Category.create({ name: 'Food' });
    const subcategory = await SubCategory.create({ name: 'Out', categoryId: category.id });
    const expense = await Expense.create({
      userId,
      cardId: debit.id,
      subCategoryId: subcategory.id,
      periodId: period.id,
      concept: 'Coffee Shop',
      total: 12.5,
      payBefore: new Date('2026-12-10T00:00:00Z'),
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

    await new BankInboxService(userId, db() as Sequelize).persistSuggestions();
    const inbox = await execute<{ bankInbox: { matchExpenseId: string | null }[] }>(
      'query { bankInbox { matchExpenseId } }'
    );
    expect(inbox.errors).toBeUndefined();
    expect(inbox.data?.bankInbox[0].matchExpenseId).toBe(expense.id);

    const dismissed = await execute<{ dismissBankMatch: { matchExpenseId: string | null } }>(
      `mutation { dismissBankMatch(bankTransactionId: "${transaction.id}") { matchExpenseId } }`
    );
    expect(dismissed.errors).toBeUndefined();
    expect(dismissed.data?.dismissBankMatch.matchExpenseId).toBeNull();

    await transaction.reload();
    await transaction.update({ dismissedMatches: [], matchExpenseId: expense.id });
    const confirmed = await execute<{ confirmBankMatch: { status: string } }>(
      `mutation { confirmBankMatch(bankTransactionId: "${transaction.id}", expenseId: "${expense.id}") { status } }`
    );
    expect(confirmed.errors).toBeUndefined();
    expect(confirmed.data?.confirmBankMatch.status).toBe('LINKED');

    const unlinked = await execute<{ unlinkBankTransaction: { status: string } }>(
      `mutation { unlinkBankTransaction(bankTransactionId: "${transaction.id}") { status } }`
    );
    expect(unlinked.errors).toBeUndefined();
    expect(unlinked.data?.unlinkBankTransaction.status).toBe('TO_REVIEW');
  });
});
