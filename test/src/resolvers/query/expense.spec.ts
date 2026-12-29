import DataLoader from 'dataloader';
import { ExpensesService } from '../../../../src/service/expenses-service.js';
import { RecurrenceService } from '../../../../src/service/recurrence-service.js';
import { CurrencyCode, ExpenseRecurrence, FixedExpenseFrequency } from '../../../../src/generated/graphql.js';
import { buildContext, buildLoaders, execute, sequelizeClient, userId } from '../graphql-test-server.js';
import { expenseDto } from '../fixtures.js';

vi.mock('../../../../src/service/expenses-service.js');
vi.mock('../../../../src/service/recurrence-service.js');
vi.mock('../../../../src/logger.js', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));

beforeEach(() => {
  vi.clearAllMocks();
});

const EXPENSE_FIELDS = `
  id userId periodId concept total currency payBefore createdAt comment goalId goalRole savingsFundId
  card { id bank currency }
  category { id name }
  subCategory { id name }
  foreignAmount { amount currency rate rateDate rateSource fixedRate }
`;

const adaptedExpense = {
  id: 'exp-1',
  userId,
  periodId: 'period-1',
  concept: 'Groceries',
  total: '$1,234.50',
  currency: 'MXN',
  payBefore: '15 Mar 2026',
  createdAt: '01 Mar 2026',
  comment: 'weekly',
  goalId: null,
  goalRole: null,
  savingsFundId: null,
  card: { id: 'card-1', bank: 'BBVA', currency: 'MXN' },
  category: { id: 'cat-1', name: 'Food' },
  subCategory: { id: 'sub-1', name: 'Groceries' },
  foreignAmount: null,
};

