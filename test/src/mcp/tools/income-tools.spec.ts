import { describe, it, expect, vi, beforeEach } from 'vitest';
import { sequelizeClient } from '../../../../src/database/client.js';
import { IncomeService } from '../../../../src/service/income-service.js';
import { ExpensesService } from '../../../../src/service/expenses-service.js';
import { registerIncomeTools } from '../../../../src/mcp/tools/income-tools.js';
import { CurrencyCode } from '../../../../src/generated/graphql.js';
import { connectTools, resultJson, resultText } from '../mcp-test-client.js';

const incomeService = vi.hoisted(() => ({
  getAllIncomes: vi.fn(),
  getIncomeByPeriod: vi.fn(),
  createIncome: vi.fn(),
  deleteIncome: vi.fn(),
}));
const expenseService = vi.hoisted(() => ({ getExpensesGroupedExpenses: vi.fn() }));

vi.mock('../../../../src/database/client.js', () => ({ sequelizeClient: { name: 'test-client' } }));
vi.mock('../../../../src/service/income-service.js', () => ({
  IncomeService: vi.fn(function () {
    return incomeService;
  }),
}));
vi.mock('../../../../src/service/expenses-service.js', () => ({
  ExpensesService: vi.fn(function () {
    return expenseService;
  }),
}));
vi.mock('../../../../src/adapters/income-adapter.js', async (importOriginal) => ({
  formatCurrency: (await importOriginal<typeof import('../../../../src/adapters/income-adapter.js')>()).formatCurrency,
  adaptSingleIncome: (income: { id: string }) => ({ id: income.id, adapted: 'income' }),
}));
vi.mock('../../../../src/adapters/expense-adapter.js', () => ({
  adaptGroupedExpenses: (groups: { name: string }[]) => groups.map((group) => ({ group: group.name })),
}));

const userId = 'user-1';
const connect = () => connectTools((server) => registerIncomeTools(server, userId));

beforeEach(() => {
  vi.clearAllMocks();
});

