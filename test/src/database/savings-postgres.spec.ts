import { Sequelize } from 'sequelize';
import { associateModels } from '../../../src/models/associations.js';
import { initModels } from '../../../src/models/init-models.js';
import {
  Category,
  Expense,
  Goal,
  GoalReimbursement,
  SavingsFund,
  SavingsMovement,
  SubCategory,
} from '../../../src/models/index.js';
import {
  CurrencyCode,
  GoalKind,
  SavingsDirection,
  SavingsMovementKind,
  SavingsMovementSource,
} from '../../../src/generated/graphql.js';
import { ExchangeRateRepository } from '../../../src/repository/exchange-rate-repository.js';
import { ExchangeRateService } from '../../../src/service/exchange-rate-service.js';
import { SavingsService } from '../../../src/service/savings-service.js';
import { SavingsMovementDTO } from '../../../src/dto/index.js';
import { uniqueDbName } from '../repository/postgres-test-db.js';

const url = process.env.CURRENCY_MIGRATION_TEST_URL;
const dbName = uniqueDbName('savings_ledger_test');
const userId = '11111111-1111-4111-8111-111111111111';
const otherUserId = '22222222-2222-4222-8222-222222222222';
const periodId = '00000000-0000-4000-8000-000000000001';
const { MXN, USD } = CurrencyCode;