describe('allExpenses query', () => {
  it('returns every expense of the user adapted for the API', async () => {
    vi.mocked(ExpensesService.prototype.getAllExpenses).mockResolvedValue([expenseDto()]);

    const result = await execute(`{ allExpenses { ${EXPENSE_FIELDS} } }`);

    expect(ExpensesService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(ExpensesService.prototype.getAllExpenses).toHaveBeenCalledWith();
    expect(result.data).toEqual({ allExpenses: [adaptedExpense] });
  });
});

describe('expenseById query', () => {
  it('returns the expense with its foreign amount', async () => {
    vi.mocked(ExpensesService.prototype.getExpenseById).mockResolvedValue(
      expenseDto({
        card: null,
        foreignAmount: {
          amount: 70,
          currency: CurrencyCode.USD,
          rate: 17.5,
          rateDate: '2026-03-14',
          rateSource: 'BANXICO_FIX',
          fixedRate: false,
        },
      })
    );

    const result = await execute(`query Expense($id: ID!) { expenseById(id: $id) { ${EXPENSE_FIELDS} } }`, { id: 'exp-1' });

    expect(ExpensesService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(ExpensesService.prototype.getExpenseById).toHaveBeenCalledWith('exp-1');
    expect(result.data).toEqual({
      expenseById: {
        ...adaptedExpense,
        card: null,
        foreignAmount: {
          amount: '$70.00',
          currency: 'USD',
          rate: 17.5,
          rateDate: '2026-03-14T00:00:00.000Z',
          rateSource: 'BANXICO_FIX',
          fixedRate: false,
        },
      },
    });
  });

  it('returns null when the expense does not exist', async () => {
    vi.mocked(ExpensesService.prototype.getExpenseById).mockResolvedValue(null);

    const result = await execute('query Expense($id: ID!) { expenseById(id: $id) { id } }', { id: 'missing' });

    expect(result.errors).toBeUndefined();
    expect(result.data).toEqual({ expenseById: null });
  });
});

describe('expensesByCategory query', () => {
  it('passes every filter to the service and groups the result by category', async () => {
    vi.mocked(ExpensesService.prototype.getExpensesByCategory).mockResolvedValue([
      expenseDto(),
      expenseDto({ id: 'exp-2', total: 100 }),
    ]);
    const input = {
      periodId: 'period-1',
      startDate: '2026-03-01',
      endDate: '2026-03-15',
      subCategoryIds: ['sub-1'],
      cardId: 'card-1',
    };

    const result = await execute(
      `query ByCategory($input: FilterInput!) {
        expensesByCategory(input: $input) {
          category { id name }
          total
          subCategories { subCategory { id name } total expenses { id } }
        }
      }`,
      { input }
    );

    expect(ExpensesService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(ExpensesService.prototype.getExpensesByCategory).toHaveBeenCalledWith(
      'period-1',
      new Date('2026-03-01T00:00:00Z'),
      new Date('2026-03-15T00:00:00Z'),
      ['sub-1'],
      'card-1'
    );
    expect(result.data).toEqual({
      expensesByCategory: [
        {
          category: { id: 'cat-1', name: 'Food' },
          total: '$1,334.50',
          subCategories: [
            { subCategory: { id: 'sub-1', name: 'Groceries' }, total: '$1,334.50', expenses: [{ id: 'exp-1' }, { id: 'exp-2' }] },
          ],
        },
      ],
    });
  });
});

describe('recurringSeries query', () => {
  it('returns the series with its adapted expenses', async () => {
    vi.mocked(RecurrenceService.prototype.getSeries).mockResolvedValue({
      id: 'rec-1',
      frequency: FixedExpenseFrequency.MONTHLY,
      expenses: [expenseDto()],
    });

    const result = await execute(
      'query Series($id: ID!) { recurringSeries(id: $id) { id frequency expenses { id total } } }',
      { id: 'rec-1' }
    );

    expect(RecurrenceService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(RecurrenceService.prototype.getSeries).toHaveBeenCalledWith('rec-1');
    expect(result.data).toEqual({
      recurringSeries: { id: 'rec-1', frequency: 'Monthly', expenses: [{ id: 'exp-1', total: '$1,234.50' }] },
    });
  });

  it('returns null when the series does not exist', async () => {
    vi.mocked(RecurrenceService.prototype.getSeries).mockResolvedValue(null);

    const result = await execute('query Series($id: ID!) { recurringSeries(id: $id) { id } }', { id: 'missing' });

    expect(result.errors).toBeUndefined();
    expect(result.data).toEqual({ recurringSeries: null });
  });
});

describe('Expense type fields', () => {
  const recurrence: ExpenseRecurrence = {
    id: 'rec-1',
    frequency: FixedExpenseFrequency.BIWEEKLY,
    position: 2,
    count: 6,
    plannedTotal: '$600.00',
  };

  it('loads goalAmount only for expenses linked to a goal and the recurrence for every expense', async () => {
    vi.mocked(ExpensesService.prototype.getAllExpenses).mockResolvedValue([
      expenseDto({ id: 'linked', goalId: 'goal-1' }),
      expenseDto({ id: 'unlinked', goalId: null }),
    ]);
    const loadGoalAmounts = vi.fn(async (ids: readonly string[]) => ids.map(() => '$50.00'));
    const loadRecurrences = vi.fn(async (ids: readonly string[]) =>
      ids.map((id) => (id === 'linked' ? recurrence : null))
    );
    const context = buildContext({
      loaders: buildLoaders({
        goalAmounts: new DataLoader(loadGoalAmounts),
        expenseRecurrences: new DataLoader(loadRecurrences),
      }),
    });

    const result = await execute(
      '{ allExpenses { id goalAmount recurrence { id frequency position count plannedTotal } } }',
      {},
      context
    );

    expect(loadGoalAmounts).toHaveBeenCalledWith(['linked']);
    expect(loadRecurrences).toHaveBeenCalledWith(['linked', 'unlinked']);
    expect(result.data).toEqual({
      allExpenses: [
        {
          id: 'linked',
          goalAmount: '$50.00',
          recurrence: { id: 'rec-1', frequency: 'Biweekly', position: 2, count: 6, plannedTotal: '$600.00' },
        },
        { id: 'unlinked', goalAmount: null, recurrence: null },
      ],
    });
  });
});
