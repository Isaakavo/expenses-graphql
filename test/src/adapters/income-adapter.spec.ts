vi.mock('../../../src/logger.js', () => ({
  logger: { info: vi.fn(), error: vi.fn() },
}));

import {
  adaptCard,
  adaptExpenses,
  adaptExpensesDTOInput,
  adaptIncome,
  adaptIncomeAndPeriodDTO,
  adaptIncomeCategoryAllocationDTO,
  adaptIncomeDTO,
  adaptSingleIncome,
  formatCurrency,
} from '../../../src/adapters/income-adapter.js';
import { IncomeDTO } from '../../../src/dto/index.js';
import { CurrencyCode, Fortnight, GoalRole } from '../../../src/generated/graphql.js';
import { logger } from '../../../src/logger.js';
import { Card } from '../../../src/models/card.js';
import { Expense } from '../../../src/models/index.js';
import {
  cardDto,
  categoryDto,
  createdAt,
  expenseDto,
  periodDto,
  subCategoryDto,
  updatedAt,
} from './adapter-fixtures.js';

const incomeDto = (overrides: Partial<IncomeDTO> = {}): IncomeDTO => ({
  id: 'income-1',
  userId: 'user-1',
  total: 15000,
  currency: CurrencyCode.MXN,
  paymentDate: new Date('2026-10-20T12:00:00.000Z'),
  comment: 'salary',
  period: periodDto(),
  createdAt,
  updatedAt,
  ...overrides,
});

const adaptedPeriod = {
  id: 'period-1',
  userId: 'user-1',
  startDate: '01 October 2026',
  endDate: '15 October 2026',
  createdAt: '30 September',
  updatedAt: '30 September',
};

beforeEach(() => vi.mocked(logger.error).mockClear());

describe('formatCurrency', () => {
  it.each([
    [1234.56, '$1,234.56'],
    [0, '$0.00'],
    [-5.5, '-$5.50'],
    [0.005, '$0.01'],
  ])('formats %s as %s', (amount, formatted) => {
    expect(formatCurrency(amount)).toBe(formatted);
  });
});

describe('adaptSingleIncome', () => {
  it('formats the total, the period and the payment date with its fortnight', () => {
    expect(adaptSingleIncome(incomeDto())).toEqual({
      id: 'income-1',
      userId: 'user-1',
      total: '$15,000.00',
      currency: CurrencyCode.MXN,
      comment: 'salary',
      period: adaptedPeriod,
      paymentDate: { date: '20 Oct 2026', fortnight: Fortnight.SECOND },
      createdAt,
      updatedAt,
    });
  });
});

describe('adaptIncome', () => {
  it('prefers the given period over the income period', () => {
    const income = adaptIncome(
      incomeDto({ paymentDate: new Date('2026-10-03T12:00:00.000Z') }),
      periodDto({ id: 'period-2' })
    );

    expect(income.period).toEqual({ ...adaptedPeriod, id: 'period-2' });
    expect(income.total).toBe('$15,000.00');
    expect(income.paymentDate).toEqual({ date: '03 October', fortnight: Fortnight.FIRST });
  });

  it('uses the income period when no period is given', () => {
    expect(adaptIncome(incomeDto()).period).toEqual(adaptedPeriod);
  });

  it('returns a null period when neither is present', () => {
    expect(adaptIncome(incomeDto({ period: null })).period).toBeNull();
  });
});

describe('adaptIncomeDTO', () => {
  it('maps an income row and its period', () => {
    expect(adaptIncomeDTO({ ...incomeDto(), extra: 'ignored' })).toEqual({
      ...incomeDto(),
      period: periodDto({ type: null }),
    });
  });

  it('keeps a null period when the row has none', () => {
    expect(adaptIncomeDTO({ ...incomeDto(), period: undefined }).period).toBeNull();
  });

  it('returns undefined fields for a missing row', () => {
    expect(adaptIncomeDTO(undefined)).toEqual({
      id: undefined,
      userId: undefined,
      total: undefined,
      currency: undefined,
      paymentDate: undefined,
      comment: undefined,
      period: null,
      createdAt: undefined,
      updatedAt: undefined,
    });
  });
});

describe('adaptIncomeAndPeriodDTO', () => {
  it('adapts the income with the period that comes beside it', () => {
    const income = adaptIncomeAndPeriodDTO({
      income: incomeDto({ period: null }),
      period: periodDto({ id: 'period-3' }),
    });

    expect(income.id).toBe('income-1');
    expect(income.period).toEqual({ ...adaptedPeriod, id: 'period-3' });
  });
});

describe('adaptIncomeCategoryAllocationDTO', () => {
  it('maps the allocation with its category and income', () => {
    const category = categoryDto();

    expect(
      adaptIncomeCategoryAllocationDTO({
        id: 'alloc-1',
        percentage: 0.3,
        amountAllocated: 4500,
        category,
        income: incomeDto(),
      })
    ).toEqual({
      id: 'alloc-1',
      percentage: 0.3,
      amountAllocated: 4500,
      category,
      income: incomeDto(),
    });
  });
});