describe.skipIf(!url)('savings ledger on Postgres', () => {
  let admin: Sequelize;
  let db: Sequelize;
  let today: string;
  let savingsSubId: string;
  let rentSubId: string;

  const day = (date: string) => new Date(`${date}T00:00:00Z`);
  const serviceFor = (user = userId) => {
    const service = new SavingsService(user, db, () => day(today));
    Object.assign(service, {
      exchangeRates: new ExchangeRateService({
        repository: new ExchangeRateRepository(),
        fetchRates: async () => [],
        now: () => day(today),
      }),
    });
    return service;
  };
  const expense = (values: Record<string, unknown>) =>
    Expense.create({
      userId,
      concept: 'Ahorro',
      periodId,
      subCategoryId: savingsSubId,
      currency: MXN,
      ...values,
      payBefore: day(values.payBefore as string),
    });
  const goal = (values: Record<string, unknown>) =>
    Goal.create({ userId, name: 'Vacaciones', currency: MXN, startDate: '2026-11-01', ...values });
  const view = (movements: SavingsMovementDTO[]) =>
    movements.map(({ source, direction, amount, date }) => ({ source, direction, amount, date }));
  const newFund = (service: SavingsService, values: Partial<Parameters<SavingsService['createFund']>[0]> = {}) =>
    service.createFund({
      name: 'Ahorros',
      currency: MXN,
      openingBalance: 10000,
      openingDate: '2026-12-05',
      ...values,
    });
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
    today = '2026-12-20';
    await db.sync({ force: true });
    await db.query('ALTER TABLE expenses DROP CONSTRAINT IF EXISTS expenses_period_id_fkey');
    const financial = await Category.create({ name: 'FINANCIAL', userId: null });
    savingsSubId = (await SubCategory.create({ name: 'SAVINGS', key: 'SAVINGS', userId: null, categoryId: financial.id })).id;
    rentSubId = (await SubCategory.create({ name: 'RENT', userId: null, categoryId: financial.id })).id;
    await new ExchangeRateRepository().upsertMany([
      { base: USD, quote: MXN, rateDate: '2026-12-10', rate: 20, source: 'BANXICO_FIX' },
    ]);
  });

  it('derives the ledger from expenses, goals and reimbursements of the fund', async () => {
    const service = serviceFor();
    const fund = await newFund(service);
    const vacation = await goal({ fundId: fund.id });
    const looseGoal = await goal({ name: 'Sin fondo' });
    const event = await goal({ name: 'Viaje', kind: GoalKind.REIMBURSABLE, targetAmount: null, fundId: fund.id });

    await expense({ total: 1000, payBefore: '2026-12-06', savingsFundId: fund.id });
    await expense({ total: 999, payBefore: '2026-12-04', savingsFundId: fund.id });
    await expense({ total: 300, payBefore: '2026-12-07' });
    await expense({ total: 500, payBefore: '2026-12-08', goalId: vacation.id, goalRole: 'CONTRIBUTION' });
    await expense({ total: 200, payBefore: '2026-12-09', goalId: vacation.id, goalRole: 'SPENDING' });
    await expense({ total: 700, payBefore: '2026-12-09', goalId: looseGoal.id, goalRole: 'CONTRIBUTION' });
    await expense({ total: 400, payBefore: '2026-12-10', goalId: event.id, goalRole: 'SPENDING' });
    await expense({ total: 250, payBefore: '2026-12-11', goalId: event.id, goalRole: 'CONTRIBUTION' });
    await GoalReimbursement.create({ userId, goalId: event.id, amount: 150, receivedOn: '2026-12-12' });
    await expense({ total: 100, payBefore: '2026-12-31', savingsFundId: fund.id });
    await expense({ userId: otherUserId, total: 5000, payBefore: '2026-12-06', savingsFundId: fund.id });

    const { movements } = await service.getLedger(fund.id);

    expect(view(movements)).toEqual([
      { source: SavingsMovementSource.SAVINGS_EXPENSE, direction: SavingsDirection.IN, amount: 100000n, date: '2026-12-06' },
      { source: SavingsMovementSource.GOAL_CONTRIBUTION, direction: SavingsDirection.IN, amount: 50000n, date: '2026-12-08' },
      { source: SavingsMovementSource.GOAL_SPENDING, direction: SavingsDirection.OUT, amount: 20000n, date: '2026-12-09' },
      { source: SavingsMovementSource.GOAL_SPENDING, direction: SavingsDirection.OUT, amount: 40000n, date: '2026-12-10' },
      { source: SavingsMovementSource.GOAL_CONTRIBUTION, direction: SavingsDirection.IN, amount: 25000n, date: '2026-12-11' },
      { source: SavingsMovementSource.REIMBURSEMENT, direction: SavingsDirection.IN, amount: 15000n, date: '2026-12-12' },
      { source: SavingsMovementSource.SAVINGS_EXPENSE, direction: SavingsDirection.IN, amount: 10000n, date: '2026-12-31' },
    ]);
    expect(movements[1]).toMatchObject({ goalName: 'Vacaciones', editable: false });
    await expect(service.getSummary(fund.id)).resolves.toEqual({
      balance: 1000000n + 100000n + 50000n - 20000n - 40000n + 25000n + 15000n,
      scheduled: 10000n,
      pendingRateCount: 0,
    });
  });

  it('converts to the fund currency and leaves out movements without a rate', async () => {
    const service = serviceFor();
    const fund = await newFund(service, { currency: USD, openingBalance: 100 });

    await expense({ total: 2000, payBefore: '2026-12-10', savingsFundId: fund.id });
    await expense({ total: 2000, currency: MXN, originalTotal: 95, originalCurrency: USD, payBefore: '2026-12-10', savingsFundId: fund.id });
    await expense({ total: 2000, payBefore: '2026-12-06', savingsFundId: fund.id });

    const { movements } = await service.getLedger(fund.id);

    expect(movements.map((movement) => movement.amount)).toEqual([null, 10000n, 9500n]);
    await expect(service.getSummary(fund.id)).resolves.toMatchObject({
      balance: 10000n + 10000n + 9500n,
      pendingRateCount: 1,
    });
  });

  it('assigns SAVINGS expenses without a goal to the default fund', async () => {
    const service = serviceFor();
    const fund = await newFund(service);
    const archived = await newFund(service, { name: 'Viejo', openingBalance: 0 });
    await service.archiveFund(archived.id);
    const vacation = await goal({ fundId: fund.id });

    await expect(service.resolveExpenseFund({ goalId: null, subCategoryId: savingsSubId })).resolves.toBe(fund.id);
    await expect(service.resolveExpenseFund({ goalId: null, subCategoryId: rentSubId })).resolves.toBeNull();
    await expect(
      service.resolveExpenseFund({ goalId: null, subCategoryId: savingsSubId, savingsFundId: null })
    ).resolves.toBeNull();
    await expectCode(
      service.resolveExpenseFund({ goalId: vacation.id, subCategoryId: savingsSubId, savingsFundId: fund.id }),
      'VALIDATION_ERROR',
      'savingsFundId'
    );
    await expectCode(
      service.resolveExpenseFund({ goalId: null, subCategoryId: rentSubId, savingsFundId: fund.id }),
      'VALIDATION_ERROR',
      'savingsFundId'
    );
    await expectCode(
      service.resolveExpenseFund({ goalId: null, subCategoryId: savingsSubId, savingsFundId: archived.id }),
      'VALIDATION_ERROR',
      'savingsFundId'
    );
  });

  it('posts monthly interest once per closed month and compounds it', async () => {
    const service = serviceFor();
    const fund = await newFund(service, { openingBalance: 10000, openingDate: '2026-11-05', annualRate: 12 });
    today = '2027-01-10';

    await Promise.all([service.getLedger(fund.id), service.getLedger(fund.id)]);
    const { movements } = await service.getLedger(fund.id);

    expect(view(movements)).toEqual([
      { source: SavingsMovementSource.INTEREST, direction: SavingsDirection.IN, amount: 10000n, date: '2026-12-01' },
      { source: SavingsMovementSource.INTEREST, direction: SavingsDirection.IN, amount: 10100n, date: '2027-01-01' },
    ]);
    expect(movements.every((movement) => movement.auto)).toBe(true);

    await service.deleteMovement(movements[1].id);
    await expect(service.getSummary(fund.id)).resolves.toMatchObject({ balance: 1010000n });
    expect(await SavingsMovement.count({ where: { fundId: fund.id } })).toBe(2);
  });

  it('keeps past interest when the rate changes', async () => {
    const service = serviceFor();
    const fund = await newFund(service, { openingBalance: 10000, openingDate: '2026-11-05', annualRate: 12 });
    today = '2026-12-15';

    await service.updateFund({ id: fund.id, annualRate: 24 });
    today = '2027-01-02';
    const { movements } = await service.getLedger(fund.id);

    expect(movements.map((movement) => movement.amount)).toEqual([10000n, 20200n]);
    expect((await SavingsFund.findByPk(fund.id)).interestSince).toBe('2026-12-01');
  });

  it('posts back interest when an unstarted fund gets its opening and rate together', async () => {
    const service = serviceFor();
    const fund = await SavingsFund.create({ userId, name: 'Ahorros', currency: MXN, isDefault: true });
    today = '2027-01-10';

    await service.updateFund({ id: fund.id, openingBalance: 10000, openingDate: '2026-11-05', annualRate: 12 });
    const { movements } = await service.getLedger(fund.id);

    expect(movements.map((movement) => movement.amount)).toEqual([10000n, 10100n]);
  });

  it('recomputes posted interest when the opening balance is corrected', async () => {
    const service = serviceFor();
    const fund = await newFund(service, { openingBalance: 10000, openingDate: '2026-11-05', annualRate: 12 });
    today = '2027-01-10';
    await service.getLedger(fund.id);

    await service.updateFund({ id: fund.id, openingBalance: 1000, openingDate: '2026-11-05' });
    const { movements } = await service.getLedger(fund.id);

    expect(movements.map((movement) => movement.amount)).toEqual([1000n, 1010n]);

    await service.updateFund({ id: fund.id, openingBalance: 1000, openingDate: '2026-12-01' });
    const moved = await service.getLedger(fund.id);
    expect(moved.movements.map((movement) => [movement.date, movement.amount])).toEqual([['2027-01-01', 1000n]]);
  });

  it('keeps edited interest when the fund is saved with the same opening', async () => {
    const service = serviceFor();
    const fund = await newFund(service, { openingBalance: 10000, openingDate: '2026-11-05', annualRate: 12 });
    today = '2027-01-10';
    const [december] = (await service.getLedger(fund.id)).movements;
    await service.updateMovement({ id: december.id, amount: 150, date: december.date });

    await service.updateFund({ id: fund.id, name: 'Banco', openingBalance: 10000, openingDate: '2026-11-05', annualRate: 12 });
    await service.updateFund({ id: fund.id, openingBalance: 10000, openingDate: '2026-11-05', annualRate: 24 });
    const { movements } = await service.getLedger(fund.id);

    expect(movements.map((movement) => movement.amount)).toEqual([15000n, 10150n]);
    expect((await SavingsFund.findByPk(fund.id)).interestSince).toBe('2027-01-01');
  });

  it('reposts every month when the opening is corrected after a rate change', async () => {
    const service = serviceFor();
    const fund = await newFund(service, { openingBalance: 10000, openingDate: '2026-11-05', annualRate: 12 });
    today = '2026-12-15';
    await service.updateFund({ id: fund.id, annualRate: 24 });
    today = '2027-01-02';
    await service.getLedger(fund.id);

    await service.updateFund({ id: fund.id, openingBalance: 1000, openingDate: '2026-11-05' });
    const { movements } = await service.getLedger(fund.id);

    expect(movements.map((movement) => [movement.date, movement.amount])).toEqual([
      ['2026-12-01', 2000n],
      ['2027-01-01', 2040n],
    ]);
  });

  it('restates unedited interest after a backdated movement', async () => {
    const service = serviceFor();
    const fund = await newFund(service, { openingBalance: 10000, openingDate: '2026-11-05', annualRate: 12 });
    today = '2027-02-10';
    const posted = (await service.getLedger(fund.id)).movements;
    await service.updateMovement({ id: posted[0].id, amount: 150, date: posted[0].date });
    expect((await service.getLedger(fund.id)).movements.map((movement) => movement.amount)).toEqual([
      15000n,
      10150n,
      10252n,
    ]);

    const deposit = await service.addMovement({
      fundId: fund.id,
      kind: SavingsMovementKind.DEPOSIT,
      amount: 10000,
      date: '2026-12-20',
    });
    expect((await service.getLedger(fund.id)).movements.filter((movement) => movement.auto).map((movement) => movement.amount)).toEqual([
      15000n,
      20150n,
      20352n,
    ]);

    await service.updateMovement({ id: deposit.id, amount: 5000, date: '2026-11-10' });
    const { movements } = await service.getLedger(fund.id);
    expect(movements.filter((movement) => movement.auto).map((movement) => movement.amount)).toEqual([
      15000n,
      15150n,
      15302n,
    ]);

    await service.deleteMovement(deposit.id);
    const restored = await service.getLedger(fund.id);
    expect(restored.movements.map((movement) => movement.amount)).toEqual([15000n, 10150n, 10252n]);
  });

  it('keeps an archived fund untouched when a transfer leg is deleted', async () => {
    const service = serviceFor();
    const pesos = await newFund(service);
    const spare = await newFund(service, { name: 'Extra', openingBalance: 0 });
    const [out] = await service.transfer({ fromFundId: pesos.id, toFundId: spare.id, amount: 100, date: '2026-12-10' });
    await service.transfer({ fromFundId: spare.id, toFundId: pesos.id, amount: 100, date: '2026-12-11' });
    await service.archiveFund(spare.id);

    await expectCode(service.deleteMovement(out.id), 'VALIDATION_ERROR', 'id');
    expect(await SavingsMovement.count({ where: { transferId: out.transferId } })).toBe(2);
  });

  it('moves money between funds with the rate the user got', async () => {
    const service = serviceFor();
    const pesos = await newFund(service);
    const dollars = await newFund(service, { name: 'Dólares', currency: USD, openingBalance: 0 });

    const [out, into] = await service.transfer({
      fromFundId: pesos.id,
      toFundId: dollars.id,
      amount: 2100,
      toAmount: 100,
      date: '2026-12-10',
    });
    expect(out).toMatchObject({ direction: SavingsDirection.OUT, amount: 210000n, counterpartFundId: dollars.id });
    expect(into).toMatchObject({ direction: SavingsDirection.IN, amount: 10000n, counterpartFundId: pesos.id });
    expect(Number(into.exchangeRate)).toBeCloseTo(1 / 21, 8);

    const [, converted] = await service.transfer({
      fromFundId: dollars.id,
      toFundId: pesos.id,
      amount: 10,
      date: '2026-12-10',
    });
    expect(converted.amount).toBe(20000n);

    await expectCode(
      service.transfer({ fromFundId: pesos.id, toFundId: pesos.id, amount: 1, date: '2026-12-10' }),
      'VALIDATION_ERROR',
      'toFundId'
    );
    await expectCode(service.updateMovement({ id: out.id, amount: 5, date: '2026-12-10' }), 'VALIDATION_ERROR', 'id');
    await service.deleteMovement(out.id);
    expect(await SavingsMovement.count({ where: { transferId: out.transferId } })).toBe(0);
  });

  it('reconciles with the bank as interest or adjustment', async () => {
    const service = serviceFor();
    const fund = await newFund(service);

    await expect(
      service.reconcile({ fundId: fund.id, actualBalance: 10000, kind: SavingsMovementKind.ADJUSTMENT })
    ).resolves.toBeNull();
    await expect(
      service.reconcile({ fundId: fund.id, actualBalance: 10085.5, kind: SavingsMovementKind.INTEREST })
    ).resolves.toMatchObject({ source: SavingsMovementSource.INTEREST, amount: 8550n, date: today });
    await expectCode(
      service.reconcile({ fundId: fund.id, actualBalance: 9000, kind: SavingsMovementKind.INTEREST }),
      'VALIDATION_ERROR',
      'kind'
    );
    await expect(
      service.reconcile({ fundId: fund.id, actualBalance: 9000, kind: SavingsMovementKind.ADJUSTMENT })
    ).resolves.toMatchObject({ direction: SavingsDirection.OUT, amount: 108550n });
    await expect(service.getSummary(fund.id)).resolves.toMatchObject({ balance: 900000n });
  });

  it('validates manual movements against the fund', async () => {
    const service = serviceFor();
    const fund = await newFund(service);
    const pending = await SavingsFund.create({ userId, name: 'Sin saldo', currency: MXN });

    await expectCode(
      service.addMovement({ fundId: fund.id, kind: SavingsMovementKind.WITHDRAWAL, amount: 5, date: '2026-12-01' }),
      'VALIDATION_ERROR',
      'date'
    );
    await expectCode(
      service.addMovement({ fundId: fund.id, kind: SavingsMovementKind.ADJUSTMENT, amount: 5, date: '2026-12-10' }),
      'VALIDATION_ERROR',
      'direction'
    );
    await expectCode(
      service.addMovement({ fundId: pending.id, kind: SavingsMovementKind.DEPOSIT, amount: 5, date: '2026-12-10' }),
      'SAVINGS_FUND_NOT_STARTED'
    );
    await expectCode(
      serviceFor(otherUserId).addMovement({ fundId: fund.id, kind: SavingsMovementKind.DEPOSIT, amount: 5, date: '2026-12-10' }),
      'VALIDATION_ERROR',
      'fundId'
    );
    const withdrawal = await service.addMovement({
      fundId: fund.id,
      kind: SavingsMovementKind.WITHDRAWAL,
      amount: 2500.5,
      date: '2026-12-10',
      comment: ' Pago tarjeta ',
    });
    expect(withdrawal).toMatchObject({ direction: SavingsDirection.OUT, amount: 250050n, comment: 'Pago tarjeta' });
    await expectCode(serviceFor(otherUserId).deleteMovement(withdrawal.id), 'SAVINGS_MOVEMENT_NOT_FOUND');
    await expectCode(
      service.updateFund({ id: fund.id, openingBalance: 1, openingDate: '2026-12-15' }),
      'VALIDATION_ERROR',
      'openingDate'
    );
  });

  it('keeps one default fund and guards archiving and deleting', async () => {
    const service = serviceFor();
    const pesos = await newFund(service);
    const dollars = await newFund(service, { name: 'Dólares', currency: USD, openingBalance: 50 });
    const spare = await newFund(service, { name: 'Extra', openingBalance: 0 });

    expect([pesos.isDefault, dollars.isDefault]).toEqual([true, false]);
    await expectCode(service.archiveFund(pesos.id), 'VALIDATION_ERROR', 'id');
    await expectCode(service.archiveFund(dollars.id), 'SAVINGS_FUND_HAS_BALANCE');
    const trip = await goal({ fundId: spare.id, endDate: null });
    await expectCode(service.archiveFund(spare.id), 'SAVINGS_FUND_IN_USE');
    await trip.update({ endDate: '2026-12-01' });
    await expect(service.archiveFund(spare.id)).resolves.toMatchObject({ archived: true });
    await expectCode(service.deleteFund(spare.id), 'SAVINGS_FUND_IN_USE');

    await service.updateFund({ id: dollars.id, isDefault: true });
    expect((await service.getFunds()).map((fund) => [fund.name, fund.isDefault])).toEqual([
      ['Dólares', true],
      ['Ahorros', false],
    ]);
    const empty = await newFund(service, { name: 'Vacío', openingBalance: 0 });
    await expect(service.deleteFund(empty.id)).resolves.toBe(true);
    await expect(service.getFunds(true)).resolves.toHaveLength(3);
    await expect(service.unarchiveFund(spare.id)).resolves.toMatchObject({ archived: false });
    await expect(service.getFunds()).resolves.toHaveLength(3);
  });
});
