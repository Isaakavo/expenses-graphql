import { describe, it, expect, vi, beforeEach } from 'vitest';
import { sequelizeClient } from '../../../../src/database/client.js';
import { ExpensesService } from '../../../../src/service/expenses-service.js';
import { registerExpenseTools } from '../../../../src/mcp/tools/expense-tools.js';
import { CurrencyCode } from '../../../../src/generated/graphql.js';
import { connectTools, resultJson, resultText } from '../mcp-test-client.js';

const service = vi.hoisted(() => ({
  getAllExpenses: vi.fn(),
  getExpenseById: vi.fn(),
  createExpense: vi.fn(),
  createSplitExpense: vi.fn(),
  updateExpense: vi.fn(),
  getExpensesByCategory: vi.fn(),
  deleteExpense: vi.fn(),
}));

vi.mock('../../../../src/database/client.js', () => ({ sequelizeClient: { name: 'test-client' } }));
vi.mock('../../../../src/service/expenses-service.js', () => ({
  ExpensesService: vi.fn(function () {
    return service;
  }),
}));
vi.mock('../../../../src/adapters/income-adapter.js', () => ({
  adaptExpensesDTOInput: (expense: { id: string }) => ({ id: expense.id, adapted: 'expense' }),
}));
vi.mock('../../../../src/adapters/expense-adapter.js', () => ({
  adaptExpensesByCategoryDTO: (groups: { category: string }[]) => ({
    adapted: 'by-category',
    categories: groups.map((group) => group.category),
  }),
}));

const userId = 'user-1';
const connect = () => connectTools((server) => registerExpenseTools(server, userId));

const createInput = {
  concept: 'Dinner',
  total: 1234.56,
  payBefore: '2026-03-01T00:00:00.000Z',
  periodId: 'p1',
  categoryId: 'c1',
  subCategoryId: 's1',
  cardId: 'card-1',
  comment: 'with friends',
};

const expectedExpense = {
  concept: 'Dinner',
  total: 1234.56,
  periodId: 'p1',
  categoryId: 'c1',
  subCategoryId: 's1',
  cardId: 'card-1',
  comments: 'with friends',
  payBefore: new Date('2026-03-01T00:00:00.000Z'),
  foreignAmount: undefined,
  savingsFundId: undefined,
};

const updateInput = {
  id: 'e1',
  concept: 'Lunch',
  total: 99,
  payBefore: '2026-03-02T00:00:00.000Z',
  subCategoryId: 's2',
};

beforeEach(() => {
  vi.clearAllMocks();
});