describe('list-incomes', () => {
  it('returns the adapted incomes with formatted totals per currency', async () => {
    incomeService.getAllIncomes.mockResolvedValue([
      { id: 'i1', total: 1000, currency: CurrencyCode.MXN },
      { id: 'i2', total: 234.56, currency: CurrencyCode.MXN },
      { id: 'i3', total: 50, currency: CurrencyCode.USD },
    ]);
    const client = await connect();

    const result = await client.callTool({ name: 'list-incomes' });

    expect(IncomeService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(resultJson(result)).toEqual({
      incomes: [
        { id: 'i1', adapted: 'income' },
        { id: 'i2', adapted: 'income' },
        { id: 'i3', adapted: 'income' },
      ],
      total: '$1,284.56',
      totalByCurrency: { MXN: '$1,234.56', USD: '$50.00' },
      count: 3,
    });
  });

  it('returns zero totals when there are no incomes', async () => {
    incomeService.getAllIncomes.mockResolvedValue([]);
    const client = await connect();

    const result = await client.callTool({ name: 'list-incomes' });

    expect(resultJson(result)).toEqual({ incomes: [], total: '$0.00', totalByCurrency: {}, count: 0 });
  });

  it('returns the service error message', async () => {
    incomeService.getAllIncomes.mockRejectedValue(new Error('boom'));
    const client = await connect();

    const result = await client.callTool({ name: 'list-incomes' });

    expect(result.isError).toBe(true);
    expect(resultText(result)).toBe('Error: boom');
  });
});

describe('incomes-with-expenses', () => {
  const groupedExpenses = [
    {
      name: 'Food',
      expenses: [
        { total: 200, currency: CurrencyCode.MXN, foreignAmount: null },
        { total: 340, currency: CurrencyCode.MXN, foreignAmount: { amount: 20, currency: CurrencyCode.USD } },
      ],
    },
    { name: 'Home', expenses: [{ total: 60, currency: CurrencyCode.MXN }] },
  ];

  it('combines incomes and grouped expenses into totals and the remaining balance', async () => {
    incomeService.getIncomeByPeriod.mockResolvedValue({
      incomes: [{ id: 'i1' }],
      incomesTotal: 2000,
      incomesTotalByCurrency: { MXN: 2000 },
    });
    expenseService.getExpensesGroupedExpenses.mockResolvedValue({
      expenses: groupedExpenses,
      expensesTotal: 600,
    });
    const client = await connect();

    const result = await client.callTool({
      name: 'incomes-with-expenses',
      arguments: { periodId: 'p1', startDate: '2026-03-01T00:00:00.000Z', endDate: '2026-03-15T00:00:00.000Z' },
    });

    const start = new Date('2026-03-01T00:00:00.000Z');
    const end = new Date('2026-03-15T00:00:00.000Z');
    expect(IncomeService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(ExpensesService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(incomeService.getIncomeByPeriod).toHaveBeenCalledWith('p1', start, end);
    expect(expenseService.getExpensesGroupedExpenses).toHaveBeenCalledWith('p1', start, end);
    expect(resultJson(result)).toEqual({
      incomes: [{ id: 'i1' }],
      groupedExpenses: [{ group: 'Food' }, { group: 'Home' }],
      incomesTotal: '$2,000.00',
      expensesTotal: '$600.00',
      remaining: '$1,400.00',
      incomesTotalByCurrency: { MXN: '$2,000.00' },
      expensesByOriginalCurrency: { MXN: '$260.00', USD: '$20.00' },
    });
  });

  it('passes undefined dates when none are given and reports a negative balance', async () => {
    incomeService.getIncomeByPeriod.mockResolvedValue({
      incomes: [],
      incomesTotal: 0,
      incomesTotalByCurrency: {},
    });
    expenseService.getExpensesGroupedExpenses.mockResolvedValue({ expenses: [], expensesTotal: 125.5 });
    const client = await connect();

    const result = await client.callTool({ name: 'incomes-with-expenses', arguments: {} });

    expect(incomeService.getIncomeByPeriod).toHaveBeenCalledWith(undefined, undefined, undefined);
    expect(expenseService.getExpensesGroupedExpenses).toHaveBeenCalledWith(undefined, undefined, undefined);
    expect(resultJson(result)).toMatchObject({ remaining: '-$125.50', expensesByOriginalCurrency: {} });
  });

  it('returns the service error message', async () => {
    incomeService.getIncomeByPeriod.mockRejectedValue(new Error('boom'));
    const client = await connect();

    const result = await client.callTool({ name: 'incomes-with-expenses', arguments: {} });

    expect(result.isError).toBe(true);
    expect(resultText(result)).toBe('Error: boom');
    expect(expenseService.getExpensesGroupedExpenses).not.toHaveBeenCalled();
  });
});

describe('create-income', () => {
  it('creates the income and returns it adapted', async () => {
    incomeService.createIncome.mockResolvedValue({ id: 'i1' });
    const client = await connect();

    const result = await client.callTool({
      name: 'create-income',
      arguments: { total: 1500, paymentDate: '2026-03-15', comment: 'salary' },
    });

    expect(IncomeService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(incomeService.createIncome).toHaveBeenCalledWith({
      total: 1500,
      paymentDate: new Date('2026-03-15T00:00:00Z'),
      comment: 'salary',
    });
    expect(resultJson(result)).toEqual({ id: 'i1', adapted: 'income' });
  });

  it('rejects a non-positive total', async () => {
    const client = await connect();

    const result = await client.callTool({
      name: 'create-income',
      arguments: { total: 0, paymentDate: '2026-03-15' },
    });

    expect(result.isError).toBe(true);
    expect(resultText(result)).toContain('Input validation error');
    expect(incomeService.createIncome).not.toHaveBeenCalled();
  });

  it('returns the service error message', async () => {
    incomeService.createIncome.mockRejectedValue(new Error('No period for that date'));
    const client = await connect();

    const result = await client.callTool({
      name: 'create-income',
      arguments: { total: 1500, paymentDate: '2026-03-15' },
    });

    expect(result.isError).toBe(true);
    expect(resultText(result)).toBe('Error: No period for that date');
  });
});

describe('delete-income', () => {
  it('returns the delete result with the id', async () => {
    incomeService.deleteIncome.mockResolvedValue(true);
    const client = await connect();

    const result = await client.callTool({ name: 'delete-income', arguments: { id: 'i1' } });

    expect(IncomeService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(incomeService.deleteIncome).toHaveBeenCalledWith({ id: 'i1' });
    expect(resultJson(result)).toEqual({ deleted: true, id: 'i1' });
  });

  it('returns the service error message', async () => {
    incomeService.deleteIncome.mockRejectedValue(new Error('Income not found'));
    const client = await connect();

    const result = await client.callTool({ name: 'delete-income', arguments: { id: 'i1' } });

    expect(result.isError).toBe(true);
    expect(resultText(result)).toBe('Error: Income not found');
  });
});
