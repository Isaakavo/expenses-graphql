import { CardPaymentMode, CurrencyCode } from '../../../../src/generated/graphql.js';
import { Card } from '../../../../src/models/card.js';
import { CardPayment } from '../../../../src/models/card-payment.js';
import { Category, Expense, SubCategory } from '../../../../src/models/index.js';
import { Period } from '../../../../src/models/periods.js';
import { useSqliteModels } from '../../repository/sqlite-test-db.js';
import { execute, userId } from '../graphql-test-server.js';

vi.mock('../../../../src/logger.js', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));

const BALANCES = `query Balances($today: String!) {
  cardBalances(today: $today) {
    cards {
      card { bank }
      currency balance toPay newCharges carriedOver scheduled creditUsed availableCredit usedPercentage pendingRateCount
      lastPayment { amount paidOn }
      statement { closedOn dueOn nextClosingOn amountDue currentCycle }
    }
    totals { currency toPay }
  }
}`;

const PERIOD_AMOUNTS = `query PeriodAmounts($today: String!, $periodId: ID) {
  cardBalances(today: $today, periodId: $periodId) {
    cards { period { charged paid toPay } }
  }
}`;

useSqliteModels();

type CardOverrides = Partial<
  Pick<Card, 'userId' | 'bank' | 'currency' | 'paymentMode' | 'statementDay' | 'paymentDueDay' | 'creditLimit' | 'balanceSince' | 'archivedAt'>
>;

const trackedCard = (overrides: CardOverrides = {}) =>
  Card.create({
    userId,
    bank: 'BBVA',
    isDebit: false,
    currency: CurrencyCode.MXN,
    paymentMode: CardPaymentMode.FORTNIGHTLY,
    openingBalance: '0.00',
    balanceSince: '2026-12-01',
    ...overrides,
  });

const spend = async (cardId: string, payBefore: string, total: number, owner = userId) => {
  const [category] = await Category.findOrCreate({ where: { name: 'Food' } });
  const [subCategory] = await SubCategory.findOrCreate({ where: { name: 'Out', categoryId: category.id } });
  const period = await Period.create({
    userId: owner,
    type: 'FORTNIGHTLY',
    startDate: new Date('2026-12-01T00:00:00Z'),
    endDate: new Date('2026-12-14T00:00:00Z'),
  });
  await Expense.create({
    userId: owner,
    periodId: period.id,
    cardId,
    concept: 'Lunch',
    total,
    currency: CurrencyCode.MXN,
    payBefore: new Date(`${payBefore}T00:00:00Z`),
    subCategoryId: subCategory.id,
  });
};

describe('cardBalances query', () => {
  it('shows what to pay on each tracked card and the total', async () => {
    const bbva = await trackedCard({ creditLimit: '1000.00' });
    const nu = await trackedCard({
      bank: 'Nu',
      paymentMode: CardPaymentMode.STATEMENT,
      statementDay: 10,
      paymentDueDay: 30,
    });
    await spend(bbva.id, '2026-12-03', 300);
    await spend(bbva.id, '2026-12-18', 80);
    await spend(bbva.id, '2027-01-03', 100);
    await CardPayment.create({ userId, cardId: bbva.id, amount: '250.00', paidOn: '2026-12-15' });
    await spend(nu.id, '2026-12-05', 120);
    await spend(nu.id, '2026-12-12', 40);

    const result = await execute(BALANCES, { today: '2026-12-20' });

    expect(result.data?.cardBalances).toEqual({
      cards: [
        {
          card: { bank: 'BBVA' },
          currency: 'MXN',
          balance: '$130.00',
          toPay: '$130.00',
          newCharges: '$80.00',
          carriedOver: '$50.00',
          scheduled: '$100.00',
          creditUsed: '$230.00',
          availableCredit: '$770.00',
          usedPercentage: 23,
          pendingRateCount: 0,
          lastPayment: { amount: '$250.00', paidOn: '2026-12-15' },
          statement: null,
        },
        {
          card: { bank: 'Nu' },
          currency: 'MXN',
          balance: '$160.00',
          toPay: '$120.00',
          newCharges: '$160.00',
          carriedOver: '$0.00',
          scheduled: '$0.00',
          creditUsed: '$160.00',
          availableCredit: null,
          usedPercentage: null,
          pendingRateCount: 0,
          lastPayment: null,
          statement: {
            closedOn: '2026-12-10',
            dueOn: '2026-12-30',
            nextClosingOn: '2027-01-10',
            amountDue: '$120.00',
            currentCycle: '$40.00',
          },
        },
      ],
      totals: [{ currency: 'MXN', toPay: '$250.00' }],
    });
  });

  it('leaves out untracked, debit, archived and other users\' cards', async () => {
    await trackedCard({ paymentMode: null, balanceSince: null, bank: 'Untracked' });
    await trackedCard({ archivedAt: new Date(), bank: 'Archived' });
    const stranger = await trackedCard({ userId: 'someone-else', bank: 'Stranger' });
    await spend(stranger.id, '2026-12-03', 10, 'someone-else');

    const result = await execute(BALANCES, { today: '2026-12-20' });

    expect(result.data?.cardBalances).toEqual({ cards: [], totals: [] });
  });

  it('uses the default currency for a card without one', async () => {
    await trackedCard({ currency: null });

    const result = await execute(BALANCES, { today: '2026-12-20' });

    expect(result.data?.cardBalances).toMatchObject({ totals: [{ currency: 'USD', toPay: '$0.00' }] });
  });

  it('reports what was charged in a period and paid on the next payday', async () => {
    const card = await trackedCard({ balanceSince: '2026-12-10' });
    await spend(card.id, '2026-12-03', 300);
    await CardPayment.create({ userId, cardId: card.id, amount: '100.00', paidOn: '2026-12-15' });
    const [period] = await Period.findAll({ where: { userId } });

    const result = await execute(PERIOD_AMOUNTS, { today: '2026-12-20', periodId: period.id });

    expect(result.data?.cardBalances).toEqual({ cards: [{ period: { charged: '$300.00', paid: '$100.00', toPay: '$200.00' } }] });
  });

  it('counts a payment linked to the period whatever its date', async () => {
    const card = await trackedCard();
    await spend(card.id, '2026-12-03', 300);
    const [period] = await Period.findAll({ where: { userId } });
    await CardPayment.create({ userId, cardId: card.id, amount: '100.00', paidOn: '2027-02-10', periodId: period.id });

    const result = await execute(PERIOD_AMOUNTS, { today: '2027-02-20', periodId: period.id });

    expect(result.data?.cardBalances).toMatchObject({ cards: [{ period: { paid: '$100.00', toPay: '$200.00' } }] });
  });

  it('rejects a period of nobody', async () => {
    await trackedCard();

    const result = await execute(PERIOD_AMOUNTS, { today: '2026-12-20', periodId: '99999999-9999-4999-8999-999999999999' });

    expect(result.errors?.[0]).toMatchObject({ extensions: { code: 'VALIDATION_ERROR', argumentName: 'periodId' } });
  });

  it('rejects an invalid today', async () => {
    const result = await execute(BALANCES, { today: '20/12/2026' });

    expect(result.errors?.[0]).toMatchObject({ extensions: { code: 'VALIDATION_ERROR', argumentName: 'today' } });
  });
});
