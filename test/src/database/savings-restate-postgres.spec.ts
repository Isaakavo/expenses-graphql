import { Sequelize } from 'sequelize';
import { associateModels } from '../../../src/models/associations.js';
import { initModels } from '../../../src/models/init-models.js';
import {
  Category,
  Expense,
  Goal,
  SavingsFund,
  SavingsMovement,
  SubCategory,
} from '../../../src/models/index.js';
import {
  CurrencyCode,
  FixedExpenseFrequency,
  GoalKind,
  GoalRole,
  RecurrenceScope,
} from '../../../src/generated/graphql.js';
import { ExchangeRateRepository } from '../../../src/repository/exchange-rate-repository.js';
import { UserSettingsRepository } from '../../../src/repository/user-settings-repository.js';
import { ExchangeRateService } from '../../../src/service/exchange-rate-service.js';
import { ExpensesService } from '../../../src/service/expenses-service.js';
import { GoalService } from '../../../src/service/goal-service.js';
import { RecurrenceService } from '../../../src/service/recurrence-service.js';
import { SavingsService } from '../../../src/service/savings-service.js';
import { uniqueDbName } from '../repository/postgres-test-db.js';

const url = process.env.CURRENCY_MIGRATION_TEST_URL;
const dbName = uniqueDbName('savings_restate_test');
const userId = '11111111-1111-4111-8111-111111111111';
const periodId = '00000000-0000-4000-8000-000000000001';
const { MXN, USD } = CurrencyCode;