describe('list-expenses', () => {
  it('lists every expense of the user adapted', async () => {
    service.getAllExpenses.mockResolvedValue([{ id: 'e1' }, { id: 'e2' }]);
    const client = await connect();

    const result = await client.callTool({ name: 'list-expenses' });

    expect(ExpensesService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(resultJson(result)).toEqual([
      { id: 'e1', adapted: 'expense' },
      { id: 'e2', adapted: 'expense' },
    ]);
  });

  it('returns an error response when the service fails', async () => {
    service.getAllExpenses.mockRejectedValue(new Error('boom'));
    const client = await connect();

    const result = await client.callTool({ name: 'list-expenses' });

    expect(result.isError).toBe(true);
    expect(resultText(result)).toBe('Error: boom');
  });
});

describe('get-expense', () => {
  it('returns the adapted expense', async () => {
    service.getExpenseById.mockResolvedValue({ id: 'e1' });
    const client = await connect();

    const result = await client.callTool({ name: 'get-expense', arguments: { expenseId: 'e1' } });

    expect(ExpensesService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(service.getExpenseById).toHaveBeenCalledWith('e1');
    expect(resultJson(result)).toEqual({ id: 'e1', adapted: 'expense' });
  });

  it('returns a not found error when the expense does not exist', async () => {
    service.getExpenseById.mockResolvedValue(null);
    const client = await connect();

    const result = await client.callTool({ name: 'get-expense', arguments: { expenseId: 'missing' } });

    expect(result.isError).toBe(true);
    expect(resultText(result)).toBe('Error: Expense not found');
  });

  it('returns an error response when the service fails', async () => {
    service.getExpenseById.mockRejectedValue(new Error('boom'));
    const client = await connect();

    const result = await client.callTool({ name: 'get-expense', arguments: { expenseId: 'e1' } });

    expect(result.isError).toBe(true);
    expect(resultText(result)).toBe('Error: boom');
  });

  it('requires the expense id', async () => {
    const client = await connect();

    const result = await client.callTool({ name: 'get-expense', arguments: {} });

    expect(result.isError).toBe(true);
    expect(resultText(result)).toContain('Input validation error');
    expect(service.getExpenseById).not.toHaveBeenCalled();
  });
});

describe('create-expense', () => {
  it('maps the input to the service input and returns the created expense', async () => {
    service.createExpense.mockResolvedValue({ id: 'e1' });
    const client = await connect();

    const result = await client.callTool({ name: 'create-expense', arguments: createInput });

    expect(ExpensesService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(service.createExpense).toHaveBeenCalledWith(expectedExpense);
    expect(service.createSplitExpense).not.toHaveBeenCalled();
    expect(resultJson(result)).toEqual({ id: 'e1', adapted: 'expense' });
  });

  it('passes the foreign amount and a null savings fund through', async () => {
    service.createExpense.mockResolvedValue({ id: 'e1' });
    const foreignAmount = { amount: 50, currency: CurrencyCode.USD, fixedRate: false };
    const client = await connect();

    await client.callTool({
      name: 'create-expense',
      arguments: { ...createInput, foreignAmount, savingsFundId: null },
    });

    expect(service.createExpense).toHaveBeenCalledWith({
      ...expectedExpense,
      foreignAmount,
      savingsFundId: null,
    });
  });

  it('splits the expense when part of it is reimbursable', async () => {
    service.createSplitExpense.mockResolvedValue([{ id: 'e1' }, { id: 'e2' }]);
    const reimbursable = { goalId: 'g1', amount: 600 };
    const client = await connect();

    const result = await client.callTool({
      name: 'create-expense',
      arguments: { ...createInput, reimbursable },
    });

    expect(service.createSplitExpense).toHaveBeenCalledWith(expectedExpense, reimbursable);
    expect(service.createExpense).not.toHaveBeenCalled();
    expect(resultJson(result)).toEqual([
      { id: 'e1', adapted: 'expense' },
      { id: 'e2', adapted: 'expense' },
    ]);
  });

  it('rejects a non-positive total', async () => {
    const client = await connect();

    const result = await client.callTool({
      name: 'create-expense',
      arguments: { ...createInput, total: -1 },
    });

    expect(result.isError).toBe(true);
    expect(resultText(result)).toContain('Input validation error');
    expect(service.createExpense).not.toHaveBeenCalled();
  });

  it('returns the service error message', async () => {
    service.createExpense.mockRejectedValue(new Error('Period not found'));
    const client = await connect();

    const result = await client.callTool({ name: 'create-expense', arguments: createInput });

    expect(result.isError).toBe(true);
    expect(resultText(result)).toBe('Error: Period not found');
  });
});

describe('update-expense', () => {
  it('maps the input to the service update and returns the expense', async () => {
    service.updateExpense.mockResolvedValue({ id: 'e1' });
    const client = await connect();

    const result = await client.callTool({
      name: 'update-expense',
      arguments: { ...updateInput, cardId: 'card-2', comment: 'note', foreignAmount: null, savingsFundId: 'f1' },
    });

    expect(ExpensesService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(service.updateExpense).toHaveBeenCalledWith('e1', {
      concept: 'Lunch',
      total: 99,
      payBefore: new Date('2026-03-02T00:00:00.000Z'),
      subCategoryId: 's2',
      cardId: 'card-2',
      comments: 'note',
      foreignAmount: null,
      savingsFundId: 'f1',
    });
    expect(resultJson(result)).toEqual({ id: 'e1', adapted: 'expense' });
  });

  it('leaves omitted optional fields undefined so the service keeps them', async () => {
    service.updateExpense.mockResolvedValue({ id: 'e1' });
    const client = await connect();

    await client.callTool({ name: 'update-expense', arguments: updateInput });

    expect(service.updateExpense).toHaveBeenCalledWith(
      'e1',
      expect.objectContaining({ foreignAmount: undefined, savingsFundId: undefined, cardId: undefined })
    );
  });

  it('returns the service error message', async () => {
    service.updateExpense.mockRejectedValue(new Error('Expense not found'));
    const client = await connect();

    const result = await client.callTool({ name: 'update-expense', arguments: updateInput });

    expect(result.isError).toBe(true);
    expect(resultText(result)).toBe('Error: Expense not found');
  });
});

describe('expenses-by-category', () => {
  it('parses the dates and forwards every filter', async () => {
    service.getExpensesByCategory.mockResolvedValue([{ category: 'Food' }]);
    const client = await connect();

    const result = await client.callTool({
      name: 'expenses-by-category',
      arguments: {
        periodId: 'p1',
        startDate: '2026-03-01T00:00:00.000Z',
        endDate: '2026-03-15T00:00:00.000Z',
        subCategoryIds: ['s1', 's2'],
        cardId: 'card-1',
      },
    });

    expect(ExpensesService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(service.getExpensesByCategory).toHaveBeenCalledWith(
      'p1',
      new Date('2026-03-01T00:00:00.000Z'),
      new Date('2026-03-15T00:00:00.000Z'),
      ['s1', 's2'],
      'card-1'
    );
    expect(resultJson(result)).toEqual({ adapted: 'by-category', categories: ['Food'] });
  });

  it('passes undefined for every omitted filter', async () => {
    service.getExpensesByCategory.mockResolvedValue([]);
    const client = await connect();

    await client.callTool({ name: 'expenses-by-category', arguments: {} });

    expect(service.getExpensesByCategory).toHaveBeenCalledWith(
      undefined,
      undefined,
      undefined,
      undefined,
      undefined
    );
  });

  it('returns the service error message', async () => {
    service.getExpensesByCategory.mockRejectedValue(new Error('boom'));
    const client = await connect();

    const result = await client.callTool({ name: 'expenses-by-category', arguments: {} });

    expect(result.isError).toBe(true);
    expect(resultText(result)).toBe('Error: boom');
  });
});

describe('delete-expense', () => {
  it('returns the delete result with the id', async () => {
    service.deleteExpense.mockResolvedValue(true);
    const client = await connect();

    const result = await client.callTool({ name: 'delete-expense', arguments: { id: 'e1' } });

    expect(ExpensesService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(service.deleteExpense).toHaveBeenCalledWith('e1');
    expect(resultJson(result)).toEqual({ deleted: true, id: 'e1' });
  });

  it('returns the service error message', async () => {
    service.deleteExpense.mockRejectedValue(new Error('Expense not found'));
    const client = await connect();

    const result = await client.callTool({ name: 'delete-expense', arguments: { id: 'e1' } });

    expect(result.isError).toBe(true);
    expect(resultText(result)).toBe('Error: Expense not found');
  });
});