describe('adaptExpenses', () => {
  const expenseRow = (overrides: object = {}) =>
    ({
      id: 7,
      concept: 'Gas',
      payBefore: new Date('2026-10-15T00:00:00.000Z'),
      total: 800,
      currency: CurrencyCode.MXN,
      userId: 'user-1',
      periodId: 'period-1',
      goalId: undefined,
      goalRole: undefined,
      savingsFundId: undefined,
      comments: 'full tank',
      createdAt,
      updatedAt,
      card: { ...cardDto(), id: 3, currency: undefined },
      sub_category: {
        id: 'sub-1',
        name: 'Fuel',
        userId: 'user-1',
        category: { id: 'cat-1', name: 'Car', userId: null },
      },
      ...overrides,
    }) as unknown as Expense;

  it('maps a Sequelize expense with its card and categories', () => {
    expect(adaptExpenses(expenseRow())).toEqual({
      id: '7',
      concept: 'Gas',
      payBefore: '15 Oct 2026',
      total: '$800.00',
      currency: CurrencyCode.MXN,
      userId: 'user-1',
      periodId: 'period-1',
      goalId: null,
      goalRole: null,
      savingsFundId: null,
      comment: 'full tank',
      createdAt: '01 October',
      updatedAt,
      card: {
        id: '3',
        userId: 'user-1',
        alias: 'Main',
        bank: 'BBVA',
        isDigital: false,
        isDebit: true,
        currency: null,
      },
      category: { id: 'cat-1', name: 'Car', userId: null },
      subCategory: { id: 'sub-1', name: 'Fuel', userId: 'user-1' },
    });
  });

  it('keeps the goal links and a null card', () => {
    const expense = adaptExpenses(
      expenseRow({
        card: null,
        goalId: 'goal-1',
        goalRole: GoalRole.SPENDING,
        savingsFundId: 'fund-1',
      })
    );

    expect(expense.card).toBeNull();
    expect(expense.goalId).toBe('goal-1');
    expect(expense.goalRole).toBe(GoalRole.SPENDING);
    expect(expense.savingsFundId).toBe('fund-1');
  });

  it('logs and returns undefined when the row has no sub category', () => {
    expect(adaptExpenses(expenseRow({ sub_category: undefined }))).toBeUndefined();
    expect(logger.error).toHaveBeenCalledWith(expect.any(TypeError));
  });
});

describe('adaptExpensesDTOInput', () => {
  it('formats an expense DTO for GraphQL', () => {
    expect(adaptExpensesDTOInput(expenseDto({ card: cardDto() }))).toEqual({
      id: 'exp-1',
      concept: 'Market',
      payBefore: '15 Oct 2026',
      total: '$120.50',
      currency: CurrencyCode.MXN,
      foreignAmount: null,
      userId: 'user-1',
      periodId: 'period-1',
      goalId: null,
      goalRole: null,
      savingsFundId: null,
      comment: 'weekly',
      createdAt: '01 Oct 2026',
      updatedAt,
      card: cardDto(),
      category: categoryDto(),
      subCategory: { ...subCategoryDto(), categoryId: undefined, subCategories: undefined },
    });
  });

  it('formats the foreign amount and parses its rate date as UTC', () => {
    const expense = adaptExpensesDTOInput(
      expenseDto({
        foreignAmount: {
          amount: 25,
          currency: CurrencyCode.USD,
          rate: 18.4,
          rateDate: '2026-10-09',
          rateSource: 'BANXICO_FIX',
          fixedRate: true,
        },
        goalId: 'goal-1',
        goalRole: GoalRole.CONTRIBUTION,
        savingsFundId: 'fund-1',
      })
    );

    expect(expense.foreignAmount).toEqual({
      amount: '$25.00',
      currency: CurrencyCode.USD,
      rate: 18.4,
      rateDate: new Date('2026-10-09T00:00:00.000Z'),
      rateSource: 'BANXICO_FIX',
      fixedRate: true,
    });
    expect(expense.goalId).toBe('goal-1');
    expect(expense.goalRole).toBe(GoalRole.CONTRIBUTION);
    expect(expense.savingsFundId).toBe('fund-1');
  });

  it('logs the message and returns undefined when the expense has no category', () => {
    expect(adaptExpensesDTOInput(expenseDto({ category: undefined }))).toBeUndefined();
    expect(logger.error).toHaveBeenCalledWith(expect.stringContaining('Cannot read properties of undefined'));
  });
});

describe('adaptCard', () => {
  it('maps a card model with a string id', () => {
    const card = { ...cardDto(), id: 5 } as unknown as Card;

    expect(adaptCard(card)).toEqual({ ...cardDto(), id: '5' });
  });

  it('logs and returns undefined for a missing card', () => {
    expect(adaptCard(null)).toBeUndefined();
    expect(logger.error).toHaveBeenCalledWith(expect.any(TypeError));
  });
});
