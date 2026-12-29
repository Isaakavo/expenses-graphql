import { GraphQLError } from 'graphql';
import { ExpensesService } from '../../../../src/service/expenses-service.js';
import { RecurrenceService } from '../../../../src/service/recurrence-service.js';
import { logger } from '../../../../src/logger.js';
import { FixedExpenseFrequency } from '../../../../src/generated/graphql.js';
import { execute, sequelizeClient, userId } from '../graphql-test-server.js';
import { expenseDto } from '../fixtures.js';

vi.mock('../../../../src/service/expenses-service.js');
vi.mock('../../../../src/service/recurrence-service.js');
vi.mock('../../../../src/logger.js', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));

beforeEach(() => {
  vi.clearAllMocks();
});

const createInput = {
  concept: 'Groceries',
  total: 1234.5,
  payBefore: '2026-03-15',
  categoryId: 'cat-1',
  subCategoryId: 'sub-1',
  cardId: 'card-1',
};

const parsedCreateInput = { ...createInput, payBefore: new Date('2026-03-15T00:00:00Z') };

const updateInput = {
  id: 'exp-1',
  cardId: 'card-1',
  concept: 'Groceries',
  total: 99.9,
  payBefore: '2026-03-15',
  comment: 'edited',
  subCategoryId: 'sub-1',
};

const baseUpdate = {
  total: 99.9,
  cardId: 'card-1',
  comments: 'edited',
  concept: 'Groceries',
  subCategoryId: 'sub-1',
  payBefore: new Date('2026-03-15T00:00:00Z'),
};

