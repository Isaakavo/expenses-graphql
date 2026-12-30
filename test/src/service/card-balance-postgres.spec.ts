import { CardPaymentMode, CurrencyCode } from '../../../src/generated/graphql.js';
import { Card, CardPayment, Category, Expense, SubCategory } from '../../../src/models/index.js';
import { Period } from '../../../src/models/periods.js';
import { CardBalanceService } from '../../../src/service/card-balance-service.js';
import { postgresUrl, usePostgresModels } from '../repository/postgres-test-db.js';

vi.mock('../../../src/logger.js', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));

const userId = '11111111-1111-4111-8111-111111111111';

describe.skipIf(!postgresUrl)('card balances on Postgres', () => {
  usePostgresModels('card_balance_postgres_test');

  it('reads decimal amounts and foreign originals in the card currency', async () => {
    const card = await Card.create({
      userId,
      bank: 'Amex',
      isDebit: false,
      currency: CurrencyCode.USD,
      paymentMode: CardPaymentMode.FORTNIGHTLY,
      openingBalance: '10.10',
      balanceSince: '2026-12-01',
    });
    const category = await Category.create({ name: 'Food' });
    const subCategory = await SubCategory.create({ name: 'Out', categoryId: category.id });
    const period = await Period.create({
      userId,
      type: 'FORTNIGHTLY',
      startDate: new Date('2026-12-01T00:00:00Z'),
      endDate: new Date('2026-12-14T00:00:00Z'),
    });
    const base = { userId, periodId: period.id, cardId: card.id, concept: 'Book', subCategoryId: subCategory.id };
    await Expense.create({
      ...base,
      total: 400.4,
      currency: CurrencyCode.MXN,
      originalTotal: '20.20',
      originalCurrency: CurrencyCode.USD,
      payBefore: new Date('2026-12-03T00:00:00Z'),
    });
    await Expense.create({ ...base, total: 5.05, currency: CurrencyCode.USD, payBefore: new Date('2026-11-30T00:00:00Z') });
    await CardPayment.create({ userId, cardId: card.id, amount: '0.30', paidOn: '2026-12-04' });

    const [balance] = await new CardBalanceService(userId).balances('2026-12-05');

    expect(balance).toMatchObject({ currency: CurrencyCode.USD, balance: 3000, toPay: 3000, pendingRateCount: 0 });
  });
});
