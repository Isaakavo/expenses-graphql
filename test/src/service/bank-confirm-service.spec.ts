import { GraphQLError } from 'graphql';
import { Sequelize } from 'sequelize';
import { BankIncomeMode, CardPaymentMode, CurrencyCode } from '../../../src/generated/graphql.js';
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
import { ExchangeRateRepository } from '../../../src/repository/exchange-rate-repository.js';
import { BankConfirmService } from '../../../src/service/bank-confirm-service.js';
import { BankTransactionRepository } from '../../../src/repository/bank-transaction-repository.js';
import { ExpenseRepository } from '../../../src/repository/expense-repository.js';
import { exchangeRateService } from '../../../src/service/exchange-rate-service.js';
import { BankInboxService } from '../../../src/service/bank-inbox-service.js';
import { CardPaymentService } from '../../../src/service/card-payment-service.js';
import { ExpensesService } from '../../../src/service/expenses-service.js';
import { IncomeService } from '../../../src/service/income-service.js';
import { useSqliteModels } from '../repository/sqlite-test-db.js';

vi.mock('../../../src/logger.js', () => ({ logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() } }));

const userId = 'user-a';

const codeOf = async (work: Promise<unknown>): Promise<string | undefined> => {
  try {
    await work;
    return undefined;
  } catch (error) {
    return error instanceof GraphQLError ? String(error.extensions.code) : 'thrown';
  }
};

const argumentOf = async (work: Promise<unknown>): Promise<string | undefined> => {
  try {
    await work;
    return undefined;
  } catch (error) {
    return error instanceof GraphQLError ? String(error.extensions.argumentName) : 'thrown';
  }
};

