import { Category } from '../../../src/models/category.js';
import { Expense } from '../../../src/models/expense.js';
import { Period } from '../../../src/models/periods.js';
import { SubCategory } from '../../../src/models/sub-category.js';
import { BankTransaction } from '../../../src/models/bank-transaction.js';
import { Card } from '../../../src/models/card.js';
import { CardPayment } from '../../../src/models/card-payment.js';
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
    await owner.create({
      ...movement(account.id, 'txn-before', '2026-12-14'),
      pending: true,
    });
    await owner.create({
      ...movement(account.id, 'txn-on', '2026-12-15'),
      pending: true,
    });
    await owner.create(movement(account.id, 'txn-posted', '2026-12-16'));
    const other = await accounts.create({
      connectionId: (await connections.create({ ...sealed, status: 'REVOKED' })).id,
      providerAccountId: 'acct-2',
      name: 'Savings',
      currency: 'USD',
    });
    await owner.create({
      ...movement(other.id, 'txn-other', '2026-12-19'),
      pending: true,
    });
    expect((await owner.listPendingReview(account.id, '2026-12-15')).map((row) => row.providerTransactionId)).toEqual([
      'txn-on',
      'txn-3',
    ]);
    await expect(owner.listForAccounts([])).resolves.toEqual([]);
    await expect(owner.listForAccounts([account.id], ['TO_REVIEW'])).resolves.toEqual(
      expect.arrayContaining([expect.objectContaining({ providerTransactionId: 'txn-1' })])
    );
    await expect(stranger.listForAccounts([account.id])).resolves.toEqual([]);
    await expect(stranger.list()).resolves.toEqual([]);
    await expect(stranger.listForAccount(account.id)).resolves.toEqual([]);
    await expect(stranger.listPendingReview(account.id, '2026-12-01')).resolves.toEqual([]);
    expect(
      (await owner.listPendingReviewInWindow(account.id, '2026-12-15', '2026-12-21')).map(
        (row) => row.providerTransactionId
      )
    ).toEqual(['txn-on', 'txn-3']);
    await expect(stranger.listPendingReviewInWindow(account.id, '2026-12-01', '2026-12-31')).resolves.toEqual(
      []
    );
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

  it('clears sync-schema references on delete and keeps one live ledger link', async () => {
    const account = await setup();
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
      concept: 'Coffee',
      total: 12.5,
      payBefore: new Date('2026-12-15T00:00:00Z'),
    });
    const linked = await owner.create({
      ...movement(account.id, 'txn-link', '2026-12-15'),
      expenseId: expense.id,
      matchExpenseId: expense.id,
      suggestedCategoryId: category.id,
      suggestedSubcategoryId: subcategory.id,
      status: 'LINKED',
    });

    await expect(
      owner.create({ ...movement(account.id, 'txn-dup', '2026-12-16'), expenseId: expense.id })
    ).rejects.toThrow();

    await expense.destroy();
    await subcategory.destroy();
    await linked.reload();
    expect(linked.expenseId).toBeNull();
    expect(linked.matchExpenseId).toBeNull();
    expect(linked.suggestedSubcategoryId).toBeNull();
  });

  it('ignores earlier review rows and deletes by status only for the owner', async () => {
    const account = await setup();
    await owner.create(movement(account.id, 'txn-old', '2026-12-01'));
    await owner.create(movement(account.id, 'txn-new', '2026-12-20'));
    await owner.create({ ...movement(account.id, 'txn-linked', '2026-12-01'), status: 'LINKED' });

    await expect(owner.ignoreReviewBefore([], '2026-12-10')).resolves.toBe(0);
    await expect(stranger.ignoreReviewBefore([account.id], '2026-12-10')).resolves.toBe(0);
    await expect(owner.ignoreReviewBefore([account.id], '2026-12-10')).resolves.toBe(1);
    await expect(owner.findByProviderTransactionId(account.id, 'txn-old')).resolves.toMatchObject({
      status: 'IGNORED',
    });
    await expect(owner.countForAccount(account.id)).resolves.toBe(3);
    await expect(stranger.countForAccount(account.id)).resolves.toBe(0);
    await expect(owner.deleteForAccounts([], ['IGNORED'])).resolves.toBe(0);
    await expect(stranger.deleteForAccounts([account.id], ['IGNORED'])).resolves.toBe(0);
    await expect(owner.deleteForAccounts([account.id], ['IGNORED'])).resolves.toBe(1);
    await expect(owner.deleteForAccounts([account.id])).resolves.toBe(2);
    await expect(BankTransaction.count()).resolves.toBe(0);
  });

  it('copies a card onto movements that do not already have one', async () => {
    const account = await setup();
    const previous = await Card.create({ userId: 'user-a', bank: 'Old', isDebit: true });
    const next = await Card.create({ userId: 'user-a', bank: 'BofA', isDebit: true });
    const kept = await owner.create({
      ...movement(account.id, 'txn-kept', '2026-12-15'),
      status: 'LINKED',
    });
    const already = await owner.create({
      ...movement(account.id, 'txn-card', '2026-12-16'),
      status: 'LINKED',
    });
    await already.update({ cardId: previous.id });

    await expect(stranger.copyCardIdIfMissing(account.id, next.id)).resolves.toBe(0);
    await expect(owner.copyCardIdIfMissing(account.id, next.id)).resolves.toBe(1);
    await expect(kept.reload()).resolves.toMatchObject({ cardId: next.id });
    await expect(already.reload()).resolves.toMatchObject({ cardId: previous.id });
  });

  it('lists pair members and live links only for the owner', async () => {
    const account = await setup();
    const pairId = '00000000-0000-4000-8000-000000000021';
    const card = await Card.create({ userId: 'user-a', bank: 'Chase', isDebit: false });
    const payment = await CardPayment.create({
      userId: 'user-a',
      cardId: card.id,
      amount: '12.50',
      paidOn: '2026-12-15',
    });
    await owner.create({
      ...movement(account.id, 'txn-pair', '2026-12-15'),
      pairId,
      cardPaymentId: payment.id,
      status: 'LINKED',
    });
    await owner.create({
      ...movement(account.id, 'txn-open', '2026-12-16'),
    });
    await expect(owner.listByPairId(pairId)).resolves.toHaveLength(1);
    await expect(stranger.listByPairId(pairId)).resolves.toEqual([]);
    await expect(owner.listLiveLinks()).resolves.toEqual([
      expect.objectContaining({ providerTransactionId: 'txn-pair' }),
    ]);
    await expect(stranger.listLiveLinks()).resolves.toEqual([]);
  });

  it('ignores live links of the owner and lists linked card payments', async () => {
    const account = await setup();
    const card = await Card.create({ userId: 'user-a', bank: 'Chase', isDebit: false });
    const payment = await CardPayment.create({
      userId: 'user-a',
      cardId: card.id,
      amount: '12.50',
      paidOn: '2026-12-15',
    });
    const period = await Period.create({
      userId: 'user-a',
      type: 'FORTNIGHTLY',
      startDate: new Date('2026-12-01T00:00:00Z'),
      endDate: new Date('2026-12-14T00:00:00Z'),
    });
    const category = await Category.create({ name: 'Food' });
    const subcategory = await SubCategory.create({ name: 'Out', categoryId: category.id });
    const expense = await Expense.create({
      userId: 'user-a',
      cardId: card.id,
      subCategoryId: subcategory.id,
      periodId: period.id,
      concept: 'Coffee',
      total: 12.5,
      payBefore: new Date('2026-12-10T00:00:00Z'),
    });
    const linked = await owner.create({
      ...movement(account.id, 'txn-exp', '2026-12-10'),
      expenseId: expense.id,
      status: 'IMPORTED',
      confirmedAmountCents: '-1250',
    });
    await owner.create({
      ...movement(account.id, 'txn-pay', '2026-12-15'),
      cardPaymentId: payment.id,
      status: 'LINKED',
    });

    await expect(owner.findLiveByCardPaymentId(payment.id)).resolves.toMatchObject({
      providerTransactionId: 'txn-pay',
    });
    await expect(stranger.findLiveByCardPaymentId(payment.id)).resolves.toBeNull();
    await expect(owner.listLiveCardPaymentIds()).resolves.toEqual([payment.id]);
    await expect(owner.ignoreLiveLinks({})).resolves.toBe(0);
    await expect(stranger.ignoreLiveLinks({ expenseId: expense.id })).resolves.toBe(0);
    await expect(owner.ignoreLiveLinks({ expenseId: expense.id })).resolves.toBe(1);
    await expect(linked.reload()).resolves.toMatchObject({ status: 'IGNORED', expenseId: null });
    await expect(owner.update(linked.id, { status: 'TO_REVIEW' })).resolves.toMatchObject({
      status: 'TO_REVIEW',
    });
  });
});
