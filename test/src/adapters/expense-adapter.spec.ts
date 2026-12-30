import {
  adaptExpenseDTO,
  adaptExpenseWithCategoryAllocationDTO,
  adaptExpensesByCategoryDTO,
  adaptForeignAmountDTO,
  adaptGroupedExpenses,
  adaptGroupedExpensesDTO,
  adaptRawListExpense,
  adaptSingleRawExpenseDTO,
} from '../../../src/adapters/expense-adapter.js';
import { CurrencyCode, GoalRole } from '../../../src/generated/graphql.js';
import {
  cardDto,
  categoryDto,
  createdAt,
  expenseDto,
  subCategoryDto,
  updatedAt,
} from './adapter-fixtures.js';

const foreignColumns = {
  originalTotal: '25.50',
  originalCurrency: CurrencyCode.USD,
  exchangeRate: '18.4',
  rateDate: '2026-10-09',
  rateSource: 'BANXICO_FIX',
  fixedRate: true,
};

const foreignAmount = {
  amount: 25.5,
  currency: CurrencyCode.USD,
  rate: 18.4,
  rateDate: '2026-10-09',
  rateSource: 'BANXICO_FIX',
  fixedRate: true,
};

const categoryColumns = {
  id: 'cat-1',
  userId: 'user-1',
  name: 'Food',
  createdAt,
  updatedAt,
};
const subCategory = subCategoryDto();

const expenseColumns = {
  id: 'exp-1',
  userId: 'user-1',
  periodId: 'period-1',
  subCategoryId: 'sub-1',
  concept: 'Market',
  currency: CurrencyCode.MXN,
  comments: 'weekly',
  payBefore: new Date('2026-10-15T00:00:00.000Z'),
  createdAt,
  updatedAt,
};

const adaptedExpense = {
  ...expenseColumns,
  card: null,
  category: categoryDto({ subCategories: [subCategory] }),
  goalId: null,
  goalRole: null,
  savingsFundId: null,
  total: 120.5,
  foreignAmount: null,
};

describe('adaptForeignAmountDTO', () => {
  it('converts the stored foreign columns to numbers', () => {
    expect(adaptForeignAmountDTO(foreignColumns)).toEqual(foreignAmount);
  });

  it('defaults fixedRate to false', () => {
    expect(adaptForeignAmountDTO({ ...foreignColumns, fixedRate: null }).fixedRate).toBe(false);
  });

  it.each([
    ['originalTotal', { ...foreignColumns, originalTotal: null }],
    ['originalCurrency', { ...foreignColumns, originalCurrency: undefined }],
  ])('returns null without %s', (_column, columns) => {
    expect(adaptForeignAmountDTO(columns)).toBeNull();
  });
});

describe('adaptSingleRawExpenseDTO', () => {
  const rawExpense = (overrides: object = {}) => ({
    ...expenseColumns,
    total: '120.50',
    card: null,
    sub_category: { ...subCategory, category: categoryColumns },
    originalTotal: null,
    originalCurrency: null,
    ...overrides,
  });

  it('maps a raw expense with its sub category as the only one of its category', () => {
    expect(adaptSingleRawExpenseDTO(rawExpense())).toEqual(adaptedExpense);
  });

  it('maps the card, goal links and foreign amount when present', () => {
    const expense = adaptSingleRawExpenseDTO(
      rawExpense({
        card: cardDto(),
        goalId: 'goal-1',
        goalRole: GoalRole.SPENDING,
        savingsFundId: 'fund-1',
        ...foreignColumns,
      })
    );

    expect(expense.card).toEqual(cardDto());
    expect(expense.goalId).toBe('goal-1');
    expect(expense.goalRole).toBe(GoalRole.SPENDING);
    expect(expense.savingsFundId).toBe('fund-1');
    expect(expense.foreignAmount).toEqual(foreignAmount);
  });

  it('maps every expense of a list', () => {
    const list = adaptRawListExpense([rawExpense(), rawExpense({ id: 'exp-2' })]);

    expect(list.map((expense) => expense.id)).toEqual(['exp-1', 'exp-2']);
  });
});

