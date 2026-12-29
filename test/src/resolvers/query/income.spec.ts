import { Op } from 'sequelize';
import { Income } from '../../../../src/models/index.js';
import { Period } from '../../../../src/models/periods.js';
import { IncomeService } from '../../../../src/service/income-service.js';
import { ExpensesService } from '../../../../src/service/expenses-service.js';
import { logger } from '../../../../src/logger.js';
import { execute, sequelizeClient, userId } from '../graphql-test-server.js';
import { expenseDto, incomeDto } from '../fixtures.js';

vi.mock('../../../../src/service/income-service.js');
vi.mock('../../../../src/service/expenses-service.js');
vi.mock('../../../../src/logger.js', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));

const adaptedPeriod = {
  id: 'period-1',
  startDate: '01 March 2026',
  endDate: '15 March 2026',
};

beforeEach(() => {
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe('incomesList query', () => {
  it('returns the incomes with their monthly totals and the overall total', async () => {
    vi.mocked(IncomeService.prototype.getAllIncomes).mockResolvedValue([
      incomeDto(),
      incomeDto({ id: 'income-2', total: 5000.25, paymentDate: new Date('2026-04-05T12:00:00Z') }),
    ]);

    const result = await execute(`{
      incomesList {
        incomes { id total currency comment paymentDate { date fortnight } period { id startDate endDate } }
        totalByMonth { month year total }
        total
      }
    }`);

    expect(IncomeService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(logger.info).toHaveBeenCalledWith('returning 2 incomes');
    expect(result.data).toEqual({
      incomesList: {
        incomes: [
          {
            id: 'income-1',
            total: '$20,000.00',
            currency: 'MXN',
            comment: 'salary',
            paymentDate: { date: '20 March', fortnight: 'SECOND' },
            period: adaptedPeriod,
          },
          {
            id: 'income-2',
            total: '$5,000.25',
            currency: 'MXN',
            comment: 'salary',
            paymentDate: { date: '05 April', fortnight: 'FIRST' },
            period: adaptedPeriod,
          },
        ],
        totalByMonth: [
          { month: 'April', year: '2026', total: 5000.25 },
          { month: 'March', year: '2026', total: 20000 },
        ],
        total: 25000.25,
      },
    });
  });
});

describe('incomeById query', () => {
  it('looks the income up by its id or its period id, scoped to the user', async () => {
    const income = Income.build(
      {
        id: 'income-1',
        userId,
        total: 20000,
        currency: 'MXN',
        paymentDate: new Date('2026-03-20T00:00:00Z'),
        comment: 'salary',
        periodId: 'period-1',
        createdAt: new Date('2026-03-01T00:00:00Z'),
        updatedAt: new Date('2026-03-01T00:00:00Z'),
        period: {
          id: 'period-1',
          userId,
          startDate: new Date('2026-03-01T00:00:00Z'),
          endDate: new Date('2026-03-15T00:00:00Z'),
          createdAt: new Date('2026-03-01T00:00:00Z'),
          updatedAt: new Date('2026-03-01T00:00:00Z'),
        },
      },
      { include: [{ model: Period, as: 'period' }] }
    );
    const findOne = vi.spyOn(Income, 'findOne').mockResolvedValue(income);

    const result = await execute(
      'query Income($incomeId: ID!) { incomeById(incomeId: $incomeId) { id total paymentDate { date fortnight } period { id startDate endDate } } }',
      { incomeId: 'period-1' }
    );

    expect(findOne).toHaveBeenCalledWith({
      where: { userId, [Op.or]: [{ id: 'period-1' }, { periodId: 'period-1' }] },
      include: [{ model: Period, as: 'period', where: { userId } }],
    });
    expect(result.data).toEqual({
      incomeById: {
        id: 'income-1',
        total: '$20,000.00',
        paymentDate: { date: '20 Mar 2026', fortnight: 'SECOND' },
        period: adaptedPeriod,
      },
    });
  });

  it('returns null when the income does not exist', async () => {
    vi.spyOn(Income, 'findOne').mockResolvedValue(null);

    const result = await execute('query Income($incomeId: ID!) { incomeById(incomeId: $incomeId) { id } }', {
      incomeId: 'missing',
    });

    expect(result.errors).toBeUndefined();
    expect(result.data).toEqual({ incomeById: null });
  });
});

describe('incomesGroupedBy query', () => {
  it('returns the incomes grouped by month from the service', async () => {
    vi.mocked(IncomeService.prototype.getIncomeBy).mockResolvedValue([
      { month: 'March', year: '2026', total: '$20,000.00', incomes: [] },
    ]);

    const result = await execute('{ incomesGroupedBy { month year total incomes { id } } }');

    expect(IncomeService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(result.data).toEqual({
      incomesGroupedBy: [{ month: 'March', year: '2026', total: '$20,000.00', incomes: [] }],
    });
  });
});

describe('incomesWithExpenses query', () => {
  it('combines the incomes and grouped expenses of the period with formatted totals', async () => {
    vi.mocked(IncomeService.prototype.getIncomeByPeriod).mockResolvedValue({
      incomes: [],
      incomesTotal: 20000,
      incomesTotalByCurrency: {},
    });
    vi.mocked(ExpensesService.prototype.getExpensesGroupedExpenses).mockResolvedValue({
      expenses: [{ date: '2026-03-15T00:00:00Z', expenses: [expenseDto()], total: 1234.5 }],
      expensesTotal: 1234.5,
    });
    const input = { periodId: 'period-1', startDate: '2026-03-01', endDate: '2026-03-15' };

    const result = await execute(
      `query Composite($input: FilterInput!) {
        incomesWithExpenses(input: $input) {
          incomes { id }
          groupedExpenses { date total expenses { id } }
          incomesTotal expensesTotal remaining
        }
      }`,
      { input }
    );

    expect(IncomeService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(ExpensesService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(IncomeService.prototype.getIncomeByPeriod).toHaveBeenCalledWith('period-1', new Date('2026-03-01T00:00:00Z'), new Date('2026-03-15T00:00:00Z'));
    expect(ExpensesService.prototype.getExpensesGroupedExpenses).toHaveBeenCalledWith('period-1', new Date('2026-03-01T00:00:00Z'), new Date('2026-03-15T00:00:00Z'));
    expect(result.data).toEqual({
      incomesWithExpenses: {
        incomes: [],
        groupedExpenses: [{ date: 'Sun 15 Mar', total: '$1,234.50', expenses: [{ id: 'exp-1' }] }],
        incomesTotal: '$20,000.00',
        expensesTotal: '$1,234.50',
        remaining: '$18,765.50',
      },
    });
  });
});