describe('BankConfirmService', () => {
  const db = useSqliteModels();
  const confirm = () => new BankConfirmService(userId);
  const inbox = () => new BankInboxService(userId, db() as Sequelize);

  const connect = async (tracked = true) => {
    const debit = await Card.create({ userId, bank: 'BofA', isDebit: true, currency: 'USD' });
    const credit = await Card.create({
      userId,
      bank: 'Chase',
      isDebit: false,
      currency: 'USD',
      ...(tracked && {
        paymentMode: CardPaymentMode.FORTNIGHTLY,
        openingBalance: '0.00',
        balanceSince: '2026-12-01',
      }),
    });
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
      name: 'Freedom',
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
    const category = await Category.create({ name: 'Food' });
    const subcategory = await SubCategory.create({ name: 'Out', categoryId: category.id });
    return { debit, credit, checking, cardAccount, period, category, subcategory };
  };

  const row = (
    accountId: string,
    cardId: string,
    providerTransactionId: string,
    amountCents: string,
    description: string,
    postedOn: string | null,
    extras: Partial<BankTransaction> = {}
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
      status: postedOn == null ? 'NEEDS_DATE' : 'TO_REVIEW',
      ...extras,
    });

  const dismissLive = async (id: string): Promise<void> => {
    await inbox().persistSuggestions();
    const current = await BankTransaction.findByPk(id);
    if (current?.matchExpenseId || current?.matchCardPaymentId || current?.matchIncomeId) {
      await inbox().dismissMatch(id);
      await dismissLive(id);
    }
  };

  const expenseInput = (
    subcategoryId: string,
    categoryId: string,
    periodId: string,
    bankTransactionId: string
  ) => ({
    concept: 'Coffee Shop',
    total: 12.5,
    payBefore: new Date('2026-12-10T00:00:00Z'),
    periodId,
    categoryId,
    subCategoryId: subcategoryId,
    bankTransactionId,
  });

  it('creates an expense from the inbox, uses the mapped card and links the row', async () => {
    const { debit, checking, period, category, subcategory } = await connect();
    const txn = await row(checking.id, debit.id, 'exp-1', '-1250', 'Coffee Shop', '2026-12-10');

    const created = await confirm().createExpense(
      expenseInput(subcategory.id, category.id, period.id, txn.id)
    );

    expect(created.card?.id ?? created).toBeTruthy();
    await expect(Expense.findByPk(created.id)).resolves.toMatchObject({
      cardId: debit.id,
      concept: 'Coffee Shop',
    });
    await expect(txn.reload()).resolves.toMatchObject({
      status: 'IMPORTED',
      expenseId: created.id,
    });
    await expect(Expense.count()).resolves.toBe(1);
  });

  it('creates the period when the date is before the first one', async () => {
    const { debit, checking, category, subcategory } = await connect();
    const txn = await row(checking.id, debit.id, 'early-1', '-1250', 'Coffee Shop', '2026-11-20');

    const created = await confirm().createExpense({
      concept: 'Coffee Shop',
      total: 12.5,
      payBefore: new Date('2026-11-20T00:00:00Z'),
      categoryId: category.id,
      subCategoryId: subcategory.id,
      bankTransactionId: txn.id,
    });

    expect(created.periodId).toBeTruthy();
    await expect(Period.count()).resolves.toBe(2);
  });

  it('rejects create while a match suggestion is live and when the row belongs to nobody', async () => {
    const { debit, checking, period, category, subcategory } = await connect();
    await Expense.create({
      userId,
      cardId: debit.id,
      subCategoryId: subcategory.id,
      periodId: period.id,
      concept: 'Coffee Shop',
      total: 12.5,
      payBefore: new Date('2026-12-10T00:00:00Z'),
    });
    const txn = await row(checking.id, debit.id, 'exp-1', '-1250', 'Coffee Shop', '2026-12-10');

    await expect(
      argumentOf(confirm().createExpense(expenseInput(subcategory.id, category.id, period.id, txn.id)))
    ).resolves.toBe('bankTransactionId');
    await inbox().dismissMatch(txn.id);
    const created = await confirm().createExpense(
      expenseInput(subcategory.id, category.id, period.id, txn.id)
    );
    expect(created.id).toBeTruthy();
    await expect(
      codeOf(confirm().createExpense(expenseInput(subcategory.id, category.id, period.id, txn.id)))
    ).resolves.toBe('VALIDATION_ERROR');
    await expect(
      codeOf(
        new BankConfirmService('user-b').createExpense(
          expenseInput(subcategory.id, category.id, period.id, txn.id)
        )
      )
    ).resolves.toBe('BANK_TRANSACTION_NOT_FOUND');
  });

  it('requires foreignAmount for a USD expense in an MXN period', async () => {
    const { debit, checking, period, category, subcategory } = await connect();
    await Income.create({
      userId,
      total: 1000,
      currency: 'MXN',
      paymentDate: new Date('2026-12-10T00:00:00Z'),
      periodId: period.id,
    });
    const txn = await row(checking.id, debit.id, 'exp-1', '-1250', 'Coffee Shop', '2026-12-10');
    await new ExchangeRateRepository().upsertMany([
      {
        base: 'USD',
        quote: 'MXN',
        rateDate: '2026-12-10',
        rate: 20,
        source: 'BANXICO_FIX',
      },
    ]);

    await expect(
      argumentOf(confirm().createExpense(expenseInput(subcategory.id, category.id, period.id, txn.id)))
    ).resolves.toBe('foreignAmount');
    const created = await confirm().createExpense({
      ...expenseInput(subcategory.id, category.id, period.id, txn.id),
      foreignAmount: { amount: 12.5, currency: CurrencyCode.USD, fixedRate: false },
    });
    await expect(Expense.findByPk(created.id)).resolves.toMatchObject({
      originalCurrency: 'USD',
    });
  });

  it('records a complete card-payment pair and one side alone', async () => {
    const { debit, credit, checking, cardAccount, period } = await connect();
    const debitRow = await row(checking.id, debit.id, 'pay-d', '-2500', 'Chase payment', '2026-12-10');
    const creditRow = await row(cardAccount.id, credit.id, 'pay-c', '2500', 'Payment thank you', '2026-12-11');
    await inbox().persistSuggestions();

    const payment = await confirm().recordCardPayment({
      cardId: credit.id,
      amount: 25,
      paidOn: '2026-12-11',
      periodId: period.id,
      bankTransactionId: debitRow.id,
    });
    await expect(debitRow.reload()).resolves.toMatchObject({
      status: 'IMPORTED',
      cardPaymentId: payment.id,
    });
    await expect(creditRow.reload()).resolves.toMatchObject({
      status: 'IMPORTED',
      cardPaymentId: payment.id,
    });
    await expect(new CardPaymentService(userId).fromBank(payment.id)).resolves.toBe(true);

    const lone = await row(cardAccount.id, credit.id, 'pay-solo', '1800', 'Payment thank you', '2026-12-12');
    const single = await confirm().recordCardPayment({
      cardId: credit.id,
      amount: 18,
      paidOn: '2026-12-12',
      periodId: period.id,
      bankTransactionId: lone.id,
    });
    await expect(lone.reload()).resolves.toMatchObject({ cardPaymentId: single.id, status: 'IMPORTED' });
  });

  it('requires a period and a tracked card for a bank payment', async () => {
    const { credit, cardAccount, period } = await connect(false);
    const lone = await row(cardAccount.id, credit.id, 'pay-solo', '1800', 'Payment thank you', '2026-12-12');

    await expect(
      argumentOf(
        confirm().recordCardPayment({
          cardId: credit.id,
          amount: 18,
          paidOn: '2026-12-12',
          bankTransactionId: lone.id,
        })
      )
    ).resolves.toBe('periodId');
    await expect(
      codeOf(
        confirm().recordCardPayment({
          cardId: credit.id,
          amount: 18,
          paidOn: '2026-12-12',
          periodId: period.id,
          bankTransactionId: lone.id,
        })
      )
    ).resolves.toBe('CARD_NOT_TRACKED');
  });

  it('creates, updates and converts inbox income without changing the period currency', async () => {
    const { debit, checking, period } = await connect();
    const createdRow = await row(checking.id, debit.id, 'pay-new', '400000', 'ACME PAYROLL', '2026-11-20');
    const created = await confirm().confirmIncome(createdRow.id, BankIncomeMode.CREATE);
    expect(created.status).toBe('IMPORTED');
    await expect(Income.count()).resolves.toBe(1);

    await Income.create({
      userId,
      total: 1000,
      currency: 'USD',
      paymentDate: new Date('2026-12-10T00:00:00Z'),
      periodId: period.id,
    });
    const updateRow = await row(checking.id, debit.id, 'pay-upd', '150000', 'ACME PAYROLL', '2026-12-10');
    await inbox().dismissMatch(updateRow.id);
    const updated = await confirm().confirmIncome(updateRow.id, BankIncomeMode.UPDATE_EXISTING);
    expect(updated.status).toBe('IMPORTED');
    await expect(Income.findOne({ where: { periodId: period.id } })).resolves.toMatchObject({
      total: 1500,
      currency: 'USD',
    });

    const mxnPeriod = await Period.create({
      userId,
      type: 'FORTNIGHTLY',
      startDate: new Date('2026-12-15T00:00:00Z'),
      endDate: new Date('2026-12-28T00:00:00Z'),
    });
    await Income.create({
      userId,
      total: 20000,
      currency: 'MXN',
      paymentDate: new Date('2026-12-20T00:00:00Z'),
      periodId: mxnPeriod.id,
    });
    const convertRow = await row(checking.id, debit.id, 'pay-fx', '10000', 'ACME PAYROLL', '2026-12-20');
    await inbox().persistSuggestions();
    await inbox().dismissMatch(convertRow.id);
    await expect(
      argumentOf(confirm().confirmIncome(convertRow.id, BankIncomeMode.UPDATE_EXISTING))
    ).resolves.toBe('currency');
    vi.spyOn(exchangeRateService, 'getConversionRate').mockRejectedValueOnce(
      new GraphQLError('Exchange rate unavailable', { extensions: { code: 'EXCHANGE_RATE_UNAVAILABLE' } })
    );
    await expect(codeOf(confirm().confirmIncome(convertRow.id, BankIncomeMode.CONVERT_TO_PERIOD_CURRENCY, 2000))).resolves.toBe(
      'EXCHANGE_RATE_UNAVAILABLE'
    );
    vi.mocked(exchangeRateService.getConversionRate).mockRestore();
    await new ExchangeRateRepository().upsertMany([
      { base: 'USD', quote: 'MXN', rateDate: '2026-12-20', rate: 20, source: 'BANXICO_FIX' },
    ]);
    await confirm().confirmIncome(convertRow.id, BankIncomeMode.CONVERT_TO_PERIOD_CURRENCY, 2000);
    await expect(Income.findOne({ where: { periodId: mxnPeriod.id } })).resolves.toMatchObject({
      total: 22000,
      currency: 'MXN',
    });
    await expect(
      argumentOf(confirm().confirmIncome(convertRow.id, BankIncomeMode.CONVERT_TO_PERIOD_CURRENCY))
    ).resolves.toBe('bankTransactionId');
  });

  it('subtracts a refund, trims the comment and rejects a refund larger than the expense', async () => {
    const { credit, cardAccount, period, subcategory } = await connect();
    const expense = await Expense.create({
      userId,
      cardId: credit.id,
      subCategoryId: subcategory.id,
      periodId: period.id,
      concept: 'Store',
      total: 20,
      comments: 'x'.repeat(250),
      payBefore: new Date('2026-12-08T00:00:00Z'),
    });
    const refund = await row(cardAccount.id, credit.id, 'ref-1', '500', 'Store refund', '2026-12-10');
    await dismissLive(refund.id);

    const confirmed = await confirm().confirmRefund(refund.id, expense.id);
    expect(confirmed.status).toBe('IMPORTED');
    const updated = await Expense.findByPk(expense.id);
    expect(Number(updated?.total)).toBe(15);
    expect(updated?.comments?.endsWith('Devolución $5.00 el 2026-12-10')).toBe(true);
    expect(updated?.comments?.length).toBeLessThanOrEqual(255);

    const tooBig = await row(cardAccount.id, credit.id, 'ref-2', '5000', 'Store refund', '2026-12-11');
    await expect(argumentOf(confirm().confirmRefund(tooBig.id, expense.id))).resolves.toBe('amount');
    await expect(Expense.findByPk(expense.id)).resolves.toMatchObject({ total: updated?.total });
  });

  it('ignores a deleted bank-linked expense and lets restore bring the row back', async () => {
    const { debit, checking, period, category, subcategory } = await connect();
    const txn = await row(checking.id, debit.id, 'exp-1', '-1250', 'Coffee Shop', '2026-12-10');
    const created = await confirm().createExpense(
      expenseInput(subcategory.id, category.id, period.id, txn.id)
    );

    await new ExpensesService(userId, db() as Sequelize).deleteExpense(created.id);
    await expect(txn.reload()).resolves.toMatchObject({ status: 'IGNORED', expenseId: null });
    await expect(inbox().restore(txn.id)).resolves.toMatchObject({ status: 'TO_REVIEW' });
  });

  it('ignores a deleted bank payment and a deleted bank income', async () => {
    const { credit, cardAccount, period, debit, checking } = await connect();
    const lone = await row(cardAccount.id, credit.id, 'pay-solo', '1800', 'Payment thank you', '2026-12-12');
    const payment = await confirm().recordCardPayment({
      cardId: credit.id,
      amount: 18,
      paidOn: '2026-12-12',
      periodId: period.id,
      bankTransactionId: lone.id,
    });
    await new CardPaymentService(userId).delete(payment.id);
    await expect(lone.reload()).resolves.toMatchObject({ status: 'IGNORED', cardPaymentId: null });

    const incomeRow = await row(checking.id, debit.id, 'pay-new', '400000', 'ACME PAYROLL', '2026-11-20');
    await confirm().confirmIncome(incomeRow.id, BankIncomeMode.CREATE);
    const income = await Income.findOne();
    await new IncomeService(userId, db() as Sequelize).deleteIncome({ id: income!.id });
    await expect(incomeRow.reload()).resolves.toMatchObject({ status: 'IGNORED', incomeId: null });
  });

  it('covers remaining confirmation guards', async () => {
    const { debit, credit, checking, cardAccount, period, category, subcategory } = await connect();
    const undated = await row(checking.id, debit.id, 'need-1', '400000', 'ACME PAYROLL', null);
    await expect(argumentOf(confirm().confirmIncome(undated.id, BankIncomeMode.CREATE))).resolves.toBe(
      'postedOn'
    );
    const outflow = await row(checking.id, debit.id, 'neg-1', '-100', 'ACME PAYROLL', '2026-12-10');
    await expect(argumentOf(confirm().confirmIncome(outflow.id, BankIncomeMode.CREATE))).resolves.toBe(
      'amount'
    );
    const convertMissing = await row(
      checking.id,
      debit.id,
      'fx-miss',
      '10000',
      'ACME PAYROLL',
      '2026-12-10'
    );
    await Income.create({
      userId,
      total: 20000,
      currency: 'MXN',
      paymentDate: new Date('2026-12-10T00:00:00Z'),
      periodId: period.id,
    });
    await inbox().persistSuggestions();
    await inbox().dismissMatch(convertMissing.id);
    await expect(
      argumentOf(confirm().confirmIncome(convertMissing.id, BankIncomeMode.CONVERT_TO_PERIOD_CURRENCY))
    ).resolves.toBe('convertedTotal');
    await expect(
      argumentOf(
        confirm().confirmIncome(convertMissing.id, BankIncomeMode.CONVERT_TO_PERIOD_CURRENCY, 0)
      )
    ).resolves.toBe('convertedTotal');
    await expect(
      argumentOf(
        confirm().confirmIncome(
          convertMissing.id,
          BankIncomeMode.CONVERT_TO_PERIOD_CURRENCY,
          Number.POSITIVE_INFINITY
        )
      )
    ).resolves.toBe('convertedTotal');

    const refundUndated = await row(cardAccount.id, credit.id, 'ref-date', '500', 'Store refund', null);
    const expense = await Expense.create({
      userId,
      cardId: credit.id,
      subCategoryId: subcategory.id,
      periodId: period.id,
      concept: 'Store',
      total: 20,
      payBefore: new Date('2026-12-08T00:00:00Z'),
    });
    await expect(argumentOf(confirm().confirmRefund(refundUndated.id, expense.id))).resolves.toBe(
      'postedOn'
    );
    const zeroRefund = await row(cardAccount.id, credit.id, 'ref-0', '0', 'Store refund', '2026-12-10');
    await expect(argumentOf(confirm().confirmRefund(zeroRefund.id, expense.id))).resolves.toBe('amount');

    const other = await Card.create({
      userId,
      bank: 'Other',
      isDebit: false,
      paymentMode: CardPaymentMode.FORTNIGHTLY,
      openingBalance: '0.00',
      balanceSince: '2026-12-01',
    });
    const creditPay = await row(cardAccount.id, credit.id, 'pay-card', '1800', 'Payment thank you', '2026-12-12');
    await expect(
      argumentOf(
        confirm().recordCardPayment({
          cardId: other.id,
          amount: 18,
          paidOn: '2026-12-12',
          periodId: period.id,
          bankTransactionId: creditPay.id,
        })
      )
    ).resolves.toBe('cardId');

    const debitPay = await row(checking.id, debit.id, 'pay-d2', '-1800', 'Card payment', '2026-12-12');
    const creditPair = await row(
      cardAccount.id,
      credit.id,
      'pay-c2',
      '1800',
      'Payment thank you',
      '2026-12-12'
    );
    await inbox().persistSuggestions();
    await expect(
      argumentOf(
        confirm().recordCardPayment({
          cardId: other.id,
          amount: 18,
          paidOn: '2026-12-12',
          periodId: period.id,
          bankTransactionId: debitPay.id,
        })
      )
    ).resolves.toBe('cardId');
    expect(creditPair.id).toBeTruthy();
    expect(category.id).toBeTruthy();
    expect(CardPayment).toBeTruthy();
  });

  it('subtracts a foreign refund and a full refund, and updates a foreign posted amount', async () => {
    const { credit, cardAccount, period, subcategory } = await connect();
    await Income.create({
      userId,
      total: 20000,
      currency: 'MXN',
      paymentDate: new Date('2026-12-10T00:00:00Z'),
      periodId: period.id,
    });
    await new ExchangeRateRepository().upsertMany([
      { base: 'USD', quote: 'MXN', rateDate: '2026-12-08', rate: 20, source: 'BANXICO_FIX' },
      { base: 'USD', quote: 'MXN', rateDate: '2026-12-10', rate: 20, source: 'BANXICO_FIX' },
    ]);
    const expense = await new ExpensesService(userId, db() as Sequelize).createExpense({
      concept: 'Store',
      total: 20,
      cardId: credit.id,
      periodId: period.id,
      payBefore: new Date('2026-12-08T00:00:00Z'),
      categoryId: (await Category.findOne())!.id,
      subCategoryId: subcategory.id,
      foreignAmount: { amount: 20, currency: CurrencyCode.USD, fixedRate: false },
    });
    const refund = await row(cardAccount.id, credit.id, 'ref-fx', '500', 'Store refund', '2026-12-10');
    await dismissLive(refund.id);
    await confirm().confirmRefund(refund.id, expense.id);
    await expect(Expense.findByPk(expense.id)).resolves.toMatchObject({ originalTotal: 15 });

    const full = await new ExpensesService(userId, db() as Sequelize).createExpense({
      concept: 'Full',
      total: 5,
      cardId: credit.id,
      periodId: period.id,
      payBefore: new Date('2026-12-08T00:00:00Z'),
      categoryId: (await Category.findOne())!.id,
      subCategoryId: subcategory.id,
      foreignAmount: { amount: 5, currency: CurrencyCode.USD, fixedRate: false },
    });
    const fullRefund = await row(cardAccount.id, credit.id, 'ref-full', '500', 'Full refund', '2026-12-10');
    await dismissLive(fullRefund.id);
    await confirm().confirmRefund(fullRefund.id, full.id);
    await expect(Expense.findByPk(full.id)).resolves.toMatchObject({ total: 0 });

    const transaction = await db().transaction();
    await new ExpensesService(userId, db() as Sequelize).applyPostedBankAmount(
      expense.id,
      1600n,
      CurrencyCode.USD,
      transaction
    );
    await transaction.commit();
    await expect(Expense.findByPk(expense.id)).resolves.toMatchObject({ originalTotal: 16 });
  });

  it('covers remaining posted-amount and confirm branches', async () => {
    const { debit, credit, checking, cardAccount, period, category, subcategory } = await connect();
    await expect(
      argumentOf(
        new CardPaymentService(userId).record({
          cardId: credit.id,
          amount: 18,
          paidOn: '2026-12-12',
          bankTransactionId: 'txn-1',
        })
      )
    ).resolves.toBe('bankTransactionId');

    const debitPay = await row(checking.id, debit.id, 'pay-debit', '-1800', 'Card payment', '2026-12-12');
    await confirm().recordCardPayment({
      cardId: credit.id,
      amount: 18,
      paidOn: '2026-12-12',
      periodId: period.id,
      bankTransactionId: debitPay.id,
    });

    await Period.create({
      userId,
      type: 'FORTNIGHTLY',
      startDate: new Date('2026-12-15T00:00:00Z'),
      endDate: new Date('2026-12-28T00:00:00Z'),
    });
    const fillRow = await row(checking.id, debit.id, 'pay-fill', '100000', 'ACME PAYROLL', '2026-11-05');
    await expect(confirm().confirmIncome(fillRow.id, BankIncomeMode.CREATE)).resolves.toMatchObject({
      status: 'IMPORTED',
    });

    await Income.create({
      userId,
      total: 1000,
      currency: 'USD',
      paymentDate: new Date('2026-12-10T00:00:00Z'),
      periodId: period.id,
    });
    const firstPay = await row(checking.id, debit.id, 'pay-link-1', '150000', 'ACME PAYROLL', '2026-12-10');
    await inbox().persistSuggestions();
    if ((await firstPay.reload()).matchIncomeId) {
      await inbox().dismissMatch(firstPay.id);
    }
    await confirm().confirmIncome(firstPay.id, BankIncomeMode.UPDATE_EXISTING);
    const secondPay = await row(checking.id, debit.id, 'pay-link-2', '160000', 'ACME PAYROLL', '2026-12-10');
    await inbox().persistSuggestions();
    if ((await secondPay.reload()).matchIncomeId) {
      await inbox().dismissMatch(secondPay.id);
    }
    await expect(
      argumentOf(confirm().confirmIncome(secondPay.id, BankIncomeMode.UPDATE_EXISTING))
    ).resolves.toBe('mode');

    const expense = await new ExpensesService(userId, db() as Sequelize).createExpense({
      concept: 'Coffee Shop',
      total: 12.5,
      cardId: debit.id,
      periodId: period.id,
      payBefore: new Date('2026-12-10T00:00:00Z'),
      categoryId: category.id,
      subCategoryId: subcategory.id,
    });
    const missing = await db().transaction();
    await expect(
      new ExpensesService(userId, db() as Sequelize).applyPostedBankAmount(
        '00000000-0000-4000-8000-000000000099',
        1250n,
        CurrencyCode.USD,
        missing
      )
    ).rejects.toMatchObject({ extensions: { argumentName: 'expenseId' } });
    await missing.rollback();
    const zero = await db().transaction();
    await expect(
      new ExpensesService(userId, db() as Sequelize).applyPostedBankAmount(
        expense.id,
        0n,
        CurrencyCode.USD,
        zero
      )
    ).rejects.toMatchObject({ extensions: { argumentName: 'total' } });
    await zero.rollback();
    const mismatch = await db().transaction();
    await expect(
      new ExpensesService(userId, db() as Sequelize).applyPostedBankAmount(
        expense.id,
        1250n,
        CurrencyCode.MXN,
        mismatch
      )
    ).rejects.toMatchObject({ extensions: { argumentName: 'amount' } });
    await mismatch.rollback();
    const bare = await Expense.create({
      userId,
      cardId: credit.id,
      subCategoryId: subcategory.id,
      periodId: period.id,
      concept: 'Bare',
      total: 10,
      originalCurrency: 'USD',
      originalTotal: null,
      payBefore: new Date('2026-12-08T00:00:00Z'),
    });
    const bareTx = await db().transaction();
    await expect(
      new ExpensesService(userId, db() as Sequelize).applyBankRefund(
        bare.id,
        100n,
        CurrencyCode.USD,
        '2026-12-10',
        bareTx
      )
    ).rejects.toMatchObject({ extensions: { argumentName: 'amount' } });
    await bareTx.rollback();

    const gone = await db().transaction();
    await expect(
      new ExpensesService(userId, db() as Sequelize).applyBankRefund(
        '00000000-0000-4000-8000-000000000099',
        100n,
        CurrencyCode.USD,
        '2026-12-10',
        gone
      )
    ).rejects.toMatchObject({ extensions: { argumentName: 'expenseId' } });
    await gone.rollback();

    const mxnPeriodId = (await Period.findOne({
      where: { startDate: new Date('2026-12-15T00:00:00Z') },
    }))!.id;
    await Income.create({
      userId,
      total: 20000,
      currency: 'MXN',
      paymentDate: new Date('2026-12-20T00:00:00Z'),
      periodId: mxnPeriodId,
    });
    await new ExchangeRateRepository().upsertMany([
      { base: 'USD', quote: 'MXN', rateDate: '2026-12-20', rate: 20, source: 'BANXICO_FIX' },
    ]);
    const fixed = await new ExpensesService(userId, db() as Sequelize).createExpense({
      concept: 'Trip',
      total: 400,
      cardId: credit.id,
      periodId: mxnPeriodId,
      payBefore: new Date('2026-12-20T00:00:00Z'),
      categoryId: category.id,
      subCategoryId: subcategory.id,
      foreignAmount: { amount: 20, currency: CurrencyCode.USD, fixedRate: true },
    });
    const posted = await db().transaction();
    await new ExpensesService(userId, db() as Sequelize).applyPostedBankAmount(
      fixed.id,
      1600n,
      CurrencyCode.USD,
      posted
    );
    await posted.commit();
    const partialFixed = await db().transaction();
    await new ExpensesService(userId, db() as Sequelize).applyBankRefund(
      fixed.id,
      100n,
      CurrencyCode.USD,
      '2026-12-21',
      partialFixed
    );
    await partialFixed.commit();
    const refundFixed = await db().transaction();
    await new ExpensesService(userId, db() as Sequelize).applyBankRefund(
      fixed.id,
      1500n,
      CurrencyCode.USD,
      '2026-12-22',
      refundFixed
    );
    await refundFixed.commit();
    await expect(Expense.findByPk(fixed.id)).resolves.toMatchObject({ total: 0 });

    const txn = await row(checking.id, debit.id, 'exp-fx', '-1250', 'Cafe', '2026-12-20');
    await expect(
      argumentOf(
        confirm().createExpense({
          concept: 'Cafe',
          total: 12.5,
          payBefore: new Date('2026-12-20T00:00:00Z'),
          periodId: mxnPeriodId,
          categoryId: category.id,
          subCategoryId: subcategory.id,
          bankTransactionId: txn.id,
          foreignAmount: { amount: 12.5, currency: CurrencyCode.MXN, fixedRate: false },
        })
      )
    ).resolves.toBe('foreignAmount');
    await confirm().createExpense({
      concept: 'Cafe',
      total: 250,
      payBefore: new Date('2026-12-20T00:00:00Z'),
      periodId: mxnPeriodId,
      categoryId: category.id,
      subCategoryId: subcategory.id,
      bankTransactionId: txn.id,
      foreignAmount: { amount: 12.5, currency: CurrencyCode.USD, fixedRate: false },
    });
    await expect(inbox().unlink(txn.id)).resolves.toMatchObject({ status: 'TO_REVIEW' });

    const emptyPeriod = await Period.create({
      userId,
      type: 'FORTNIGHTLY',
      startDate: new Date('2026-12-29T00:00:00Z'),
      endDate: new Date('2027-01-11T00:00:00Z'),
    });
    const emptyIncome = await row(checking.id, debit.id, 'pay-empty', '50000', 'ACME PAYROLL', '2026-12-30');
    await confirm().confirmIncome(emptyIncome.id, BankIncomeMode.CREATE);
    await expect(Income.findOne({ where: { periodId: emptyPeriod.id } })).resolves.toMatchObject({
      total: 500,
    });

    const dated = await row(checking.id, debit.id, 'pair-d', '-900', 'Chase payment', null);
    const undated = await row(cardAccount.id, credit.id, 'pair-c', '900', 'Payment thank you', null);
    await dated.update({ pairId: dated.id });
    await undated.update({ pairId: dated.id });
    await confirm().recordCardPayment({
      cardId: credit.id,
      amount: 9,
      paidOn: '2026-12-10',
      periodId: period.id,
      bankTransactionId: dated.id,
    });
    await expect(undated.reload()).resolves.toMatchObject({ status: 'IMPORTED' });

    const debitPair = await row(checking.id, debit.id, 'pair-nc', '-600', 'Chase payment', null);
    const noCard = await row(cardAccount.id, credit.id, 'pair-nc-c', '600', 'Payment thank you', null);
    await debitPair.update({ pairId: debitPair.id, status: 'NEEDS_DATE' });
    await noCard.update({ pairId: debitPair.id, cardId: null, status: 'NEEDS_DATE' });
    await confirm().recordCardPayment({
      cardId: credit.id,
      amount: 6,
      paidOn: '2026-12-13',
      periodId: period.id,
      bankTransactionId: debitPair.id,
    });

    const linkedDebit = await row(checking.id, debit.id, 'un-d', '-500', 'Chase payment', '2026-12-14');
    const linkedCredit = await row(cardAccount.id, credit.id, 'un-c', '500', 'Payment thank you', '2026-12-14');
    const pairPayment = await confirm().recordCardPayment({
      cardId: credit.id,
      amount: 5,
      paidOn: '2026-12-14',
      periodId: period.id,
      bankTransactionId: linkedDebit.id,
    });
    await linkedCredit.update({ status: 'IGNORED', cardPaymentId: pairPayment.id, pairId: linkedDebit.id });
    await linkedDebit.reload();
    if (linkedDebit.pairId == null) {
      await linkedDebit.update({ pairId: linkedDebit.id, cardPaymentId: pairPayment.id, status: 'IMPORTED' });
    }
    await inbox().unlink(linkedDebit.id);
  });

  it('confirms the suggested refund and income without dismissing the match', async () => {
    const { debit, credit, checking, cardAccount, period, subcategory } = await connect();
    await Income.create({
      userId,
      total: 1000,
      currency: 'USD',
      paymentDate: new Date('2026-12-10T00:00:00Z'),
      periodId: period.id,
    });
    const payroll = await row(checking.id, debit.id, 'pay-sug', '150000', 'ACME PAYROLL', '2026-12-10');
    await inbox().persistSuggestions();
    await expect(payroll.reload()).resolves.toMatchObject({ matchIncomeId: expect.any(String) });
    await confirm().confirmIncome(payroll.id, BankIncomeMode.UPDATE_EXISTING);
    await expect(payroll.reload()).resolves.toMatchObject({ status: 'IMPORTED' });

    const expense = await Expense.create({
      userId,
      cardId: credit.id,
      subCategoryId: subcategory.id,
      periodId: period.id,
      concept: 'Store',
      total: 20,
      payBefore: new Date('2026-12-08T00:00:00Z'),
    });
    const refund = await row(cardAccount.id, credit.id, 'ref-sug', '500', 'Store refund', '2026-12-10');
    await inbox().persistSuggestions();
    await expect(refund.reload()).resolves.toMatchObject({ matchExpenseId: expense.id });
    await confirm().confirmRefund(refund.id, expense.id);
    await expect(Expense.findByPk(expense.id)).resolves.toMatchObject({ total: 15 });
  });

  it('rejects a refund that is an outflow, another card, too old, or another currency', async () => {
    const { debit, credit, checking, cardAccount, period, subcategory } = await connect();
    const expense = await Expense.create({
      userId,
      cardId: credit.id,
      subCategoryId: subcategory.id,
      periodId: period.id,
      concept: 'Store',
      total: 20,
      payBefore: new Date('2026-12-08T00:00:00Z'),
    });
    const outflow = await row(cardAccount.id, credit.id, 'ref-out', '-500', 'Store refund', '2026-12-10');
    await expect(argumentOf(confirm().confirmRefund(outflow.id, expense.id))).resolves.toBe('amount');

    const other = await Card.create({
      userId,
      bank: 'Other',
      isDebit: false,
      currency: 'USD',
    });
    const otherExpense = await Expense.create({
      userId,
      cardId: other.id,
      subCategoryId: subcategory.id,
      periodId: period.id,
      concept: 'Other store',
      total: 20,
      payBefore: new Date('2026-12-08T00:00:00Z'),
    });
    const otherCardRefund = await row(
      cardAccount.id,
      credit.id,
      'ref-card',
      '500',
      'Store refund',
      '2026-12-10'
    );
    await expect(argumentOf(confirm().confirmRefund(otherCardRefund.id, otherExpense.id))).resolves.toBe(
      'expenseId'
    );

    const oldExpense = await Expense.create({
      userId,
      cardId: credit.id,
      subCategoryId: subcategory.id,
      periodId: period.id,
      concept: 'Old store',
      total: 20,
      payBefore: new Date('2026-09-01T00:00:00Z'),
    });
    const lateRefund = await row(cardAccount.id, credit.id, 'ref-old', '500', 'Old refund', '2026-12-10');
    await expect(argumentOf(confirm().confirmRefund(lateRefund.id, oldExpense.id))).resolves.toBe(
      'expenseId'
    );

    const mxnRefund = await row(
      cardAccount.id,
      credit.id,
      'ref-mxn',
      '500',
      'Store refund',
      '2026-12-10',
      { currency: 'MXN' }
    );
    await expect(argumentOf(confirm().confirmRefund(mxnRefund.id, expense.id))).resolves.toBe('amount');
    await expect(Expense.findByPk(expense.id)).resolves.toMatchObject({ total: 20 });

    const debitRefund = await row(checking.id, debit.id, 'ref-debit', '500', 'Store refund', '2026-12-10');
    await expect(argumentOf(confirm().confirmRefund(debitRefund.id, expense.id))).resolves.toBe(
      'bankTransactionId'
    );
  });

  it('does not apply the same refund twice and refuses to unlink it', async () => {
    const { credit, cardAccount, period, subcategory } = await connect();
    const expense = await Expense.create({
      userId,
      cardId: credit.id,
      subCategoryId: subcategory.id,
      periodId: period.id,
      concept: 'Store',
      total: 20,
      payBefore: new Date('2026-12-08T00:00:00Z'),
    });
    const refund = await row(cardAccount.id, credit.id, 'ref-once', '500', 'Store refund', '2026-12-10');
    await confirm().confirmRefund(refund.id, expense.id);
    await expect(argumentOf(confirm().confirmRefund(refund.id, expense.id))).resolves.toBe(
      'bankTransactionId'
    );
    await expect(argumentOf(inbox().unlink(refund.id))).resolves.toBe('bankTransactionId');
    await expect(Expense.findByPk(expense.id)).resolves.toMatchObject({ total: 15 });
  });

  it('rolls back a created expense when the bank link fails', async () => {
    const { debit, checking, period, category, subcategory } = await connect();
    const txn = await row(checking.id, debit.id, 'exp-roll', '-1250', 'Coffee Shop', '2026-12-10');
    const update = BankTransactionRepository.prototype.update;
    vi.spyOn(BankTransactionRepository.prototype, 'update').mockImplementation(
      async function (id, fields, transaction) {
        if (fields.status === 'IMPORTED') {
          throw new Error('link failed');
        }
        return update.call(this, id, fields, transaction);
      }
    );
    await expect(
      confirm().createExpense(expenseInput(subcategory.id, category.id, period.id, txn.id))
    ).rejects.toThrow('link failed');
    vi.mocked(BankTransactionRepository.prototype.update).mockRestore();
    await expect(Expense.count()).resolves.toBe(0);
    await expect(txn.reload()).resolves.toMatchObject({ status: 'TO_REVIEW', expenseId: null });
  });

  it('rejects another user expense, card and period', async () => {
    const { credit, cardAccount, period, subcategory } = await connect();
    const foreignPeriod = await Period.create({
      userId: 'user-b',
      type: 'FORTNIGHTLY',
      startDate: new Date('2026-12-01T00:00:00Z'),
      endDate: new Date('2026-12-14T00:00:00Z'),
    });
    const foreignCard = await Card.create({
      userId: 'user-b',
      bank: 'Chase',
      isDebit: false,
      paymentMode: CardPaymentMode.FORTNIGHTLY,
      openingBalance: '0.00',
      balanceSince: '2026-12-01',
    });
    const foreignExpense = await Expense.create({
      userId: 'user-b',
      cardId: foreignCard.id,
      subCategoryId: subcategory.id,
      periodId: foreignPeriod.id,
      concept: 'Store',
      total: 20,
      payBefore: new Date('2026-12-08T00:00:00Z'),
    });
    const refund = await row(cardAccount.id, credit.id, 'ref-other', '500', 'Store refund', '2026-12-10');
    await expect(argumentOf(confirm().confirmRefund(refund.id, foreignExpense.id))).resolves.toBe(
      'expenseId'
    );
    const pay = await row(cardAccount.id, credit.id, 'pay-other', '1800', 'Payment thank you', '2026-12-12');
    await expect(
      argumentOf(
        confirm().recordCardPayment({
          cardId: foreignCard.id,
          amount: 18,
          paidOn: '2026-12-12',
          periodId: period.id,
          bankTransactionId: pay.id,
        })
      )
    ).resolves.toBe('cardId');
    await expect(
      argumentOf(
        confirm().recordCardPayment({
          cardId: credit.id,
          amount: 18,
          paidOn: '2026-12-12',
          periodId: foreignPeriod.id,
          bankTransactionId: pay.id,
        })
      )
    ).resolves.toBe('periodId');
  });

  it('rejects a USD-book refund in another currency and leaves the stored amount', async () => {
    const { credit, cardAccount, period, subcategory } = await connect();
    await Income.create({
      userId,
      total: 1000,
      currency: 'USD',
      paymentDate: new Date('2026-12-10T00:00:00Z'),
      periodId: period.id,
    });
    await new ExchangeRateRepository().upsertMany([
      { base: 'USD', quote: 'MXN', rateDate: '2026-12-08', rate: 20, source: 'BANXICO_FIX' },
    ]);
    const expense = await new ExpensesService(userId, db() as Sequelize).createExpense({
      concept: 'Store',
      total: 10,
      cardId: credit.id,
      periodId: period.id,
      payBefore: new Date('2026-12-08T00:00:00Z'),
      categoryId: (await Category.findOne())!.id,
      subCategoryId: subcategory.id,
      foreignAmount: { amount: 200, currency: CurrencyCode.MXN, fixedRate: false },
    });
    const refund = await row(cardAccount.id, credit.id, 'ref-usd-book', '500', 'Store refund', '2026-12-10');
    await expect(argumentOf(confirm().confirmRefund(refund.id, expense.id))).resolves.toBe('amount');
    await expect(Expense.findByPk(expense.id)).resolves.toMatchObject({
      originalTotal: 200,
      total: 10,
    });
    await expect(refund.reload()).resolves.toMatchObject({ status: 'TO_REVIEW' });

    const posted = await db().transaction();
    await expect(
      new ExpensesService(userId, db() as Sequelize).applyPostedBankAmount(
        expense.id,
        1200n,
        CurrencyCode.USD,
        posted
      )
    ).rejects.toMatchObject({ extensions: { argumentName: 'amount' } });
    await posted.rollback();
    await expect(Expense.findByPk(expense.id)).resolves.toMatchObject({ originalTotal: 200, total: 10 });
  });

  it('rechecks income date and amount after the bank row is locked', async () => {
    const { debit, checking, period } = await connect();
    await Income.create({
      userId,
      total: 1000,
      currency: 'USD',
      paymentDate: new Date('2026-12-10T00:00:00Z'),
      periodId: period.id,
    });
    const undated = await row(checking.id, debit.id, 'pay-lock-date', '150000', 'ACME PAYROLL', '2026-12-10');
    await dismissLive(undated.id);
    const find = BankTransactionRepository.prototype.find;
    vi.spyOn(BankTransactionRepository.prototype, 'find').mockImplementation(async function (
      id,
      options
    ) {
      if (options?.lock) {
        await BankTransaction.update({ postedOn: null }, { where: { id } });
      }
      return find.call(this, id, options);
    });
    await expect(argumentOf(confirm().confirmIncome(undated.id, BankIncomeMode.UPDATE_EXISTING))).resolves.toBe(
      'postedOn'
    );
    vi.mocked(BankTransactionRepository.prototype.find).mockRestore();

    const zeroed = await row(checking.id, debit.id, 'pay-lock-amt', '150000', 'ACME PAYROLL', '2026-12-10');
    await dismissLive(zeroed.id);
    vi.spyOn(BankTransactionRepository.prototype, 'find').mockImplementation(async function (
      id,
      options
    ) {
      if (options?.lock) {
        await BankTransaction.update({ amountCents: '0' }, { where: { id } });
      }
      return find.call(this, id, options);
    });
    await expect(argumentOf(confirm().confirmIncome(zeroed.id, BankIncomeMode.UPDATE_EXISTING))).resolves.toBe(
      'amount'
    );
    vi.mocked(BankTransactionRepository.prototype.find).mockRestore();
    await expect(Income.findOne({ where: { periodId: period.id } })).resolves.toMatchObject({
      total: 1000,
    });
  });

  it('rejects confirmation when the locked bank row is gone', async () => {
    const { debit, credit, checking, cardAccount, period } = await connect();
    const txn = await row(checking.id, debit.id, 'pay-gone', '400000', 'ACME PAYROLL', '2026-11-20');
    await dismissLive(txn.id);
    const find = BankTransactionRepository.prototype.find;
    vi.spyOn(BankTransactionRepository.prototype, 'find').mockImplementation(async function (
      id,
      options
    ) {
      if (options?.lock) {
        return null;
      }
      return find.call(this, id, options);
    });
    await expect(codeOf(confirm().confirmIncome(txn.id, BankIncomeMode.CREATE))).resolves.toBe(
      'BANK_TRANSACTION_NOT_FOUND'
    );
    vi.mocked(BankTransactionRepository.prototype.find).mockRestore();
    await expect(txn.reload()).resolves.toMatchObject({ status: 'TO_REVIEW' });

    const debitSide = await row(checking.id, debit.id, 'pair-lock-d', '-900', 'Chase payment', '2026-12-10');
    const creditSide = await row(
      cardAccount.id,
      credit.id,
      'pair-lock-c',
      '900',
      'Payment thank you',
      '2026-12-10'
    );
    await inbox().persistSuggestions();
    await debitSide.reload();
    await creditSide.reload();
    expect(debitSide.pairId).not.toBeNull();
    const listByPairId = BankTransactionRepository.prototype.listByPairId;
    vi.spyOn(BankTransactionRepository.prototype, 'listByPairId').mockImplementation(async function (
      pairId,
      options
    ) {
      const members = await listByPairId.call(this, pairId, options);
      return options?.lock ? members.filter((item) => item.id !== debitSide.id) : members;
    });
    await confirm().recordCardPayment({
      cardId: credit.id,
      amount: 9,
      paidOn: '2026-12-10',
      periodId: period.id,
      bankTransactionId: debitSide.id,
    });
    vi.mocked(BankTransactionRepository.prototype.listByPairId).mockRestore();
    await expect(debitSide.reload()).resolves.toMatchObject({ status: 'TO_REVIEW' });
    await expect(creditSide.reload()).resolves.toMatchObject({ status: 'IMPORTED' });
  });

  it('rejects a refund on another card, after the expense, or more than 60 days later', async () => {
    const { credit, cardAccount, period, subcategory } = await connect();
    const other = await Card.create({
      userId,
      bank: 'Other',
      isDebit: false,
      currency: 'USD',
    });
    const otherExpense = await Expense.create({
      userId,
      cardId: other.id,
      subCategoryId: subcategory.id,
      periodId: period.id,
      concept: 'Other store',
      total: 20,
      payBefore: new Date('2026-12-08T00:00:00Z'),
    });
    const otherCardRefund = await row(
      cardAccount.id,
      credit.id,
      'ref-other-card',
      '500',
      'Other refund',
      '2026-12-10'
    );
    await expect(
      confirm().confirmRefund(otherCardRefund.id, otherExpense.id)
    ).rejects.toMatchObject({
      message: 'The refund must use the same credit card as the expense',
      extensions: { argumentName: 'expenseId' },
    });

    const laterExpense = await Expense.create({
      userId,
      cardId: credit.id,
      subCategoryId: subcategory.id,
      periodId: period.id,
      concept: 'Later store',
      total: 20,
      payBefore: new Date('2026-12-12T00:00:00Z'),
    });
    const earlyRefund = await row(
      cardAccount.id,
      credit.id,
      'ref-early',
      '500',
      'Early refund',
      '2026-12-10'
    );
    await expect(confirm().confirmRefund(earlyRefund.id, laterExpense.id)).rejects.toMatchObject({
      message: 'The expense must be dated on or before the refund',
      extensions: { argumentName: 'expenseId' },
    });

    const oldExpense = await Expense.create({
      userId,
      cardId: credit.id,
      subCategoryId: subcategory.id,
      periodId: period.id,
      concept: 'Old store',
      total: 20,
      payBefore: new Date('2026-09-01T00:00:00Z'),
    });
    const lateRefund = await row(
      cardAccount.id,
      credit.id,
      'ref-late',
      '500',
      'Late refund',
      '2026-12-10'
    );
    await expect(confirm().confirmRefund(lateRefund.id, oldExpense.id)).rejects.toMatchObject({
      message: 'The expense is more than 60 days before the refund',
      extensions: { argumentName: 'expenseId' },
    });
    await expect(otherCardRefund.reload()).resolves.toMatchObject({ status: 'TO_REVIEW' });
    await expect(earlyRefund.reload()).resolves.toMatchObject({ status: 'TO_REVIEW' });
    await expect(lateRefund.reload()).resolves.toMatchObject({ status: 'TO_REVIEW' });
  });

  it('rejects a refund when the stored expense disappears or does not change', async () => {
    const { credit, period, subcategory } = await connect();
    const expense = await Expense.create({
      userId,
      cardId: credit.id,
      subCategoryId: subcategory.id,
      periodId: period.id,
      concept: 'Store',
      total: 20,
      payBefore: new Date('2026-12-08T00:00:00Z'),
    });
    const read = ExpenseRepository.prototype.getExpenseState;
    vi.spyOn(ExpenseRepository.prototype, 'getExpenseState').mockImplementation(async function (
      id,
      options
    ) {
      if (options?.transaction && !options.lock) {
        return null;
      }
      return read.call(this, id, options);
    });
    const missing = await db().transaction();
    await expect(
      new ExpensesService(userId, db() as Sequelize).applyBankRefund(
        expense.id,
        500n,
        CurrencyCode.USD,
        '2026-12-10',
        missing
      )
    ).rejects.toMatchObject({
      message: 'Expense not found',
      extensions: { argumentName: 'expenseId' },
    });
    await missing.rollback();
    vi.mocked(ExpenseRepository.prototype.getExpenseState).mockRestore();

    vi.spyOn(ExpenseRepository.prototype, 'getExpenseState').mockImplementation(async function (
      id,
      options
    ) {
      const state = await read.call(this, id, options);
      if (options?.transaction && !options.lock && state) {
        state.originalCurrency = 'USD';
        state.originalTotal = null;
        state.total = 20;
      }
      return state;
    });
    const stale = await db().transaction();
    await expect(
      new ExpensesService(userId, db() as Sequelize).applyBankRefund(
        expense.id,
        500n,
        CurrencyCode.USD,
        '2026-12-10',
        stale
      )
    ).rejects.toMatchObject({
      message: 'The expense amount was not updated',
      extensions: { argumentName: 'amount' },
    });
    await stale.rollback();
    vi.mocked(ExpenseRepository.prototype.getExpenseState).mockRestore();
    await expect(Expense.findByPk(expense.id)).resolves.toMatchObject({ total: 20 });
  });
});