describe('adaptExpenseDTO', () => {
  const customRow = (overrides: object = {}) => ({
    expense: { ...expenseColumns, total: 120.5 },
    card: null,
    category: categoryColumns,
    subCategory,
    ...overrides,
  });

  it('maps a custom query row', () => {
    expect(adaptExpenseDTO(customRow())).toEqual(adaptedExpense);
  });

  it('maps the card, goal links and foreign amount when present', () => {
    const expense = adaptExpenseDTO(
      customRow({
        card: cardDto(),
        expense: {
          ...expenseColumns,
          total: 10,
          goalId: 'goal-1',
          goalRole: GoalRole.CONTRIBUTION,
          savingsFundId: 'fund-1',
          ...foreignColumns,
        },
      })
    );

    expect(expense.card).toEqual(cardDto());
    expect(expense.goalRole).toBe(GoalRole.CONTRIBUTION);
    expect(expense.savingsFundId).toBe('fund-1');
    expect(expense.foreignAmount).toEqual(foreignAmount);
  });
});

describe('adaptGroupedExpensesDTO', () => {
  it('flattens each grouped row into an expense DTO and parses the total', () => {
    const grouped = adaptGroupedExpensesDTO({
      date: '2026-10-15T00:00:00.000Z',
      total: '541.50',
      expenses: [
        {
          expense: { ...expenseColumns, total: 120.5 },
          card: cardDto(),
          category: categoryColumns,
          subCategory,
        },
      ],
    });

    expect(grouped).toEqual({
      date: '2026-10-15T00:00:00.000Z',
      total: 541.5,
      expenses: [{ ...adaptedExpense, card: cardDto() }],
    });
  });

  it('keeps a null card', () => {
    const grouped = adaptGroupedExpensesDTO({
      date: '2026-10-15T00:00:00.000Z',
      total: '120.50',
      expenses: [
        { expense: { ...expenseColumns, total: 120.5 }, card: null, category: categoryColumns, subCategory },
      ],
    });

    expect(grouped.expenses).toEqual([adaptedExpense]);
  });
});

describe('adaptGroupedExpenses', () => {
  it('formats the day in UTC, the total as currency and each expense', () => {
    const [group] = adaptGroupedExpenses([
      { date: '2026-10-15T00:00:00.000Z', total: 1234.5, expenses: [expenseDto()] },
    ]);

    expect(group.date).toBe('Thu 15 Oct');
    expect(group.total).toBe('$1,234.50');
    expect(group.expenses).toHaveLength(1);
    expect(group.expenses[0]).toMatchObject({ id: 'exp-1', total: '$120.50' });
  });
});

describe('adaptExpenseWithCategoryAllocationDTO', () => {
  it('nests the category of a spent total', () => {
    expect(
      adaptExpenseWithCategoryAllocationDTO({
        totalSpent: 300,
        categoryId: 'cat-1',
        categoryName: 'Food',
      })
    ).toEqual({ totalSpent: 300, category: { id: 'cat-1', name: 'Food' } });
  });
});

describe('adaptExpensesByCategoryDTO', () => {
  it('groups expenses by category and sub category with formatted totals', () => {
    const fuel = subCategoryDto({ id: 'sub-2', name: 'Fuel', categoryId: 'cat-2' });
    const car = categoryDto({ id: 'cat-2', name: 'Car', subCategories: [fuel] });

    const groups = adaptExpensesByCategoryDTO([
      expenseDto({ id: 'exp-1', total: 100 }),
      expenseDto({ id: 'exp-2', total: 50.25 }),
      expenseDto({ id: 'exp-3', total: 800, category: car }),
    ]);

    expect(groups).toHaveLength(2);
    expect(groups[0].category).toEqual({ id: 'cat-1', userId: 'user-1', name: 'Food', key: null, icon: null, isSystem: false });
    expect(groups[0].total).toBe('$150.25');
    expect(groups[0].subCategories).toHaveLength(1);
    expect(groups[0].subCategories[0].subCategory).toEqual({
      id: 'sub-1',
      userId: 'user-1',
      name: 'Groceries',
      key: null,
      icon: null,
      isSystem: false,
    });
    expect(groups[0].subCategories[0].total).toBe('$150.25');
    expect(groups[0].subCategories[0].expenses.map((expense) => expense.id)).toEqual([
      'exp-1',
      'exp-2',
    ]);
    expect(groups[1].category.name).toBe('Car');
    expect(groups[1].total).toBe('$800.00');
    expect(groups[1].subCategories[0].subCategory.name).toBe('Fuel');
  });

  it('counts an expense without sub category only in the category total', () => {
    const [group] = adaptExpensesByCategoryDTO([
      expenseDto({ total: 40, category: categoryDto({ subCategories: [] }) }),
    ]);

    expect(group.total).toBe('$40.00');
    expect(group.subCategories).toEqual([]);
  });

  it('returns nothing for no expenses', () => {
    expect(adaptExpensesByCategoryDTO([])).toEqual([]);
  });
});
