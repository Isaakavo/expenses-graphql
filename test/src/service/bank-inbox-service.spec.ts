import { GraphQLError } from 'graphql';
import { Sequelize } from 'sequelize';
import { BankAccount } from '../../../src/models/bank-account.js';
import { BankConnection } from '../../../src/models/bank-connection.js';
import { BankTransaction } from '../../../src/models/bank-transaction.js';
import { Card } from '../../../src/models/card.js';
import { Category } from '../../../src/models/category.js';
import { Expense } from '../../../src/models/expense.js';
import { Period } from '../../../src/models/periods.js';
import { SubCategory } from '../../../src/models/sub-category.js';
import { BankTransactionRepository } from '../../../src/repository/bank-transaction-repository.js';
import { ExpenseRepository } from '../../../src/repository/expense-repository.js';
import { PeriodRepository } from '../../../src/repository/period-repository.js';
import { BankInboxService } from '../../../src/service/bank-inbox-service.js';
import { normalizeConcept } from '../../../src/utils/concept-match.js';
import { isoDay } from '../../../src/utils/iso-date.js';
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

describe('BankInboxService', () => {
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
    return { debit, credit, connection, checking, cardAccount };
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
      normalizedDescription: normalizeConcept(description),
      postedOn,
      status,
    });

  it('returns an empty inbox when no live mapped account exists', async () => {
    await expect(service().list()).resolves.toEqual([]);
    await expect(service().count()).resolves.toBe(0);
    await expect(service().persistSuggestions()).resolves.toBeUndefined();
  });

  it('lists review rows of mapped import-enabled accounts and hides the rest', async () => {
    const { debit, checking, cardAccount, connection } = await connect();
    const hidden = await BankAccount.create({
      userId,
      connectionId: connection.id,
      providerAccountId: 'off-1',
      name: 'Disabled',
      currency: 'USD',
      cardId: debit.id,
      importEnabled: false,
    });
    const unmapped = await BankAccount.create({
      userId,
      connectionId: connection.id,
      providerAccountId: 'map-1',
      name: 'Unmapped',
      currency: 'USD',
      importEnabled: true,
    });
    await Period.create({
      userId,
      type: 'FORTNIGHTLY',
      startDate: new Date('2026-12-01T00:00:00Z'),
      endDate: new Date('2026-12-14T00:00:00Z'),
    });
    await row(checking.id, debit.id, 'exp-1', '-1250', 'Coffee Shop', '2026-12-10');
    await row(checking.id, debit.id, 'need-1', '-800', 'Unknown', null);
    await row(checking.id, debit.id, 'ign-1', '-100', 'Old', '2026-12-09', 'IGNORED');
    await row(hidden.id, debit.id, 'hid-1', '-200', 'Hidden', '2026-12-10');
    await row(unmapped.id, debit.id, 'unmap-1', '-300', 'Unmapped', '2026-12-10');
    await BankTransaction.create({
      userId,
      accountId: null,
      cardId: debit.id,
      providerTransactionId: 'kept-1',
      amountCents: '-400',
      currency: 'USD',
      description: 'Kept',
      normalizedDescription: 'kept',
      postedOn: '2026-12-10',
      status: 'LINKED',
    });
    await BankTransaction.create({
      userId: 'user-b',
      accountId: checking.id,
      cardId: debit.id,
      providerTransactionId: 'other-1',
      amountCents: '-500',
      currency: 'USD',
      description: 'Other',
      normalizedDescription: 'other',
      postedOn: '2026-12-10',
      status: 'TO_REVIEW',
    });
    await row(cardAccount.id, (await Card.findOne({ where: { bank: 'Chase' } }))!.id, 'cc-1', '-900', 'Store', '2026-12-20');

    const inbox = await service().list();
    expect(inbox.map((item) => item.description).sort()).toEqual(['Coffee Shop', 'Store', 'Unknown']);
    expect(inbox.find((item) => item.description === 'Coffee Shop')).toMatchObject({
      amountCents: '-1250',
      suggestedKind: 'EXPENSE',
      periodLabel: '2026-12-01 - 2026-12-14',
      periodWillBeCreated: false,
      startsBeforeFirstPeriod: false,
    });
    expect(inbox.find((item) => item.description === 'Unknown')).toMatchObject({
      status: 'NEEDS_DATE',
      periodLabel: '',
      postedOn: null,
    });
    expect(inbox.find((item) => item.description === 'Store')).toMatchObject({
      periodLabel: 'Periodo nuevo 2026-12-15 - 2026-12-28',
      periodWillBeCreated: true,
    });
    await expect(service().count()).resolves.toBe(3);
    await expect(service().list({ status: 'IGNORED' })).resolves.toEqual([
      expect.objectContaining({ description: 'Old', status: 'IGNORED' }),
    ]);
    await expect(service().list({ kind: 'EXPENSE' })).resolves.toHaveLength(3);
    const period = await Period.findOne({ where: { userId } });
    await expect(service().list({ periodId: period!.id })).resolves.toEqual([
      expect.objectContaining({ description: 'Coffee Shop' }),
    ]);
    await expect(service().list({ periodId: '00000000-0000-4000-8000-000000000000' })).resolves.toEqual(
      []
    );
    await expect(service().list({ kind: 'INCOME' })).resolves.toEqual([]);
    await expect(service().list({ periodId: period!.id, status: 'NEEDS_DATE' })).resolves.toEqual([]);
    await expect(
      BankTransaction.findOne({ where: { providerTransactionId: 'exp-1' } })
    ).resolves.toMatchObject({ suggestedKind: null, pairId: null });
  });

  it('suggests a category from the last matching expense', async () => {
    const { debit, checking } = await connect();
    await db().query('PRAGMA foreign_keys = OFF');
    const category = await Category.create({ name: 'Food' });
    const subcategory = await SubCategory.create({ name: 'Out', categoryId: category.id });
    const period = await Period.create({
      userId,
      type: 'FORTNIGHTLY',
      startDate: new Date('2026-12-01T00:00:00Z'),
      endDate: new Date('2026-12-14T00:00:00Z'),
    });
    await Expense.create({
      userId,
      subCategoryId: subcategory.id,
      periodId: period.id,
      concept: 'Coffee Shop',
      total: 12.5,
      payBefore: new Date('2026-12-08T00:00:00Z'),
    });
    await row(checking.id, debit.id, 'exp-1', '-1250', 'Coffee Shop', '2026-12-10');

    await expect(service().list()).resolves.toEqual([
      expect.objectContaining({ suggestedCategoryId: null, suggestedSubcategoryId: null }),
    ]);
    await service().persistSuggestions();
    const [view] = await service().list();
    expect(view).toEqual(
      expect.objectContaining({
        suggestedCategoryId: category.id,
        suggestedSubcategoryId: subcategory.id,
      })
    );
    await expect(service().transaction(view.id)).resolves.toEqual(view);
    const concepts = vi.spyOn(ExpenseRepository.prototype, 'listConceptCategories');
    await service().list();
    await service().count();
    await service().transaction(view.id);
    expect(concepts).not.toHaveBeenCalled();
    concepts.mockRestore();
  });

  it('pairs a debit outflow with a credit inflow and leaves a lone side in review', async () => {
    const { debit, credit, checking, cardAccount } = await connect();
    await row(checking.id, debit.id, 'pay-d', '-2500', 'Chase payment', '2026-12-10');
    await row(cardAccount.id, credit.id, 'pay-c', '2500', 'Payment thank you', '2026-12-11');
    await row(checking.id, debit.id, 'solo-d', '-1800', 'Card payment', '2026-12-12');

    await expect(service().list()).resolves.toEqual(
      expect.arrayContaining([expect.objectContaining({ pairId: null })])
    );
    await service().persistSuggestions();
    const inbox = await service().list();
    const pairedDebit = inbox.find((item) => item.description === 'Chase payment');
    const pairedCredit = inbox.find((item) => item.description === 'Payment thank you');
    const lone = inbox.find((item) => item.description === 'Card payment');
    expect(pairedDebit?.pairId).toBe(pairedCredit?.pairId);
    expect(pairedDebit?.pairedTransactionId).toBe(pairedCredit?.id);
    expect(pairedCredit?.pairedTransactionId).toBe(pairedDebit?.id);
    expect(lone).toMatchObject({ status: 'TO_REVIEW', pairId: null, suggestedKind: 'CARD_PAYMENT' });
    await expect(BankTransaction.findOne({ where: { providerTransactionId: 'pay-d' } })).resolves.toMatchObject(
      { pairId: pairedDebit?.pairId, status: 'TO_REVIEW' }
    );
    await service().persistSuggestions();
    await expect(service().list()).resolves.toEqual(
      expect.arrayContaining([expect.objectContaining({ pairId: pairedDebit?.pairId })])
    );
  });

  it('keeps a linked pair id after an inbox read', async () => {
    const { debit, credit, checking, cardAccount } = await connect();
    const left = await row(
      checking.id,
      debit.id,
      'link-d',
      '-2500',
      'Chase payment',
      '2026-12-10',
      'LINKED'
    );
    const right = await row(
      cardAccount.id,
      credit.id,
      'link-c',
      '2500',
      'Payment thank you',
      '2026-12-11',
      'LINKED'
    );
    await left.update({ pairId: 'pair-linked' });
    await right.update({ pairId: 'pair-linked' });

    await expect(service().list({ status: 'LINKED' })).resolves.toEqual(
      expect.arrayContaining([
        expect.objectContaining({ id: left.id, pairId: 'pair-linked' }),
        expect.objectContaining({ id: right.id, pairId: 'pair-linked' }),
      ])
    );
    await expect(left.reload()).resolves.toMatchObject({ pairId: 'pair-linked', status: 'LINKED' });
    await expect(right.reload()).resolves.toMatchObject({ pairId: 'pair-linked', status: 'LINKED' });
  });

  it('ignores a review row and restores it with the posted-date rule', async () => {
    const { debit, checking } = await connect();
    const review = await row(checking.id, debit.id, 'exp-1', '-1250', 'Coffee Shop', '2026-12-10');
    const undated = await row(checking.id, debit.id, 'need-1', '-800', 'Unknown', null);
    const linked = await row(checking.id, debit.id, 'link-1', '-100', 'Linked', '2026-12-10', 'LINKED');

    await expect(service().ignore(review.id)).resolves.toMatchObject({ status: 'IGNORED' });
    await expect(service().count()).resolves.toBe(1);
    await expect(service().restore(review.id)).resolves.toMatchObject({ status: 'TO_REVIEW' });
    await expect(service().ignore(undated.id)).resolves.toMatchObject({ status: 'IGNORED' });
    await expect(service().restore(undated.id)).resolves.toMatchObject({ status: 'NEEDS_DATE' });
    await expect(codeOf(service().ignore(linked.id))).resolves.toBe('VALIDATION_ERROR');
    await expect(codeOf(service().restore(review.id))).resolves.toBe('VALIDATION_ERROR');
    await expect(codeOf(service().ignore('00000000-0000-4000-8000-000000000000'))).resolves.toBe(
      'BANK_TRANSACTION_NOT_FOUND'
    );
    await expect(codeOf(new BankInboxService('user-b', db() as Sequelize).ignore(review.id))).resolves.toBe(
      'BANK_TRANSACTION_NOT_FOUND'
    );
    await expect(codeOf(new BankInboxService('user-b', db() as Sequelize).restore(undated.id))).resolves.toBe(
      'BANK_TRANSACTION_NOT_FOUND'
    );
  });

  it('sets startsBeforeFirstPeriod when the date is before the first period', async () => {
    const { debit, checking } = await connect();
    await Period.create({
      userId,
      type: 'FORTNIGHTLY',
      startDate: new Date('2026-12-01T00:00:00Z'),
      endDate: new Date('2026-12-14T00:00:00Z'),
    });
    await row(checking.id, debit.id, 'early-1', '-1250', 'Coffee Shop', '2026-11-20');

    await expect(service().list()).resolves.toEqual([
      expect.objectContaining({
        startsBeforeFirstPeriod: true,
        periodWillBeCreated: true,
        periodLabel: 'Periodo nuevo 2026-11-20 - 2026-11-30',
      }),
    ]);
  });

  it('projects the same range that createPeriod would create before the first period', async () => {
    const { debit, checking } = await connect();
    const periods = new PeriodRepository(userId, db() as Sequelize);
    await periods.createPeriod(new Date('2026-12-01T00:00:00Z'));
    await row(checking.id, debit.id, 'early-1', '-1250', 'Coffee Shop', '2026-11-20');
    await row(checking.id, debit.id, 'early-2', '-800', 'Snack', '2026-11-01');

    const inbox = await service().list();
    const createdNear = await periods.createPeriod(new Date('2026-11-20T00:00:00Z'));
    const createdFar = await periods.createPeriod(new Date('2026-11-01T00:00:00Z'));
    expect(inbox.find((item) => item.description === 'Coffee Shop')?.periodLabel).toBe(
      `Periodo nuevo ${isoDay(createdNear.startDate)} - ${isoDay(createdNear.endDate)}`
    );
    expect(inbox.find((item) => item.description === 'Snack')?.periodLabel).toBe(
      `Periodo nuevo ${isoDay(createdFar.startDate)} - ${isoDay(createdFar.endDate)}`
    );
  });

  it('classifies accented and double-spaced descriptions through the inbox', async () => {
    const { debit, checking } = await connect();
    await row(checking.id, debit.id, 'pay-1', '400000', 'Nómina  Acme', '2026-12-10');
    await expect(service().list()).resolves.toEqual([
      expect.objectContaining({ description: 'Nómina  Acme', suggestedKind: 'INCOME' }),
    ]);
  });

  it('drops inbox rows that lost their account or mapping', async () => {
    const { debit, checking } = await connect();
    const stored = await row(checking.id, debit.id, 'exp-1', '-1250', 'Coffee Shop', '2026-12-10');
    const missingAccount = BankTransaction.build({
      ...stored.get(),
      id: '00000000-0000-4000-8000-000000000011',
      accountId: null,
    });
    const missingCard = BankTransaction.build({
      ...stored.get(),
      id: '00000000-0000-4000-8000-000000000014',
      cardId: null,
    });
    const foreignAccount = BankTransaction.build({
      ...stored.get(),
      id: '00000000-0000-4000-8000-000000000012',
      accountId: '00000000-0000-4000-8000-000000000013',
    });
    const list = vi
      .spyOn(BankTransactionRepository.prototype, 'listForAccounts')
      .mockResolvedValue([missingAccount, missingCard, foreignAccount]);

    await expect(service().list()).resolves.toEqual([]);
    list.mockRestore();
  });

  it('returns not found when an ignored row disappears before it is read back', async () => {
    const { debit, checking } = await connect();
    const stored = await row(checking.id, debit.id, 'exp-1', '-1250', 'Coffee Shop', '2026-12-10');
    const list = vi.spyOn(BankTransactionRepository.prototype, 'listForAccounts').mockResolvedValue([]);

    await expect(codeOf(service().ignore(stored.id))).resolves.toBe('BANK_TRANSACTION_NOT_FOUND');
    list.mockRestore();
  });

  it('skips a mapped account whose card is gone', async () => {
    const { connection } = await connect();
    await db().query('PRAGMA foreign_keys = OFF');
    await BankAccount.create({
      userId,
      connectionId: connection.id,
      providerAccountId: 'gone-1',
      name: 'Gone',
      currency: 'USD',
      cardId: '00000000-0000-4000-8000-000000000099',
      importEnabled: true,
    });
    await expect(service().list()).resolves.toEqual([]);
  });
});