describe.skipIf(!url)('savings ledger locking and restatement on Postgres', () => {
  let admin: Sequelize;
  let db: Sequelize;
  let today: string;
  let savingsSubId: string;

  const day = (date: string) => new Date(`${date}T00:00:00Z`);
  const savingsFor = () => {
    const service = new SavingsService(userId, db, () => day(today));
    Object.assign(service, {
      exchangeRates: new ExchangeRateService({
        repository: new ExchangeRateRepository(),
        fetchRates: async () => [],
        now: () => day(today),
      }),
    });
    return service;
  };
  const expensesFor = () => {
    const service = new ExpensesService(userId, db);
    Object.assign(service, { savingsService: savingsFor() });
    return service;
  };
  const goalsFor = () => {
    const service = new GoalService(userId, db);
    Object.assign(service, { savingsService: savingsFor() });
    return service;
  };
  const expenseInput = (values: Record<string, unknown> = {}) => ({
    concept: 'Ahorro',
    total: 10000,
    periodId,
    categoryId: 'unused',
    subCategoryId: savingsSubId,
    ...values,
    payBefore: day((values.payBefore as string) ?? '2026-11-20'),
  });
  const newFund = (values: Partial<Parameters<SavingsService['createFund']>[0]> = {}) =>
    savingsFor().createFund({
      name: 'Ahorros',
      currency: MXN,
      openingBalance: 10000,
      openingDate: '2026-11-05',
      annualRate: 12,
      ...values,
    });
  const interestOf = async (fundId: string) =>
    (await savingsFor().getLedger(fundId)).movements
      .filter((movement) => movement.auto)
      .map((movement) => movement.amount);
  const expectCode = async (promise: Promise<unknown>, code: string, argumentName?: string) =>
    expect(promise).rejects.toMatchObject({
      extensions: argumentName ? { code, argumentName } : { code },
    });

  beforeAll(async () => {
    admin = new Sequelize(url!, { logging: false });
    await admin.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin.query(`CREATE DATABASE ${dbName}`);
    db = new Sequelize(url!.replace(/\/[^/]*$/, `/${dbName}`), { logging: false });
    initModels(db);
    associateModels();
  });

  afterAll(async () => {
    await db?.close();
    await admin?.query(`DROP DATABASE IF EXISTS ${dbName}`);
    await admin?.close();
  });

  beforeEach(async () => {
    today = '2027-02-10';
    await db.sync({ force: true });
    await db.query('ALTER TABLE expenses DROP CONSTRAINT IF EXISTS expenses_period_id_fkey');
    const financial = await Category.create({ name: 'FINANCIAL', userId: null });
    savingsSubId = (await SubCategory.create({ name: 'SAVINGS', key: 'SAVINGS', userId: null, categoryId: financial.id })).id;
    await new ExchangeRateRepository().upsertMany([
      { base: USD, quote: MXN, rateDate: '2026-11-02', rate: 20, source: 'BANXICO_FIX' },
    ]);
    await new UserSettingsRepository(userId).setDefaultCurrency(MXN);
  });

  it('serves concurrent readers of funds with pending interest without exhausting the pool', async () => {
    const pesos = await newFund();
    const spare = await newFund({ name: 'Extra' });
    const dollars = await newFund({ name: 'Dólares', currency: USD, openingBalance: 500 });
    await savingsFor().transfer({ fromFundId: pesos.id, toFundId: spare.id, amount: 1000, date: '2026-11-10' });
    await Expense.create({
      userId,
      concept: 'Ahorro',
      periodId,
      subCategoryId: savingsSubId,
      currency: MXN,
      total: 2000,
      payBefore: day('2026-11-15'),
      savingsFundId: dollars.id,
    });
    const funds = [pesos.id, spare.id, dollars.id];

    const started = Date.now();
    await Promise.all(
      [...funds, ...funds, ...funds].map((fundId, i) =>
        i % 2 === 0 ? savingsFor().getLedger(fundId) : savingsFor().getSummary(fundId)
      )
    );
    const elapsed = Date.now() - started;

    expect(elapsed).toBeLessThan(10000);
    const posted = await SavingsMovement.findAll({ where: { auto: true }, raw: true });
    expect(posted).toHaveLength(9);
    expect(new Set(posted.map((movement) => `${movement.fundId}:${movement.periodMonth}`)).size).toBe(9);
    await expect(interestOf(dollars.id)).resolves.toEqual([600n, 606n, 612n]);
  }, 30000);

  it('restates interest when a SAVINGS expense is created, moved and deleted', async () => {
    const fund = await newFund();
    await expect(interestOf(fund.id)).resolves.toEqual([10000n, 10100n, 10201n]);

    const created = await expensesFor().createExpense(expenseInput({ savingsFundId: fund.id }));
    await expect(interestOf(fund.id)).resolves.toEqual([20000n, 20200n, 20402n]);

    await expensesFor().updateExpense(created.id, { payBefore: day('2026-12-20') });
    await expect(interestOf(fund.id)).resolves.toEqual([10000n, 20100n, 20301n]);

    await expensesFor().deleteExpense(created.id);
    await expect(interestOf(fund.id)).resolves.toEqual([10000n, 10100n, 10201n]);
  });

  it('restates both funds when an expense moves between funds', async () => {
    const pesos = await newFund();
    const spare = await newFund({ name: 'Extra' });
    const created = await expensesFor().createExpense(expenseInput({ savingsFundId: pesos.id }));
    await expect(interestOf(pesos.id)).resolves.toEqual([20000n, 20200n, 20402n]);
    await expect(interestOf(spare.id)).resolves.toEqual([10000n, 10100n, 10201n]);

    await expensesFor().updateExpense(created.id, { payBefore: day('2026-11-20'), savingsFundId: spare.id });

    await expect(interestOf(pesos.id)).resolves.toEqual([10000n, 10100n, 10201n]);
    await expect(interestOf(spare.id)).resolves.toEqual([20000n, 20200n, 20402n]);
  });

  it('restates interest when a series of contributions is deleted', async () => {
    const fund = await newFund();
    const trip = await Goal.create({ userId, name: 'Viaje', currency: MXN, startDate: '2026-11-01', fundId: fund.id });
    const [first] = await expensesFor().createFixedExpenses({
      concept: 'Viaje',
      total: 10000,
      payBefore: day('2026-11-20'),
      categoryId: 'unused',
      subCategoryId: savingsSubId,
      goalId: trip.id,
      goalRole: GoalRole.CONTRIBUTION,
      numberOfRepetitions: 2,
      frequency: FixedExpenseFrequency.MONTHLY,
    });
    await expect(interestOf(fund.id)).resolves.toEqual([20000n, 30200n, 30502n]);

    await new RecurrenceService(userId, db).deleteExpense(first.id, RecurrenceScope.ALL);

    await expect(interestOf(fund.id)).resolves.toEqual([10000n, 10100n, 10201n]);
  });

  it('restates interest when a reimbursement is added, moved and deleted', async () => {
    const fund = await newFund();
    const event = await Goal.create({
      userId,
      name: 'Viaje',
      kind: GoalKind.REIMBURSABLE,
      currency: MXN,
      startDate: '2026-11-01',
      fundId: fund.id,
    });
    await expect(interestOf(fund.id)).resolves.toEqual([10000n, 10100n, 10201n]);

    const added = await goalsFor().addReimbursement({ goalId: event.id, amount: 10000, receivedOn: '2026-11-20' });
    await expect(interestOf(fund.id)).resolves.toEqual([20000n, 20200n, 20402n]);

    await goalsFor().updateReimbursement({ id: added.id, amount: 10000, receivedOn: '2026-12-20' });
    await expect(interestOf(fund.id)).resolves.toEqual([10000n, 20100n, 20301n]);

    await goalsFor().deleteReimbursement(added.id);
    await expect(interestOf(fund.id)).resolves.toEqual([10000n, 10100n, 10201n]);
  });

  it('restates both funds when a goal moves to another fund', async () => {
    const pesos = await newFund();
    const spare = await newFund({ name: 'Extra' });
    const trip = await Goal.create({ userId, name: 'Viaje', currency: MXN, startDate: '2026-11-01', fundId: pesos.id, targetAmount: 50000 });
    await expensesFor().createExpense(expenseInput({ goalId: trip.id, goalRole: GoalRole.CONTRIBUTION }));
    await expect(interestOf(pesos.id)).resolves.toEqual([20000n, 20200n, 20402n]);
    await expect(interestOf(spare.id)).resolves.toEqual([10000n, 10100n, 10201n]);

    await goalsFor().updateGoal({
      id: trip.id,
      name: 'Viaje',
      targetAmount: 50000,
      startDate: '2026-11-01',
      fundId: spare.id,
    });

    await expect(interestOf(pesos.id)).resolves.toEqual([10000n, 10100n, 10201n]);
    await expect(interestOf(spare.id)).resolves.toEqual([20000n, 20200n, 20402n]);
  });

  it('keeps the contributions of a deleted goal in its fund', async () => {
    today = '2026-12-20';
    const fund = await newFund({ openingDate: '2026-12-05', annualRate: null });
    const trip = await Goal.create({ userId, name: 'Viaje', currency: MXN, startDate: '2026-11-01', fundId: fund.id, targetAmount: 5000 });
    const contribution = await expensesFor().createExpense(
      expenseInput({ total: 500, payBefore: '2026-12-10', goalId: trip.id, goalRole: GoalRole.CONTRIBUTION })
    );
    const spending = await expensesFor().createExpense(
      expenseInput({ total: 200, payBefore: '2026-12-11', goalId: trip.id, goalRole: GoalRole.SPENDING })
    );
    await expect(savingsFor().getSummary(fund.id)).resolves.toMatchObject({ balance: 1030000n });

    await goalsFor().deleteGoal(trip.id);

    await expect(savingsFor().getSummary(fund.id)).resolves.toMatchObject({ balance: 1050000n });
    expect((await Expense.findByPk(contribution.id)).savingsFundId).toBe(fund.id);
    expect((await Expense.findByPk(spending.id)).savingsFundId).toBeNull();
  });

  it('restates interest after deleting a goal and keeps its contributions', async () => {
    const fund = await newFund();
    const trip = await Goal.create({ userId, name: 'Viaje', currency: MXN, startDate: '2026-11-01', fundId: fund.id, targetAmount: 50000 });
    await expensesFor().createExpense(expenseInput({ goalId: trip.id, goalRole: GoalRole.CONTRIBUTION }));
    await expensesFor().createExpense(
      expenseInput({ total: 5000, payBefore: '2026-12-15', goalId: trip.id, goalRole: GoalRole.SPENDING })
    );
    await expect(interestOf(fund.id)).resolves.toEqual([20000n, 15200n, 15352n]);

    await goalsFor().deleteGoal(trip.id);

    await expect(interestOf(fund.id)).resolves.toEqual([20000n, 20200n, 20402n]);
  });

  it('moves the contributions of a goal in an archived fund to the default fund', async () => {
    today = '2026-12-20';
    const main = await newFund({ openingDate: '2026-12-05', annualRate: null });
    const old = await newFund({ name: 'Viejo', openingBalance: 0, openingDate: '2026-12-05', annualRate: null });
    const trip = await Goal.create({ userId, name: 'Viaje', currency: MXN, startDate: '2026-11-01', endDate: '2026-12-01', fundId: old.id, targetAmount: 5000 });
    await savingsFor().archiveFund(old.id);
    const contribution = await Expense.create({
      userId,
      concept: 'Viaje',
      periodId,
      subCategoryId: savingsSubId,
      currency: MXN,
      total: 500,
      payBefore: day('2026-12-10'),
      goalId: trip.id,
      goalRole: GoalRole.CONTRIBUTION,
    });

    await goalsFor().deleteGoal(trip.id);

    expect((await Expense.findByPk(contribution.id)).savingsFundId).toBe(main.id);
    await expect(savingsFor().getSummary(main.id)).resolves.toMatchObject({ balance: 1050000n });
  });

  it('keeps the default fund as is when it is unarchived', async () => {
    const fund = await newFund();

    await expect(savingsFor().unarchiveFund(fund.id)).resolves.toMatchObject({
      id: fund.id,
      isDefault: true,
      archived: false,
    });
  });

  it('creates many expenses at once in a period without income without exhausting the pool', async () => {
    today = '2026-12-20';
    await newFund({ openingDate: '2026-12-05', annualRate: null });
    const started = Date.now();
    await Promise.all(
      Array(12)
        .fill(null)
        .map((_, i) => expensesFor().createExpense(expenseInput({ concept: `Gasto ${i}`, total: 10 + i }))),
    );
    expect(Date.now() - started).toBeLessThan(10000);
    expect(await Expense.count({ where: { userId } })).toBe(12);
  }, 30000);

  it('rejects expenses that would change an archived fund but allows text edits, moving out and deleting', async () => {
    today = '2026-12-20';
    const open = await newFund({ openingDate: '2026-12-05', annualRate: null });
    const old = await newFund({ name: 'Viejo', openingBalance: 0, openingDate: '2026-12-05', annualRate: null });
    const trip = await Goal.create({ userId, name: 'Viaje', currency: MXN, startDate: '2026-11-01', endDate: '2026-12-01', fundId: old.id, targetAmount: 5000 });
    await savingsFor().archiveFund(old.id);
    const stranded = await Expense.create({
      userId,
      concept: 'Ahorro',
      periodId,
      subCategoryId: savingsSubId,
      currency: MXN,
      total: 500,
      payBefore: day('2026-12-10'),
      savingsFundId: old.id,
    });

    await expectCode(
      expensesFor().createExpense(expenseInput({ goalId: trip.id, goalRole: GoalRole.CONTRIBUTION })),
      'VALIDATION_ERROR',
      'goalId'
    );
    await expectCode(
      expensesFor().createExpense(expenseInput({ goalId: trip.id, goalRole: GoalRole.SPENDING })),
      'VALIDATION_ERROR',
      'goalId'
    );
    await expectCode(
      expensesFor().createFixedExpenses({
        concept: 'Viaje',
        total: 100,
        payBefore: day('2026-12-15'),
        categoryId: 'unused',
        subCategoryId: savingsSubId,
        goalId: trip.id,
        goalRole: GoalRole.CONTRIBUTION,
        numberOfRepetitions: 2,
        frequency: FixedExpenseFrequency.MONTHLY,
      }),
      'VALIDATION_ERROR',
      'goalId'
    );
    await expectCode(
      expensesFor().updateExpense(String(stranded.id), { total: 600 }),
      'VALIDATION_ERROR',
      'savingsFundId'
    );
    await expectCode(
      expensesFor().updateExpense(String(stranded.id), { payBefore: day('2026-12-11') }),
      'VALIDATION_ERROR',
      'savingsFundId'
    );
    expect(await Expense.count({ where: { goalId: trip.id } })).toBe(0);
    expect(Number((await Expense.findByPk(stranded.id)).total)).toBe(500);

    await expensesFor().updateExpense(String(stranded.id), { concept: 'Otro', payBefore: day('2026-12-10') });
    expect((await Expense.findByPk(stranded.id)).concept).toBe('Otro');

    await expensesFor().updateExpense(String(stranded.id), { concept: 'Mismo día', payBefore: new Date('2026-12-10T15:00:00Z') });
    expect((await Expense.findByPk(stranded.id)).concept).toBe('Mismo día');

    const foreign = await Expense.create({
      userId,
      concept: 'En dólares',
      periodId,
      subCategoryId: savingsSubId,
      currency: MXN,
      total: 2000,
      originalCurrency: USD,
      originalTotal: 100,
      fixedRate: true,
      payBefore: day('2026-12-10'),
      savingsFundId: old.id,
    });
    await expensesFor().updateExpense(String(foreign.id), {
      concept: 'Renombrado',
      total: 2000,
      payBefore: day('2026-12-10'),
      foreignAmount: { amount: 100, currency: USD, fixedRate: true },
    });
    expect((await Expense.findByPk(foreign.id)).concept).toBe('Renombrado');
    await expectCode(
      expensesFor().updateExpense(String(foreign.id), {
        total: 2400,
        payBefore: day('2026-12-10'),
        foreignAmount: { amount: 120, currency: USD, fixedRate: true },
      }),
      'VALIDATION_ERROR',
      'savingsFundId'
    );

    await expensesFor().updateExpense(String(stranded.id), { savingsFundId: open.id });
    expect((await Expense.findByPk(stranded.id)).savingsFundId).toBe(open.id);
    await expectCode(
      expensesFor().updateExpense(String(stranded.id), { savingsFundId: old.id }),
      'VALIDATION_ERROR',
      'savingsFundId'
    );

    await expect(expensesFor().deleteExpense(String(stranded.id))).resolves.toBe(true);
    expect(await SavingsFund.count({ where: { id: old.id } })).toBe(1);
  });
});
