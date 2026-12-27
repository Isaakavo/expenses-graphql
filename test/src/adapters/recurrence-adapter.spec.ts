import { adaptRecurringSeries } from '../../../src/adapters/recurrence-adapter.js';
import { FixedExpenseFrequency } from '../../../src/generated/graphql.js';
import { expenseDto } from './adapter-fixtures.js';

describe('adaptRecurringSeries', () => {
  it('keeps the series fields and formats each expense', () => {
    const series = adaptRecurringSeries({
      id: 'series-1',
      frequency: FixedExpenseFrequency.MONTHLY,
      expenses: [expenseDto({ id: 'exp-1' }), expenseDto({ id: 'exp-2', total: 99 })],
    });

    expect(series.id).toBe('series-1');
    expect(series.frequency).toBe(FixedExpenseFrequency.MONTHLY);
    expect(series.expenses.map((expense) => [expense.id, expense.total])).toEqual([
      ['exp-1', '$120.50'],
      ['exp-2', '$99.00'],
    ]);
  });
});
