import { Sequelize } from 'sequelize';
import { associateModels } from '../../../src/models/associations.js';
import { initModels } from '../../../src/models/init-models.js';
import { Category, Expense, SavingsMovement, SubCategory } from '../../../src/models/index.js';
import { CurrencyCode } from '../../../src/generated/graphql.js';
import { ExchangeRateRepository } from '../../../src/repository/exchange-rate-repository.js';
import { UserSettingsRepository } from '../../../src/repository/user-settings-repository.js';
import { ExchangeRateService } from '../../../src/service/exchange-rate-service.js';
import { SavingsService } from '../../../src/service/savings-service.js';

const url = process.env.CURRENCY_MIGRATION_TEST_URL;
const dbName = 'savings_restate_test';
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
    savingsSubId = (await SubCategory.create({ name: 'SAVINGS', userId: null, categoryId: financial.id })).id;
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
});
