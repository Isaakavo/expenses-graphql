import { describe, it, expect, vi, afterEach } from 'vitest';
import { Sequelize } from 'sequelize';
import { createLoaders } from '../../../src/loaders/index.js';
import { GoalRepository } from '../../../src/repository/goal-repository.js';
import { ExpenseDTO } from '../../../src/dto/expense-dto.js';
import { GoalReimbursementDTO } from '../../../src/dto/goal-dto.js';
import { FixedExpenseFrequency } from '../../../src/generated/graphql.js';
import { GoalService } from '../../../src/service/goal-service.js';
import { RecurrenceService } from '../../../src/service/recurrence-service.js';
import { SavingsService } from '../../../src/service/savings-service.js';

const exp = (id: string, goalId: string) => ({ id, goalId }) as ExpenseDTO;
const newLoaders = () =>
  createLoaders('user', new Sequelize('sqlite::memory:', { logging: false }));

afterEach(() => {
  vi.restoreAllMocks();
});

describe('createLoaders', () => {
  it('batches goalExpenses loads of the same tick into one repository call', async () => {
    const spy = vi
      .spyOn(GoalRepository.prototype, 'getExpensesByGoalIds')
      .mockResolvedValue([exp('e1', 'b'), exp('e2', 'a'), exp('e3', 'b')]);
    const loaders = createLoaders(
      'user',
      new Sequelize('sqlite::memory:', { logging: false })
    );

    const [a, b, c] = await Promise.all([
      loaders.goalExpenses.load('a'),
      loaders.goalExpenses.load('b'),
      loaders.goalExpenses.load('c'),
    ]);

    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith(['a', 'b', 'c']);
    expect(a.map((e) => e.id)).toEqual(['e2']);
    expect(b.map((e) => e.id)).toEqual(['e1', 'e3']);
    expect(c).toEqual([]);
    spy.mockRestore();
  });

  it('batches goalAmounts and caches each expense', async () => {
    const spy = vi
      .spyOn(GoalService.prototype, 'getGoalAmountsByExpenseIds')
      .mockResolvedValue(['$10.00', null]);
    const loaders = newLoaders();

    const [first, second] = await Promise.all([
      loaders.goalAmounts.load('e1'),
      loaders.goalAmounts.load('e2'),
    ]);
    const again = await loaders.goalAmounts.load('e1');

    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy).toHaveBeenCalledWith(['e1', 'e2']);
    expect([first, second, again]).toEqual(['$10.00', null, '$10.00']);
  });

  it('batches goalReimbursements without caching', async () => {
    const reimbursement: GoalReimbursementDTO = {
      id: 'r1',
      goalId: 'a',
      amount: 5,
      receivedOn: '2026-01-01',
      comment: null,
    };
    const spy = vi
      .spyOn(GoalService.prototype, 'getReimbursementsGroupedByGoalIds')
      .mockResolvedValueOnce([[reimbursement], []])
      .mockResolvedValueOnce([[reimbursement]]);
    const loaders = newLoaders();

    const result = await Promise.all([
      loaders.goalReimbursements.load('a'),
      loaders.goalReimbursements.load('b'),
    ]);
    await loaders.goalReimbursements.load('a');

    expect(spy).toHaveBeenNthCalledWith(1, ['a', 'b']);
    expect(spy).toHaveBeenNthCalledWith(2, ['a']);
    expect(result).toEqual([[reimbursement], []]);
  });

  it('batches expenseRecurrences without caching', async () => {
    const recurrence = {
      id: 'rec-1',
      frequency: FixedExpenseFrequency.MONTHLY,
      position: 1,
      count: 3,
      plannedTotal: null,
    };
    const spy = vi
      .spyOn(RecurrenceService.prototype, 'getPositions')
      .mockResolvedValue([recurrence, null]);
    const loaders = newLoaders();

    const result = await Promise.all([
      loaders.expenseRecurrences.load('e1'),
      loaders.expenseRecurrences.load('e2'),
    ]);

    expect(spy).toHaveBeenCalledWith(['e1', 'e2']);
    expect(result).toEqual([recurrence, null]);
  });

  it('loads one savings summary per fund and caches it', async () => {
    const summary = { balance: 100n, scheduled: 0n, pendingRateCount: 0 };
    const spy = vi
      .spyOn(SavingsService.prototype, 'getSummary')
      .mockImplementation(async (fundId) => (fundId === 'f1' ? summary : null));
    const loaders = newLoaders();

    const result = await Promise.all([
      loaders.savingsSummaries.load('f1'),
      loaders.savingsSummaries.load('f2'),
    ]);
    await loaders.savingsSummaries.load('f1');

    expect(spy.mock.calls).toEqual([['f1'], ['f2']]);
    expect(result).toEqual([summary, null]);
  });
});
