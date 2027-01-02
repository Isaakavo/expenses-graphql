import { GraphQLError } from 'graphql';
import { Sequelize } from 'sequelize';
import { BankAccount } from '../../../src/models/bank-account.js';
import { BankConnection } from '../../../src/models/bank-connection.js';
import { BankTransaction } from '../../../src/models/bank-transaction.js';
import { Card } from '../../../src/models/card.js';
import { CardPayment } from '../../../src/models/card-payment.js';
import { Category } from '../../../src/models/category.js';
import { Expense } from '../../../src/models/expense.js';
import { Income } from '../../../src/models/income.js';
import { Period } from '../../../src/models/periods.js';
import { SubCategory } from '../../../src/models/sub-category.js';
import { BankTransactionRepository } from '../../../src/repository/bank-transaction-repository.js';
import { BankInboxService } from '../../../src/service/bank-inbox-service.js';
import { useSqliteModels } from '../repository/sqlite-test-db.js';

vi.mock('../../../src/logger.js', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));

const userId = 'user-a';

const codeOf = async (work: Promise<unknown>): Promise<string | undefined> => {
  try {
    await work;
    return undefined;
  } catch (error) {
    return error instanceof GraphQLError ? String(error.extensions.code) : 'thrown';
  }
};

describe('BankInboxService matching', () => {
  const db = useSqliteModels();
  const service = () => new BankInboxService(userId, db() as Sequelize);

  const connect = async () => {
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
      name: 'Adv Plus Checking',
      currency: 'USD',
      cardId: debit.id,
      importEnabled: true,
    });
    const cardAccount = await BankAccount.create({
      userId,
      connectionId: connection.id,
      providerAccountId: 'cc-1',
      name: 'Freedom Unlimited',
      currency: 'USD',
      cardId: credit.id,
      importEnabled: true,
    });
    const period = await Period.create({
      userId,
      type: 'FORTNIGHTLY',
      startDate: new Date('2026-12-01T00:00:00Z'),
      endDate: new Date('2026-12-14T00:00:00Z'),
    });
    const category = await Category.create({ name: 'Food', key: 'FOOD' });
    const subcategory = await SubCategory.create({ name: 'Out', categoryId: category.id });
    const savings = await Category.create({ name: 'Savings', key: 'SAVINGS' });
    const savingsSub = await SubCategory.create({ name: 'Fund', categoryId: savings.id });
    return { debit, credit, checking, cardAccount, period, category, subcategory, savingsSub };
  };

  const row = (
    accountId: string,
    cardId: string,
    providerTransactionId: string,
    amountCents: string,
    description: string,
    postedOn: string | null,
    status: BankTransaction['status'] = postedOn == null ? 'NEEDS_DATE' : 'TO_REVIEW'
  ) =>
    BankTransaction.create({
      userId,
      accountId,
      cardId,
      providerTransactionId,
      amountCents,
      currency: 'USD',
      description,
      normalizedDescription: description.toLowerCase(),
      postedOn,
      status,
    });

  const expense = (
    cardId: string,
    periodId: string,
    subcategoryId: string,
    total: number,
    payBefore: string,
    extras: { originalTotal?: string; recurrenceId?: string } = {}
  ) =>
    Expense.create({
      userId,
      cardId,
      subCategoryId: subcategoryId,
      periodId,
      concept: 'Coffee Shop',
      total,
      payBefore: new Date(`${payBefore}T00:00:00Z`),
      originalTotal: extras.originalTotal ?? null,
      originalCurrency: extras.originalTotal == null ? null : 'USD',
      recurrenceId: extras.recurrenceId ?? null,
    });

  it('suggests and stores an expense match, including original total and a series row', async () => {
    const { debit, checking, period, subcategory } = await connect();
    await db().query('PRAGMA foreign_keys = OFF');
    const recorded = await expense(debit.id, period.id, subcategory.id, 20, '2026-12-10', {
      originalTotal: '12.50',
      recurrenceId: '00000000-0000-4000-8000-000000000031',
    });
    await row(checking.id, debit.id, 'exp-1', '-1250', 'Coffee Shop', '2026-12-10');

    await service().persistSuggestions();
    await expect(service().list()).resolves.toEqual([
      expect.objectContaining({ matchExpenseId: recorded.id, status: 'TO_REVIEW' }),
    ]);
    await expect(BankTransaction.findOne({ where: { providerTransactionId: 'exp-1' } })).resolves.toMatchObject(
      { matchExpenseId: recorded.id, expenseId: null }
    );
  });

  it('suggests payroll, a refund, a savings expense and a recorded card payment', async () => {
    const { debit, credit, checking, cardAccount, period, subcategory, savingsSub } = await connect();
    await db().query('PRAGMA foreign_keys = OFF');
    await Income.create({
      userId,
      total: 1000,
      currency: 'USD',
      paymentDate: new Date('2026-12-01T00:00:00Z'),
      periodId: period.id,
    });
    const income = await Income.create({
      userId,
      total: 900,
      currency: 'USD',
      paymentDate: new Date('2026-12-12T00:00:00Z'),
      periodId: period.id,
    });
    const refunded = await expense(credit.id, period.id, subcategory.id, 40, '2026-12-08');
    const saved = await expense(debit.id, period.id, savingsSub.id, 50, '2026-12-10');
    const payment = await CardPayment.create({
      userId,
      cardId: credit.id,
      amount: '25.00',
      paidOn: '2026-12-11',
    });
    await row(checking.id, debit.id, 'pay-d', '-2500', 'Chase payment', '2026-12-10');
    await row(cardAccount.id, credit.id, 'pay-c', '2500', 'Payment thank you', '2026-12-11');
    await row(checking.id, debit.id, 'inc-1', '400000', 'ACME PAYROLL', '2026-12-10');
    await row(cardAccount.id, credit.id, 'ref-1', '800', 'Store credit', '2026-12-10');
    await row(checking.id, debit.id, 'sav-1', '-5000', 'Transfer to savings', '2026-12-10');

    await service().persistSuggestions();
    const inbox = await service().list();
    expect(inbox.find((item) => item.description === 'ACME PAYROLL')?.matchIncomeId).toBe(income.id);
    expect(inbox.find((item) => item.description === 'Store credit')?.matchExpenseId).toBe(refunded.id);
    expect(inbox.find((item) => item.description === 'Transfer to savings')?.matchExpenseId).toBe(saved.id);
    expect(inbox.find((item) => item.description === 'Chase payment')?.matchCardPaymentId).toBe(payment.id);
    expect(inbox.find((item) => item.description === 'Payment thank you')?.matchCardPaymentId).toBe(
      payment.id
    );
  });

  it('confirms an expense match without creating another expense', async () => {
    const { debit, checking, period, subcategory } = await connect();
    await db().query('PRAGMA foreign_keys = OFF');
    const recorded = await expense(debit.id, period.id, subcategory.id, 12.5, '2026-12-09');
    const bank = await row(checking.id, debit.id, 'exp-1', '-1250', 'Coffee Shop', '2026-12-10');

    await expect(service().confirmMatch(bank.id, recorded.id, null)).resolves.toMatchObject({
      status: 'LINKED',
      matchExpenseId: null,
    });
    await expect(Expense.count()).resolves.toBe(1);
    await expect(bank.reload()).resolves.toMatchObject({
      status: 'LINKED',
      expenseId: recorded.id,
      matchExpenseId: null,
    });
  });

  it('confirms a complete card-payment pair and rejects a lone side', async () => {
    const { debit, credit, checking, cardAccount } = await connect();
    const payment = await CardPayment.create({
      userId,
      cardId: credit.id,
      amount: '25.00',
      paidOn: '2026-12-10',
    });
    const debitRow = await row(checking.id, debit.id, 'pay-d', '-2500', 'Chase payment', '2026-12-10');
    await row(cardAccount.id, credit.id, 'pay-c', '2500', 'Payment thank you', '2026-12-10');
    const lone = await row(checking.id, debit.id, 'solo-d', '-1800', 'Card payment', '2026-12-12');
    await service().persistSuggestions();

    await expect(service().confirmMatch(debitRow.id, null, payment.id)).resolves.toMatchObject({
      status: 'LINKED',
    });
    await expect(
      BankTransaction.findAll({ where: { cardPaymentId: payment.id } })
    ).resolves.toHaveLength(2);
    await expect(codeOf(service().confirmMatch(lone.id, null, payment.id))).resolves.toBe(
      'VALIDATION_ERROR'
    );
  });

  it('dismisses the current suggestion and offers the next candidate', async () => {
    const { debit, checking, period, subcategory } = await connect();
    await db().query('PRAGMA foreign_keys = OFF');
    const first = await expense(debit.id, period.id, subcategory.id, 12.5, '2026-12-10');
    const second = await expense(debit.id, period.id, subcategory.id, 12.5, '2026-12-11');
    const bank = await row(checking.id, debit.id, 'exp-1', '-1250', 'Coffee Shop', '2026-12-10');
    await service().persistSuggestions();
    await bank.reload();
    const suggested = bank.matchExpenseId;
    const other = suggested === first.id ? second.id : first.id;

    await expect(service().dismissMatch(bank.id)).resolves.toMatchObject({ matchExpenseId: other });
    await expect(service().dismissMatch(bank.id)).resolves.toMatchObject({ matchExpenseId: null });
    await expect(codeOf(service().dismissMatch(bank.id))).resolves.toBe('VALIDATION_ERROR');
    await expect(service().list()).resolves.toEqual([
      expect.objectContaining({ matchExpenseId: null }),
    ]);
  });

  it('unlinks a confirmed row and a linked pair without deleting the records', async () => {
    const { debit, credit, checking, cardAccount, period, subcategory } = await connect();
    await db().query('PRAGMA foreign_keys = OFF');
    const recorded = await expense(debit.id, period.id, subcategory.id, 12.5, '2026-12-10');
    const bank = await row(checking.id, debit.id, 'exp-1', '-1250', 'Coffee Shop', '2026-12-10');
    await service().confirmMatch(bank.id, recorded.id, null);
    await expect(service().unlink(bank.id)).resolves.toMatchObject({
      status: 'TO_REVIEW',
      matchExpenseId: recorded.id,
    });
    await expect(Expense.count()).resolves.toBe(1);

    const payment = await CardPayment.create({
      userId,
      cardId: credit.id,
      amount: '25.00',
      paidOn: '2026-12-10',
    });
    const debitRow = await row(checking.id, debit.id, 'pay-d', '-2500', 'Chase payment', '2026-12-10');
    await row(cardAccount.id, credit.id, 'pay-c', '2500', 'Payment thank you', '2026-12-10');
    await service().persistSuggestions();
    await service().confirmMatch(debitRow.id, null, payment.id);
    await service().unlink(debitRow.id);
    await expect(CardPayment.count()).resolves.toBe(1);
    await expect(
      BankTransaction.findAll({ where: { status: 'LINKED' } })
    ).resolves.toEqual([]);
  });

  it('rejects confirm, dismiss and unlink that do not belong to the caller or the rules', async () => {
    const { debit, credit, checking, period, subcategory } = await connect();
    await db().query('PRAGMA foreign_keys = OFF');
    const recorded = await expense(debit.id, period.id, subcategory.id, 12.5, '2026-12-10');
    const other = await expense(credit.id, period.id, subcategory.id, 99, '2026-12-10');
    const bank = await row(checking.id, debit.id, 'exp-1', '-1250', 'Coffee Shop', '2026-12-10');
    const linked = await row(checking.id, debit.id, 'link-1', '-100', 'Linked', '2026-12-10', 'LINKED');
    await service().persistSuggestions();

    await expect(codeOf(service().confirmMatch(bank.id, null, null))).resolves.toBe('VALIDATION_ERROR');
    await expect(codeOf(service().confirmMatch(bank.id, recorded.id, 'pay'))).resolves.toBe(
      'VALIDATION_ERROR'
    );
    await expect(codeOf(service().confirmMatch(linked.id, recorded.id, null))).resolves.toBe(
      'VALIDATION_ERROR'
    );
    await expect(
      codeOf(service().confirmMatch(bank.id, '00000000-0000-4000-8000-000000000099', null))
    ).resolves.toBe('VALIDATION_ERROR');
    await expect(codeOf(service().confirmMatch(bank.id, other.id, null))).resolves.toBe(
      'VALIDATION_ERROR'
    );
    await BankTransaction.create({
      userId,
      accountId: checking.id,
      cardId: debit.id,
      providerTransactionId: 'taken-1',
      amountCents: '-1250',
      currency: 'USD',
      description: 'Taken',
      normalizedDescription: 'taken',
      postedOn: '2026-12-09',
      status: 'LINKED',
      expenseId: recorded.id,
    });
    await expect(codeOf(service().confirmMatch(bank.id, recorded.id, null))).resolves.toBe(
      'VALIDATION_ERROR'
    );
    await expect(codeOf(service().dismissMatch(linked.id))).resolves.toBe('VALIDATION_ERROR');
    await expect(codeOf(service().unlink(bank.id))).resolves.toBe('VALIDATION_ERROR');
    await expect(codeOf(service().unlink('00000000-0000-4000-8000-000000000000'))).resolves.toBe(
      'BANK_TRANSACTION_NOT_FOUND'
    );
    await expect(
      codeOf(
        new BankInboxService('user-b', db() as Sequelize).confirmMatch(bank.id, recorded.id, null)
      )
    ).resolves.toBe('BANK_TRANSACTION_NOT_FOUND');
  });

  it('rejects a card payment that is missing, already linked, or not a match', async () => {
    const { debit, credit, checking, cardAccount } = await connect();
    const payment = await CardPayment.create({
      userId,
      cardId: credit.id,
      amount: '25.00',
      paidOn: '2026-12-10',
    });
    const otherPayment = await CardPayment.create({
      userId,
      cardId: credit.id,
      amount: '9.00',
      paidOn: '2026-12-10',
    });
    const debitRow = await row(checking.id, debit.id, 'pay-d', '-2500', 'Chase payment', '2026-12-10');
    await row(cardAccount.id, credit.id, 'pay-c', '2500', 'Payment thank you', '2026-12-10');
    await service().persistSuggestions();

    await expect(
      codeOf(service().confirmMatch(debitRow.id, null, '00000000-0000-4000-8000-000000000088'))
    ).resolves.toBe('CARD_PAYMENT_NOT_FOUND');
    await expect(codeOf(service().confirmMatch(debitRow.id, null, otherPayment.id))).resolves.toBe(
      'VALIDATION_ERROR'
    );
    await row(checking.id, debit.id, 'taken-pay', '-2500', 'Taken payment', '2026-12-08', 'LINKED');
    await BankTransaction.update(
      { cardPaymentId: payment.id, status: 'LINKED' },
      { where: { providerTransactionId: 'taken-pay' } }
    );
    await expect(codeOf(service().confirmMatch(debitRow.id, null, payment.id))).resolves.toBe(
      'VALIDATION_ERROR'
    );
  });

  it('rejects a pair id that no longer has two sides and skips a pair mate that is not in review', async () => {
    const { debit, credit, checking, cardAccount } = await connect();
    const payment = await CardPayment.create({
      userId,
      cardId: credit.id,
      amount: '25.00',
      paidOn: '2026-12-10',
    });
    const debitRow = await row(checking.id, debit.id, 'pay-d', '-2500', 'Chase payment', '2026-12-10');
    const creditRow = await row(
      cardAccount.id,
      credit.id,
      'pay-c',
      '2500',
      'Payment thank you',
      '2026-12-10'
    );
    await service().persistSuggestions();
    await debitRow.reload();
    await creditRow.update({ status: 'IGNORED' });
    await expect(codeOf(service().confirmMatch(debitRow.id, null, payment.id))).resolves.toBe(
      'VALIDATION_ERROR'
    );

    const lone = await row(checking.id, debit.id, 'pair-missing', '-2500', 'Chase payment', '2026-12-10');
    await lone.update({ pairId: debitRow.pairId ?? '00000000-0000-4000-8000-000000000041' });
    await BankTransaction.update(
      { pairId: null },
      { where: { id: [debitRow.id, creditRow.id] } }
    );
    await expect(codeOf(service().confirmMatch(lone.id, null, payment.id))).resolves.toBe(
      'VALIDATION_ERROR'
    );
  });

  it('rejects a live pair that lost its date, card, amounts or dates', async () => {
    const { debit, credit, checking, cardAccount } = await connect();
    const payment = await CardPayment.create({
      userId,
      cardId: credit.id,
      amount: '25.00',
      paidOn: '2026-12-10',
    });
    const debitRow = await row(checking.id, debit.id, 'pay-d', '-2500', 'Chase payment', '2026-12-10');
    const creditRow = await row(
      cardAccount.id,
      credit.id,
      'pay-c',
      '2500',
      'Payment thank you',
      '2026-12-10'
    );
    await service().persistSuggestions();
    await debitRow.reload();
    await creditRow.reload();

    await creditRow.update({ postedOn: null });
    await expect(codeOf(service().confirmMatch(debitRow.id, null, payment.id))).resolves.toBe(
      'VALIDATION_ERROR'
    );
    await creditRow.update({ postedOn: '2026-12-10', cardId: null });
    await expect(codeOf(service().confirmMatch(debitRow.id, null, payment.id))).resolves.toBe(
      'VALIDATION_ERROR'
    );
    await db().query('PRAGMA foreign_keys = OFF');
    await creditRow.update({ cardId: '00000000-0000-4000-8000-000000000099' });
    await expect(codeOf(service().confirmMatch(debitRow.id, null, payment.id))).resolves.toBe(
      'VALIDATION_ERROR'
    );
    await creditRow.update({ cardId: credit.id, amountCents: '2400' });
    await expect(codeOf(service().confirmMatch(debitRow.id, null, payment.id))).resolves.toBe(
      'VALIDATION_ERROR'
    );
    await creditRow.update({ amountCents: '2500', postedOn: '2026-12-14' });
    await expect(codeOf(service().confirmMatch(debitRow.id, null, payment.id))).resolves.toBe(
      'VALIDATION_ERROR'
    );
    await creditRow.update({ postedOn: '2026-12-10', amountCents: '-2500' });
    await expect(codeOf(service().confirmMatch(debitRow.id, null, payment.id))).resolves.toBe(
      'VALIDATION_ERROR'
    );
    await debitRow.update({ amountCents: '2500' });
    await creditRow.update({ amountCents: '2500' });
    await expect(codeOf(service().confirmMatch(debitRow.id, null, payment.id))).resolves.toBe(
      'VALIDATION_ERROR'
    );
    await expect(debitRow.reload()).resolves.toMatchObject({ status: 'TO_REVIEW', cardPaymentId: null });
  });

  it('confirms an expense when its stored pair has no reviewable mate', async () => {
    const { debit, checking, period, subcategory } = await connect();
    await db().query('PRAGMA foreign_keys = OFF');
    const recorded = await expense(debit.id, period.id, subcategory.id, 12.5, '2026-12-10');
    const bank = await row(checking.id, debit.id, 'exp-pair', '-1250', 'Coffee Shop', '2026-12-10');
    await bank.update({ pairId: '00000000-0000-4000-8000-000000000051' });

    await expect(service().confirmMatch(bank.id, recorded.id, null)).resolves.toMatchObject({
      status: 'LINKED',
    });
    await expect(bank.reload()).resolves.toMatchObject({ status: 'LINKED', expenseId: recorded.id });
  });

  it('does not match an expense in another currency and rejects a refund confirm', async () => {
    const { debit, credit, checking, cardAccount, period, subcategory } = await connect();
    await db().query('PRAGMA foreign_keys = OFF');
    const mxn = await expense(debit.id, period.id, subcategory.id, 12.5, '2026-12-10');
    await mxn.update({ currency: 'MXN' });
    await row(checking.id, debit.id, 'exp-mxn', '-1250', 'Coffee Shop', '2026-12-10');
    const refunded = await expense(credit.id, period.id, subcategory.id, 40, '2026-12-08');
    const refund = await row(cardAccount.id, credit.id, 'ref-1', '800', 'Store credit', '2026-12-10');
    await service().persistSuggestions();
    const inbox = await service().list();
    expect(inbox.find((item) => item.description === 'Coffee Shop')?.matchExpenseId).toBeNull();
    expect(inbox.find((item) => item.id === refund.id)?.matchExpenseId).toBe(refunded.id);
    await expect(codeOf(service().confirmMatch(refund.id, refunded.id, null))).resolves.toBe(
      'VALIDATION_ERROR'
    );
    await expect(refund.reload()).resolves.toMatchObject({ status: 'TO_REVIEW', expenseId: null });
  });

  it('suggests a refund against an expense already linked to its bank row', async () => {
    const { credit, cardAccount, period, subcategory } = await connect();
    await db().query('PRAGMA foreign_keys = OFF');
    const recorded = await expense(credit.id, period.id, subcategory.id, 40, '2026-12-08');
    const purchase = await row(cardAccount.id, credit.id, 'buy-1', '-4000', 'Store', '2026-12-08');
    await service().confirmMatch(purchase.id, recorded.id, null);
    await row(cardAccount.id, credit.id, 'ref-1', '800', 'Store credit', '2026-12-10');
    await service().persistSuggestions();
    await expect(service().list({ kind: 'REFUND' })).resolves.toEqual([
      expect.objectContaining({ matchExpenseId: recorded.id }),
    ]);
  });

  it('rejects a paired debit payment that belongs to another credit card', async () => {
    const { debit, credit, checking, cardAccount } = await connect();
    const connection = await BankConnection.findOne({ where: { userId } });
    const otherCredit = await Card.create({ userId, bank: 'Wells', isDebit: false });
    await BankAccount.create({
      userId,
      connectionId: connection?.id ?? '',
      providerAccountId: 'cc-2',
      name: 'Other card',
      currency: 'USD',
      cardId: otherCredit.id,
      importEnabled: true,
    });
    const otherPayment = await CardPayment.create({
      userId,
      cardId: otherCredit.id,
      amount: '25.00',
      paidOn: '2026-12-10',
    });
    const debitRow = await row(checking.id, debit.id, 'pay-d', '-2500', 'Chase payment', '2026-12-10');
    await row(cardAccount.id, credit.id, 'pay-c', '2500', 'Payment thank you', '2026-12-10');
    await service().persistSuggestions();
    await expect(codeOf(service().confirmMatch(debitRow.id, null, otherPayment.id))).resolves.toBe(
      'VALIDATION_ERROR'
    );
  });

  it('maps a unique link race to a validation error', async () => {
    const { debit, credit, checking, cardAccount, period, subcategory } = await connect();
    await db().query('PRAGMA foreign_keys = OFF');
    const recorded = await expense(debit.id, period.id, subcategory.id, 12.5, '2026-12-10');
    const bank = await row(checking.id, debit.id, 'exp-race', '-1250', 'Coffee Shop', '2026-12-10');
    const update = vi
      .spyOn(BankTransactionRepository.prototype, 'update')
      .mockRejectedValueOnce(Object.assign(new Error('unique'), { name: 'SequelizeUniqueConstraintError' }));
    await expect(codeOf(service().confirmMatch(bank.id, recorded.id, null))).resolves.toBe(
      'VALIDATION_ERROR'
    );
    update.mockRestore();

    const payment = await CardPayment.create({
      userId,
      cardId: credit.id,
      amount: '25.00',
      paidOn: '2026-12-10',
    });
    const debitRow = await row(checking.id, debit.id, 'pay-race', '-2500', 'Chase payment', '2026-12-10');
    await row(cardAccount.id, credit.id, 'pay-race-c', '2500', 'Payment thank you', '2026-12-10');
    await service().persistSuggestions();
    const paymentUpdate = vi
      .spyOn(BankTransactionRepository.prototype, 'update')
      .mockRejectedValueOnce(Object.assign(new Error('unique'), { name: 'SequelizeUniqueConstraintError' }));
    await expect(codeOf(service().confirmMatch(debitRow.id, null, payment.id))).resolves.toBe(
      'VALIDATION_ERROR'
    );
    paymentUpdate.mockRestore();
  });

  it('leaves undated review rows without a suggestion', async () => {
    const { debit, checking } = await connect();
    await row(checking.id, debit.id, 'need-1', '-800', 'Unknown', null);
    await expect(service().list()).resolves.toEqual([
      expect.objectContaining({
        status: 'NEEDS_DATE',
        matchExpenseId: null,
        matchCardPaymentId: null,
        matchIncomeId: null,
      }),
    ]);
  });

  it('covers remaining match edge cases', async () => {
    const { debit, checking, period } = await connect();
    const first = await Income.create({
      userId,
      total: 1000,
      currency: 'USD',
      paymentDate: new Date('2026-12-10T00:00:00Z'),
      periodId: period.id,
    });
    const second = await Income.create({
      userId,
      total: 900,
      currency: 'USD',
      paymentDate: new Date('2026-12-10T00:00:00Z'),
      periodId: period.id,
    });
    const payroll = await row(checking.id, debit.id, 'inc-tie', '400000', 'ACME PAYROLL', '2026-12-10');
    await service().persistSuggestions();
    const inbox = await service().list();
    const expected = [first.id, second.id].sort()[0];
    expect(inbox.find((item) => item.id === payroll.id)?.matchIncomeId).toBe(expected);

    await BankTransaction.create({
      userId,
      accountId: checking.id,
      cardId: debit.id,
      providerTransactionId: 'inc-linked',
      amountCents: '400000',
      currency: 'USD',
      description: 'Linked payroll',
      normalizedDescription: 'linked payroll',
      postedOn: '2026-12-10',
      status: 'LINKED',
      incomeId: expected,
    });
    await payroll.update({ dismissedMatches: [] });
    await service().persistSuggestions();
    const remaining = expected === first.id ? second.id : first.id;
    await expect(service().list({ kind: 'INCOME' })).resolves.toEqual([
      expect.objectContaining({ matchIncomeId: remaining }),
    ]);
    await payroll.update({
      dismissedMatches: [{ kind: 'income', id: remaining }],
      matchIncomeId: remaining,
    });
    await service().persistSuggestions();
    await expect(service().list({ kind: 'INCOME' })).resolves.toEqual([
      expect.objectContaining({ matchIncomeId: null }),
    ]);

    const undated = await row(checking.id, debit.id, 'dated-missing', '-1250', 'Coffee Shop', '2026-12-10');
    await undated.update({ status: 'TO_REVIEW', postedOn: null });
    await expect(service().list()).resolves.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: undated.id, matchExpenseId: null }),
      ])
    );
    const category = await Category.create({ name: 'Food 2' });
    const subcategory = await SubCategory.create({ name: 'Out 2', categoryId: category.id });
    const recorded = await expense(debit.id, period.id, subcategory.id, 12.5, '2026-12-10');
    await expect(codeOf(service().confirmMatch(undated.id, recorded.id, null))).resolves.toBe(
      'VALIDATION_ERROR'
    );

    const dismissRow = await row(checking.id, debit.id, 'gone-1', '-1250', 'Coffee Shop', '2026-12-10');
    const original = BankTransactionRepository.prototype.find;
    let calls = 0;
    const finder = vi.spyOn(BankTransactionRepository.prototype, 'find').mockImplementation(async function (
      this: BankTransactionRepository,
      id: string
    ) {
      calls += 1;
      if (calls > 1) {
        return null;
      }
      return original.call(this, id);
    });
    await expect(codeOf(service().dismissMatch(dismissRow.id))).resolves.toBe(
      'BANK_TRANSACTION_NOT_FOUND'
    );
    finder.mockRestore();
  });
});