describe('createExpense mutation', () => {
  it('creates the expense through the service scoped to the user', async () => {
    vi.mocked(ExpensesService.prototype.createExpense).mockResolvedValue(expenseDto());

    const result = await execute(
      'mutation Create($input: CreateExpenseInput!) { createExpense(input: $input) { id total payBefore } }',
      { input: createInput }
    );

    expect(ExpensesService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(ExpensesService.prototype.createExpense).toHaveBeenCalledWith(parsedCreateInput);
    expect(result.data).toEqual({ createExpense: { id: 'exp-1', total: '$1,234.50', payBefore: '15 Mar 2026' } });
  });

  it('surfaces the service error code and logs it', async () => {
    vi.mocked(ExpensesService.prototype.createExpense).mockRejectedValue(
      new GraphQLError('Bad card', { extensions: { code: 'VALIDATION_ERROR', argumentName: 'cardId' } })
    );

    const result = await execute(
      'mutation Create($input: CreateExpenseInput!) { createExpense(input: $input) { id } }',
      { input: createInput }
    );

    expect(result.errors?.[0].extensions).toMatchObject({ code: 'VALIDATION_ERROR', argumentName: 'cardId' });
    expect(logger.error).toHaveBeenCalledWith('[createExpense] Bad card', expect.anything());
  });
});

describe('createSplitExpense mutation', () => {
  it('passes the expense and the reimbursable share to the service', async () => {
    vi.mocked(ExpensesService.prototype.createSplitExpense).mockResolvedValue([
      expenseDto(),
      expenseDto({ id: 'exp-2', goalId: 'goal-1' }),
    ]);
    const reimbursable = { goalId: 'goal-1', amount: 200 };

    const result = await execute(
      `mutation Split($input: CreateExpenseInput!, $reimbursable: ReimbursableShareInput!) {
        createSplitExpense(input: $input, reimbursable: $reimbursable) { id goalId }
      }`,
      { input: createInput, reimbursable }
    );

    expect(ExpensesService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(ExpensesService.prototype.createSplitExpense).toHaveBeenCalledWith(parsedCreateInput, reimbursable);
    expect(result.data).toEqual({
      createSplitExpense: [
        { id: 'exp-1', goalId: null },
        { id: 'exp-2', goalId: 'goal-1' },
      ],
    });
  });
});

describe('createFixedExpense mutation', () => {
  const FIXED_MUTATION =
    'mutation Fixed($input: CreateFixedExpenseInput) { createFixedExpense(input: $input) { id } }';
  const fixedInput = {
    ...createInput,
    comment: 'rent',
    goalId: 'goal-1',
    goalRole: 'CONTRIBUTION',
    numberOfRepetitions: 3,
    frequency: 'Monthly',
  };

  it('parses payBefore, applies the default amount mode and returns every expense', async () => {
    vi.mocked(ExpensesService.prototype.createFixedExpenses).mockResolvedValue([
      expenseDto(),
      expenseDto({ id: 'exp-2' }),
    ]);

    const result = await execute(FIXED_MUTATION, { input: fixedInput });

    expect(ExpensesService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(ExpensesService.prototype.createFixedExpenses).toHaveBeenCalledWith({
      concept: 'Groceries',
      total: 1234.5,
      cardId: 'card-1',
      payBefore: new Date(2026, 2, 15),
      comment: 'rent',
      categoryId: 'cat-1',
      subCategoryId: 'sub-1',
      goalId: 'goal-1',
      goalRole: 'CONTRIBUTION',
      foreignAmount: undefined,
      numberOfRepetitions: 3,
      frequency: FixedExpenseFrequency.MONTHLY,
      amountMode: 'PER_OCCURRENCE',
    });
    expect(result.data).toEqual({ createFixedExpense: [{ id: 'exp-1' }, { id: 'exp-2' }] });
  });

  it('forwards savingsFundId and the amount mode only when they are sent', async () => {
    vi.mocked(ExpensesService.prototype.createFixedExpenses).mockResolvedValue([]);
    const foreignAmount = { amount: 50, currency: 'USD', fixedRate: true };

    await execute(FIXED_MUTATION, {
      input: { ...fixedInput, savingsFundId: null, amountMode: 'TOTAL', foreignAmount },
    });

    expect(ExpensesService.prototype.createFixedExpenses).toHaveBeenCalledWith(
      expect.objectContaining({ savingsFundId: null, amountMode: 'TOTAL', foreignAmount })
    );
  });

  it('omits savingsFundId when the client does not send it', async () => {
    vi.mocked(ExpensesService.prototype.createFixedExpenses).mockResolvedValue([]);

    await execute(FIXED_MUTATION, { input: fixedInput });

    expect(vi.mocked(ExpensesService.prototype.createFixedExpenses).mock.calls[0][0]).not.toHaveProperty('savingsFundId');
  });
});

describe('updateExpense mutation', () => {
  const UPDATE_MUTATION =
    'mutation Update($input: UpdateExpenseInput!) { updateExpense(input: $input) { id total comment } }';

  it('keeps the goal, fund and foreign links untouched when they are omitted', async () => {
    vi.mocked(ExpensesService.prototype.updateExpense).mockResolvedValue(expenseDto({ total: 99.9, comments: 'edited' }));

    const result = await execute(UPDATE_MUTATION, { input: updateInput });

    expect(ExpensesService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(ExpensesService.prototype.updateExpense).toHaveBeenCalledWith('exp-1', baseUpdate);
    expect(result.data).toEqual({ updateExpense: { id: 'exp-1', total: '$99.90', comment: 'edited' } });
  });

  it('forwards explicit nulls so the service can unlink', async () => {
    vi.mocked(ExpensesService.prototype.updateExpense).mockResolvedValue(expenseDto());

    await execute(UPDATE_MUTATION, {
      input: { ...updateInput, goalId: null, goalRole: null, savingsFundId: null, foreignAmount: null },
    });

    expect(ExpensesService.prototype.updateExpense).toHaveBeenCalledWith('exp-1', {
      ...baseUpdate,
      goalId: null,
      goalRole: null,
      savingsFundId: null,
      foreignAmount: null,
    });
  });

  it('forwards new links', async () => {
    vi.mocked(ExpensesService.prototype.updateExpense).mockResolvedValue(expenseDto());
    const foreignAmount = { amount: 5, currency: 'USD', fixedRate: false };

    await execute(UPDATE_MUTATION, {
      input: { ...updateInput, goalId: 'goal-1', goalRole: 'SPENDING', savingsFundId: 'fund-1', foreignAmount },
    });

    expect(ExpensesService.prototype.updateExpense).toHaveBeenCalledWith('exp-1', {
      ...baseUpdate,
      goalId: 'goal-1',
      goalRole: 'SPENDING',
      savingsFundId: 'fund-1',
      foreignAmount,
    });
  });
});

describe('deleteExpense mutation', () => {
  it('returns the service result', async () => {
    vi.mocked(ExpensesService.prototype.deleteExpense).mockResolvedValue(true);

    const result = await execute('mutation Delete($id: ID!) { deleteExpense(id: $id) }', { id: 'exp-1' });

    expect(ExpensesService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(ExpensesService.prototype.deleteExpense).toHaveBeenCalledWith('exp-1');
    expect(result.data).toEqual({ deleteExpense: true });
  });
});

describe('recurring expense mutations', () => {
  it('updateRecurringExpense maps the input and applies it with the scope', async () => {
    vi.mocked(RecurrenceService.prototype.updateExpense).mockResolvedValue([
      expenseDto(),
      expenseDto({ id: 'exp-2' }),
    ]);

    const result = await execute(
      `mutation UpdateRecurring($input: UpdateExpenseInput!, $scope: RecurrenceScope!) {
        updateRecurringExpense(input: $input, scope: $scope) { id }
      }`,
      { input: { ...updateInput, goalId: 'goal-1' }, scope: 'FOLLOWING' }
    );

    expect(RecurrenceService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(RecurrenceService.prototype.updateExpense).toHaveBeenCalledWith(
      'exp-1',
      { ...baseUpdate, goalId: 'goal-1' },
      'FOLLOWING'
    );
    expect(result.data).toEqual({ updateRecurringExpense: [{ id: 'exp-1' }, { id: 'exp-2' }] });
  });

  it('deleteRecurringExpense returns the number of deleted expenses', async () => {
    vi.mocked(RecurrenceService.prototype.deleteExpense).mockResolvedValue(4);

    const result = await execute(
      'mutation DeleteRecurring($id: ID!, $scope: RecurrenceScope!) { deleteRecurringExpense(id: $id, scope: $scope) }',
      { id: 'exp-1', scope: 'ALL' }
    );

    expect(RecurrenceService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(RecurrenceService.prototype.deleteExpense).toHaveBeenCalledWith('exp-1', 'ALL');
    expect(result.data).toEqual({ deleteRecurringExpense: 4 });
  });

  it('updateRecurrence returns the adapted series', async () => {
    vi.mocked(RecurrenceService.prototype.updateRecurrence).mockResolvedValue({
      id: 'rec-1',
      frequency: FixedExpenseFrequency.BIWEEKLY,
      expenses: [expenseDto()],
    });
    const input = { id: 'rec-1', frequency: 'Biweekly', count: 6 };

    const result = await execute(
      'mutation Recurrence($input: UpdateRecurrenceInput!) { updateRecurrence(input: $input) { id frequency expenses { id } } }',
      { input }
    );

    expect(RecurrenceService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(RecurrenceService.prototype.updateRecurrence).toHaveBeenCalledWith(input);
    expect(result.data).toEqual({
      updateRecurrence: { id: 'rec-1', frequency: 'Biweekly', expenses: [{ id: 'exp-1' }] },
    });
  });
});
