import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Sequelize } from 'sequelize';
import { PeriodRepository } from '../../../src/repository/period-repository.js';
import { ExpenseRepository } from '../../../src/repository/expense-repository.js';
import { ExpenseInput, ExpensesService } from '../../../src/service/expenses-service.js';
import { ExpenseDTO } from '../../../src/dto/expense-dto.js';
import {
  CurrencyCode,
  FixedExpenseFrequency,
  GoalKind,
  GoalRole,
  SeriesAmountMode,
} from '../../../src/generated/graphql.js';

type ServiceInternals = {
  periodRepository: Pick<PeriodRepository, 'getPeriodBy' | 'createPeriod'>;
  expenseRepository: Pick<ExpenseRepository, 'createExpense'>;
};

const internals = (service: ExpensesService) => service as unknown as ServiceInternals;

const userId = 'test-user';
let service: ExpensesService;

const mockTransaction = {
  commit: vi.fn(),
  rollback: vi.fn(),
};

const mockSequelize = {
  transaction: vi.fn().mockResolvedValue(mockTransaction),
} as unknown as Sequelize;

const basePeriod = {
  id: 'period-1',
  userId,
  startDate: '2026-04-01',
  endDate: '2026-04-14',
};

const baseFixedInput = {
  concept: 'Rent',
  total: 5000,
  payBefore: new Date('2026-04-01T00:00:00Z'),
  categoryId: 'cat-1',
  subCategoryId: 'sub-1',
  numberOfRepetitions: 3,
  frequency: FixedExpenseFrequency.MONTHLY,
};

beforeEach(() => {
  vi.clearAllMocks();
  service = new ExpensesService(userId, mockSequelize);
  Object.assign(service, {
    cardRepository: { ownsCard: vi.fn().mockResolvedValue(true) },
    userSettingsService: {
      getDefaultCurrency: vi.fn().mockResolvedValue(CurrencyCode.USD),
    },
    incomeRepository: { getCurrencyByPeriod: vi.fn().mockResolvedValue(null) },
    recurrenceRepository: { create: vi.fn().mockResolvedValue({ id: 'recurrence-1' }) },
    savingsService: {
      resolveExpenseFund: vi.fn().mockResolvedValue(null),
      isSavingsSubCategory: vi.fn().mockResolvedValue(false),
      assertOpenLedgers: vi.fn(),
      assertLedgerEdit: vi.fn(),
      restateExpenses: vi.fn(),
    },
  });
});

describe('createFixedExpenses', () => {
  it('creates the correct number of monthly expenses', async () => {
    const mockGetPeriodBy = vi.fn().mockResolvedValue(basePeriod);
    const mockCreateExpense = vi.fn().mockImplementation((input) => ({
      id: crypto.randomUUID(),
      ...input,
      userId,
      card: null,
      category: { id: input.categoryId, name: 'Test', subCategories: [{ id: input.subCategoryId, name: 'Sub' }] },
      createdAt: new Date(),
      updatedAt: new Date(),
    }));

    internals(service).periodRepository = {
      getPeriodBy: mockGetPeriodBy,
      createPeriod: vi.fn(),
    };
    internals(service).expenseRepository = {
      createExpense: mockCreateExpense,
    };

    const result = await service.createFixedExpenses(baseFixedInput);

    expect(result).toHaveLength(3);
    expect(mockCreateExpense).toHaveBeenCalledTimes(3);
    expect(
      mockCreateExpense.mock.calls.map(([input]) => [input.recurrenceId, input.recurrenceIndex])
    ).toEqual([
      ['recurrence-1', 0],
      ['recurrence-1', 1],
      ['recurrence-1', 2],
    ]);
    expect(mockTransaction.commit).toHaveBeenCalled();
    expect(mockTransaction.rollback).not.toHaveBeenCalled();
  });

  it('creates biweekly expenses with 15-day intervals', async () => {
    const mockGetPeriodBy = vi.fn().mockResolvedValue(basePeriod);
    const mockCreateExpense = vi.fn().mockImplementation((input) => ({
      id: crypto.randomUUID(),
      ...input,
      userId,
      card: null,
      category: { id: input.categoryId, name: 'Test', subCategories: [{ id: input.subCategoryId, name: 'Sub' }] },
      createdAt: new Date(),
      updatedAt: new Date(),
    }));

    internals(service).periodRepository = {
      getPeriodBy: mockGetPeriodBy,
      createPeriod: vi.fn(),
    };
    internals(service).expenseRepository = {
      createExpense: mockCreateExpense,
    };

    await service.createFixedExpenses({
      ...baseFixedInput,
      frequency: FixedExpenseFrequency.BIWEEKLY,
    });

    const payBeforeDates = mockCreateExpense.mock.calls.map(
      (call) => call[0].payBefore
    );
    expect(payBeforeDates[0].toISOString()).toBe('2026-04-01T00:00:00.000Z');
    expect(payBeforeDates[1].toISOString()).toBe('2026-04-14T00:00:00.000Z');
    expect(payBeforeDates[2].toISOString()).toBe('2026-04-27T00:00:00.000Z');
  });

  it('creates monthly expenses advancing by month', async () => {
    const mockGetPeriodBy = vi.fn().mockResolvedValue(basePeriod);
    const mockCreateExpense = vi.fn().mockImplementation((input) => ({
      id: crypto.randomUUID(),
      ...input,
      userId,
      card: null,
      category: { id: input.categoryId, name: 'Test', subCategories: [{ id: input.subCategoryId, name: 'Sub' }] },
      createdAt: new Date(),
      updatedAt: new Date(),
    }));

    internals(service).periodRepository = {
      getPeriodBy: mockGetPeriodBy,
      createPeriod: vi.fn(),
    };
    internals(service).expenseRepository = {
      createExpense: mockCreateExpense,
    };

    await service.createFixedExpenses(baseFixedInput);

    const payBeforeDates = mockCreateExpense.mock.calls.map(
      (call) => call[0].payBefore
    );
    expect(payBeforeDates[0].toISOString()).toBe('2026-04-01T00:00:00.000Z');
    expect(payBeforeDates[1].toISOString()).toBe('2026-05-01T00:00:00.000Z');
    expect(payBeforeDates[2].toISOString()).toBe('2026-06-01T00:00:00.000Z');
  });

  it('creates periods when none exist for a target date', async () => {
    const mockGetPeriodBy = vi.fn().mockResolvedValue(null);
    const mockCreatePeriod = vi.fn().mockResolvedValue({ id: 'new-period' });
    const mockCreateExpense = vi.fn().mockImplementation((input) => ({
      id: crypto.randomUUID(),
      ...input,
      userId,
      card: null,
      category: { id: input.categoryId, name: 'Test', subCategories: [{ id: input.subCategoryId, name: 'Sub' }] },
      createdAt: new Date(),
      updatedAt: new Date(),
    }));

    internals(service).periodRepository = {
      getPeriodBy: mockGetPeriodBy,
      createPeriod: mockCreatePeriod,
    };
    internals(service).expenseRepository = {
      createExpense: mockCreateExpense,
    };

    await service.createFixedExpenses({
      ...baseFixedInput,
      numberOfRepetitions: 2,
    });

    expect(mockCreatePeriod).toHaveBeenCalledTimes(2);
    expect(mockCreateExpense).toHaveBeenCalledTimes(2);

    const periodIds = mockCreateExpense.mock.calls.map(
      (call) => call[0].periodId
    );
    expect(periodIds).toEqual(['new-period', 'new-period']);
  });

  it('rolls back on error', async () => {
    const mockGetPeriodBy = vi.fn().mockResolvedValue(basePeriod);
    const mockCreateExpense = vi
      .fn()
      .mockRejectedValue(new Error('DB error'));

    internals(service).periodRepository = {
      getPeriodBy: mockGetPeriodBy,
      createPeriod: vi.fn(),
    };
    internals(service).expenseRepository = {
      createExpense: mockCreateExpense,
    };

    await expect(
      service.createFixedExpenses(baseFixedInput)
    ).rejects.toThrow('DB error');

    expect(mockTransaction.rollback).toHaveBeenCalled();
    expect(mockTransaction.commit).not.toHaveBeenCalled();
  });

  it('passes cardId when provided', async () => {
    const mockGetPeriodBy = vi.fn().mockResolvedValue(basePeriod);
    const mockCreateExpense = vi.fn().mockImplementation((input) => ({
      id: crypto.randomUUID(),
      ...input,
      userId,
      card: { id: input.cardId },
      category: { id: input.categoryId, name: 'Test', subCategories: [{ id: input.subCategoryId, name: 'Sub' }] },
      createdAt: new Date(),
      updatedAt: new Date(),
    }));

    internals(service).periodRepository = {
      getPeriodBy: mockGetPeriodBy,
      createPeriod: vi.fn(),
    };
    internals(service).expenseRepository = {
      createExpense: mockCreateExpense,
    };

    await service.createFixedExpenses({
      ...baseFixedInput,
      numberOfRepetitions: 1,
      cardId: 'card-123',
    });

    expect(mockCreateExpense.mock.calls[0][0].cardId).toBe('card-123');
  });
});

describe('createFixedExpenses with a total', () => {
  const echoCreate = () =>
    vi.fn().mockImplementation((input) => ({ id: crypto.randomUUID(), ...input, userId }));

  beforeEach(() => {
    internals(service).periodRepository = {
      getPeriodBy: vi.fn().mockResolvedValue(basePeriod),
      createPeriod: vi.fn(),
    };
  });

  it('splits the total into exact installments and stores it on the series', async () => {
    const createExpense = echoCreate();
    internals(service).expenseRepository = { createExpense };

    await service.createFixedExpenses({
      ...baseFixedInput,
      total: 610,
      numberOfRepetitions: 12,
      frequency: FixedExpenseFrequency.BIWEEKLY,
      amountMode: SeriesAmountMode.TOTAL,
    });

    const totals = createExpense.mock.calls.map(([input]) => input.total);
    expect(totals).toHaveLength(12);
    expect(totals.reduce((acc, total) => acc + Math.round(total * 100), 0)).toBe(61000);
    expect(new Set(totals)).toEqual(new Set([50.83, 50.84]));
    const create = (service as unknown as { recurrenceRepository: { create: ReturnType<typeof vi.fn> } })
      .recurrenceRepository.create;
    expect(create).toHaveBeenCalledWith(FixedExpenseFrequency.BIWEEKLY, 610, { transaction: mockTransaction });
  });

  it('repeats the amount and stores no total per occurrence', async () => {
    const createExpense = echoCreate();
    internals(service).expenseRepository = { createExpense };

    await service.createFixedExpenses(baseFixedInput);

    expect(createExpense.mock.calls.map(([input]) => input.total)).toEqual([5000, 5000, 5000]);
    const create = (service as unknown as { recurrenceRepository: { create: ReturnType<typeof vi.fn> } })
      .recurrenceRepository.create;
    expect(create).toHaveBeenCalledWith(FixedExpenseFrequency.MONTHLY, null, { transaction: mockTransaction });
  });

  it('rejects a total smaller than one cent per installment', async () => {
    internals(service).expenseRepository = { createExpense: echoCreate() };

    await expect(
      service.createFixedExpenses({ ...baseFixedInput, total: 0.02, amountMode: SeriesAmountMode.TOTAL })
    ).rejects.toMatchObject({ extensions: { code: 'VALIDATION_ERROR', argumentName: 'total' } });
    expect(mockSequelize.transaction).not.toHaveBeenCalled();
  });

  it('rejects zero repetitions', async () => {
    await expect(
      service.createFixedExpenses({ ...baseFixedInput, numberOfRepetitions: 0 })
    ).rejects.toMatchObject({ extensions: { code: 'VALIDATION_ERROR', argumentName: 'numberOfRepetitions' } });
  });
});

describe('goal link on expenses', () => {
  const goalId = 'goal-1';
  const baseCreateInput = {
    concept: 'Flights',
    total: 100,
    periodId: 'period-1',
    payBefore: new Date('2026-04-02T00:00:00Z'),
    categoryId: 'cat-1',
    subCategoryId: 'sub-1',
  };
  const withoutPeriod = (input: typeof baseCreateInput) => {
    const rest: Partial<typeof baseCreateInput> = { ...input };
    delete rest.periodId;
    return rest as Omit<typeof baseCreateInput, 'periodId'>;
  };
  const echo = (input: object) => ({ id: 'e-1', ...input });

  let mockCreateExpense: ReturnType<typeof vi.fn>;
  let mockUpdateExpense: ReturnType<typeof vi.fn>;
  let mockAssertGoalLinkable: ReturnType<typeof vi.fn>;
  let mockGetPeriodBy: ReturnType<typeof vi.fn>;
  let mockCreatePeriod: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    mockCreateExpense = vi.fn().mockImplementation(echo);
    mockUpdateExpense = vi.fn().mockImplementation((_id: string, input: object) => echo(input));
    mockAssertGoalLinkable = vi.fn().mockResolvedValue({ id: goalId });
    mockGetPeriodBy = vi.fn().mockResolvedValue(basePeriod);
    mockCreatePeriod = vi.fn().mockResolvedValue({ id: 'new-period' });
    const internals = service as unknown as Record<string, unknown>;
    internals.expenseRepository = {
      createExpense: mockCreateExpense,
      updateExpense: mockUpdateExpense,
      getExpenseState: vi.fn().mockResolvedValue({ periodId: null, originalCurrency: null }),
    };
    internals.periodRepository = {
      getPeriodBy: mockGetPeriodBy,
      createPeriod: mockCreatePeriod,
    };
    internals.goalService = {
      assertGoalLinkable: mockAssertGoalLinkable,
    };
  });

  const goalNotFound = () =>
    Object.assign(new Error('Goal not found'), {
      extensions: { code: 'GOAL_NOT_FOUND' },
    });

  describe('createExpense', () => {
    it('rejects goalId without goalRole', async () => {
      await expect(
        service.createExpense({ ...baseCreateInput, goalId })
      ).rejects.toMatchObject({
        extensions: { code: 'VALIDATION_ERROR', argumentName: 'goalRole' },
      });
      expect(mockCreateExpense).not.toHaveBeenCalled();
    });

    it('rejects goalRole without goalId', async () => {
      await expect(
        service.createExpense({ ...baseCreateInput, goalRole: GoalRole.SPENDING })
      ).rejects.toMatchObject({
        extensions: { code: 'VALIDATION_ERROR', argumentName: 'goalId' },
      });
      expect(mockCreateExpense).not.toHaveBeenCalled();
    });

    it('creates nothing when the goal is not found', async () => {
      mockAssertGoalLinkable.mockRejectedValue(goalNotFound());
      await expect(
        service.createExpense({
          ...baseCreateInput,
          goalId,
          goalRole: GoalRole.CONTRIBUTION,
        })
      ).rejects.toMatchObject({ extensions: { code: 'GOAL_NOT_FOUND' } });
      expect(mockCreateExpense).not.toHaveBeenCalled();
    });

    it('links a CONTRIBUTION expense and keeps the client periodId', async () => {
      await service.createExpense({
        ...baseCreateInput,
        goalId,
        goalRole: GoalRole.CONTRIBUTION,
      });
      expect(mockAssertGoalLinkable).toHaveBeenCalledWith(goalId);
      expect(mockCreateExpense.mock.calls[0][0]).toMatchObject({
        goalId,
        goalRole: GoalRole.CONTRIBUTION,
        periodId: 'period-1',
      });
    });

    it('does not touch goals for an unlinked expense', async () => {
      await service.createExpense(baseCreateInput);
      expect(mockAssertGoalLinkable).not.toHaveBeenCalled();
      expect(mockCreateExpense).toHaveBeenCalledTimes(1);
    });

    it('assigns the period of payBefore to a SPENDING expense without periodId', async () => {
      const noPeriod = withoutPeriod(baseCreateInput);
      await service.createExpense({ ...noPeriod, goalId, goalRole: GoalRole.SPENDING });
      expect(mockGetPeriodBy.mock.calls[0][0]).toEqual({
        date: baseCreateInput.payBefore,
      });
      expect(mockCreatePeriod).not.toHaveBeenCalled();
      expect(mockCreateExpense.mock.calls[0][0].periodId).toBe('period-1');
    });

    it('creates the period when none exists for a SPENDING expense', async () => {
      mockGetPeriodBy.mockResolvedValue(null);
      const noPeriod = withoutPeriod(baseCreateInput);
      await service.createExpense({ ...noPeriod, goalId, goalRole: GoalRole.SPENDING });
      expect(mockCreatePeriod).toHaveBeenCalledTimes(1);
      expect(mockCreateExpense.mock.calls[0][0].periodId).toBe('new-period');
    });

    it('creates no period when the create is rejected by validation', async () => {
      mockGetPeriodBy.mockResolvedValue(null);
      const noPeriod = withoutPeriod(baseCreateInput);
      await expect(
        service.createExpense({
          ...noPeriod,
          concept: '',
          goalId,
          goalRole: GoalRole.SPENDING,
        })
      ).rejects.toThrow('Concept must not be empty');
      expect(mockCreatePeriod).not.toHaveBeenCalled();
      expect(mockSequelize.transaction).not.toHaveBeenCalled();
    });

    it('creates the SPENDING period and expense in one transaction and rolls back together', async () => {
      mockGetPeriodBy.mockResolvedValue(null);
      const noPeriod = withoutPeriod(baseCreateInput);
      await service.createExpense({
        ...noPeriod,
        goalId,
        goalRole: GoalRole.SPENDING,
      });
      expect(mockTransaction.commit).toHaveBeenCalled();
      expect(mockCreateExpense.mock.calls[0][1]).toEqual({
        transaction: mockTransaction,
      });

      mockCreateExpense.mockRejectedValueOnce(new Error('DB error'));
      await expect(
        service.createExpense({
          ...noPeriod,
          goalId,
          goalRole: GoalRole.SPENDING,
        })
      ).rejects.toThrow('DB error');
      expect(mockTransaction.rollback).toHaveBeenCalledTimes(1);
    });

    it('requires payBefore for a SPENDING expense without periodId', async () => {
      await expect(
        service.createExpense({
          ...withoutPeriod(baseCreateInput),
          payBefore: undefined,
          goalId,
          goalRole: GoalRole.SPENDING,
        })
      ).rejects.toMatchObject({
        extensions: { code: 'VALIDATION_ERROR', argumentName: 'payBefore' },
      });
      expect(mockGetPeriodBy).not.toHaveBeenCalled();
      expect(mockCreateExpense).not.toHaveBeenCalled();
    });

    it('still requires periodId for unlinked and CONTRIBUTION expenses', async () => {
      const noPeriod = withoutPeriod(baseCreateInput);
      await expect(service.createExpense(noPeriod)).rejects.toMatchObject({
        extensions: { code: 'VALIDATION_ERROR', argumentName: 'periodId' },
      });
      await expect(
        service.createExpense({ ...noPeriod, goalId, goalRole: GoalRole.CONTRIBUTION })
      ).rejects.toMatchObject({
        extensions: { code: 'VALIDATION_ERROR', argumentName: 'periodId' },
      });
      expect(mockCreateExpense).not.toHaveBeenCalled();
    });

    it('allows a date outside the goal range (service never compares dates)', async () => {
      await service.createExpense({
        ...baseCreateInput,
        payBefore: new Date('1999-01-01T00:00:00Z'),
        goalId,
        goalRole: GoalRole.CONTRIBUTION,
      });
      expect(mockCreateExpense).toHaveBeenCalledTimes(1);
    });
  });

  describe('createSplitExpense', () => {
    const share = { goalId, amount: 60 };

    beforeEach(() => {
      mockAssertGoalLinkable.mockResolvedValue({ id: goalId, kind: GoalKind.REIMBURSABLE });
      (service as unknown as Record<string, unknown>).incomeRepository = {
        getCurrencyByPeriod: vi.fn().mockResolvedValue(CurrencyCode.MXN),
      };
    });

    it('creates the own share and the goal share in one transaction', async () => {
      const created = await service.createSplitExpense(baseCreateInput, share);

      expect(created).toHaveLength(2);
      expect(mockCreateExpense.mock.calls.map(([write]) => [write.total, write.goalRole ?? null])).toEqual([
        [40, null],
        [60, GoalRole.SPENDING],
      ]);
      expect(mockCreateExpense.mock.calls.every(([write, options]) =>
        write.currency === CurrencyCode.MXN &&
        write.periodId === 'period-1' &&
        options.transaction === mockTransaction
      )).toBe(true);
      expect(mockTransaction.commit).toHaveBeenCalled();
    });

    it('rolls both back when one insert fails', async () => {
      mockCreateExpense.mockImplementationOnce(echo).mockRejectedValueOnce(new Error('DB error'));

      await expect(service.createSplitExpense(baseCreateInput, share)).rejects.toThrow('DB error');
      expect(mockTransaction.rollback).toHaveBeenCalledTimes(1);
    });

    it('rejects a savings goal, a linked own share and a missing period', async () => {
      mockAssertGoalLinkable.mockResolvedValue({ id: goalId, kind: GoalKind.SAVINGS });
      await expect(service.createSplitExpense(baseCreateInput, share)).rejects.toMatchObject({
        extensions: { code: 'VALIDATION_ERROR', argumentName: 'reimbursable' },
      });
      await expect(
        service.createSplitExpense({ ...baseCreateInput, goalId, goalRole: GoalRole.CONTRIBUTION }, share)
      ).rejects.toMatchObject({ extensions: { code: 'VALIDATION_ERROR', argumentName: 'goalId' } });
      await expect(
        service.createSplitExpense(withoutPeriod(baseCreateInput), share)
      ).rejects.toMatchObject({ extensions: { code: 'VALIDATION_ERROR', argumentName: 'periodId' } });
      expect(mockCreateExpense).not.toHaveBeenCalled();
    });

    it('creates nothing when the goal belongs to another user', async () => {
      mockAssertGoalLinkable.mockRejectedValue(
        Object.assign(new Error('Goal not found'), { extensions: { code: 'GOAL_NOT_FOUND' } })
      );
      await expect(service.createSplitExpense(baseCreateInput, share)).rejects.toMatchObject({
        extensions: { code: 'GOAL_NOT_FOUND' },
      });
      expect(mockCreateExpense).not.toHaveBeenCalled();
    });
  });

  describe('createFixedExpenses', () => {
    it('rejects a half-set link and creates nothing', async () => {
      await expect(
        service.createFixedExpenses({ ...baseFixedInput, goalRole: GoalRole.SPENDING })
      ).rejects.toMatchObject({
        extensions: { code: 'VALIDATION_ERROR', argumentName: 'goalId' },
      });
      expect(mockCreateExpense).not.toHaveBeenCalled();
      expect(mockSequelize.transaction).not.toHaveBeenCalled();
    });

    it('creates nothing when the goal is not found', async () => {
      mockAssertGoalLinkable.mockRejectedValue(goalNotFound());
      await expect(
        service.createFixedExpenses({
          ...baseFixedInput,
          goalId,
          goalRole: GoalRole.CONTRIBUTION,
        })
      ).rejects.toMatchObject({ extensions: { code: 'GOAL_NOT_FOUND' } });
      expect(mockCreateExpense).not.toHaveBeenCalled();
    });

    it('links every copy to the same goal and role', async () => {
      const result = await service.createFixedExpenses({
        ...baseFixedInput,
        goalId,
        goalRole: GoalRole.CONTRIBUTION,
      });
      expect(result).toHaveLength(3);
      expect(mockAssertGoalLinkable).toHaveBeenCalledTimes(1);
      mockCreateExpense.mock.calls.forEach(([created]) => {
        expect(created).toMatchObject({ goalId, goalRole: GoalRole.CONTRIBUTION });
      });
    });

    it('leaves copies unlinked when no goal is given', async () => {
      await service.createFixedExpenses(baseFixedInput);
      mockCreateExpense.mock.calls.forEach(([created]) => {
        expect(created.goalId).toBeNull();
        expect(created.goalRole).toBeNull();
      });
    });
  });

  describe('updateExpense', () => {
    const baseUpdate = {
      concept: 'Flights',
      total: 100,
      payBefore: new Date('2026-04-02T00:00:00Z'),
      subCategoryId: 'sub-1',
    };

    it('leaves the link untouched when the keys are omitted', async () => {
      await service.updateExpense('e-1', baseUpdate);
      const sent = mockUpdateExpense.mock.calls[0][1];
      expect('goalId' in sent).toBe(false);
      expect('goalRole' in sent).toBe(false);
      expect(mockAssertGoalLinkable).not.toHaveBeenCalled();
    });

    it('unlinks when both are null', async () => {
      await service.updateExpense('e-1', {
        ...baseUpdate,
        goalId: null,
        goalRole: null,
      });
      const sent = mockUpdateExpense.mock.calls[0][1];
      expect(sent.goalId).toBeNull();
      expect(sent.goalRole).toBeNull();
      expect(mockAssertGoalLinkable).not.toHaveBeenCalled();
    });

    it('relinks when both are set', async () => {
      await service.updateExpense('e-1', {
        ...baseUpdate,
        goalId,
        goalRole: GoalRole.SPENDING,
      });
      expect(mockAssertGoalLinkable).toHaveBeenCalledWith(goalId);
      expect(mockUpdateExpense.mock.calls[0][1]).toMatchObject({
        goalId,
        goalRole: GoalRole.SPENDING,
      });
    });

    it('rejects sending only one of the two keys', async () => {
      await expect(
        service.updateExpense('e-1', { ...baseUpdate, goalId })
      ).rejects.toMatchObject({
        extensions: { code: 'VALIDATION_ERROR', argumentName: 'goalRole' },
      });
      await expect(
        service.updateExpense('e-1', { ...baseUpdate, goalRole: null })
      ).rejects.toMatchObject({
        extensions: { code: 'VALIDATION_ERROR', argumentName: 'goalId' },
      });
      expect(mockUpdateExpense).not.toHaveBeenCalled();
    });

    it('rejects a mixed null and value pair', async () => {
      await expect(
        service.updateExpense('e-1', {
          ...baseUpdate,
          goalId: null,
          goalRole: GoalRole.SPENDING,
        })
      ).rejects.toMatchObject({
        extensions: { code: 'VALIDATION_ERROR', argumentName: 'goalId' },
      });
      expect(mockUpdateExpense).not.toHaveBeenCalled();
    });

    it('updates nothing when the goal is not found, before opening a transaction', async () => {
      mockAssertGoalLinkable.mockRejectedValue(goalNotFound());
      await expect(
        service.updateExpense('e-1', {
          ...baseUpdate,
          goalId,
          goalRole: GoalRole.CONTRIBUTION,
        })
      ).rejects.toMatchObject({ extensions: { code: 'GOAL_NOT_FOUND' } });
      expect(mockUpdateExpense).not.toHaveBeenCalled();
      expect(mockSequelize.transaction).not.toHaveBeenCalled();
    });

    it('creates the period when the new date has none instead of crashing', async () => {
      mockGetPeriodBy.mockResolvedValue(null);
      await service.updateExpense('e-1', baseUpdate);
      expect(mockCreatePeriod).toHaveBeenCalledTimes(1);
      expect(mockUpdateExpense.mock.calls[0][1].periodId).toBe('new-period');
    });

    it('rejects with CONFLICT and writes nothing when the expense changed after it was read', async () => {
      const internals = service as unknown as { expenseRepository: { getExpenseState: ReturnType<typeof vi.fn> } };
      internals.expenseRepository.getExpenseState
        .mockResolvedValueOnce({ periodId: null, originalCurrency: null, updatedAt: new Date(1) })
        .mockResolvedValueOnce({ periodId: null, originalCurrency: null, updatedAt: new Date(2) });

      await expect(service.updateExpense('e-1', baseUpdate)).rejects.toMatchObject({
        extensions: { code: 'CONFLICT' },
      });
      expect(internals.expenseRepository.getExpenseState).toHaveBeenLastCalledWith('e-1', {
        transaction: mockTransaction,
        lock: true,
      });
      expect(mockUpdateExpense).not.toHaveBeenCalled();
      expect(mockTransaction.rollback).toHaveBeenCalled();
    });
  });
});

describe('input limits', () => {
  const validationOf = (argumentName: string) => ({
    extensions: { code: 'VALIDATION_ERROR', argumentName },
  });
  const longComment = 'a'.repeat(256);

  it('rejects a comment longer than 255 characters on create', async () => {
    await expect(
      service.createExpense({
        concept: 'Flights',
        total: 100,
        periodId: 'period-1',
        categoryId: 'cat-1',
        subCategoryId: 'sub-1',
        comments: longComment,
      })
    ).rejects.toMatchObject(validationOf('comment'));
  });

  it('rejects a comment longer than 255 characters on update', async () => {
    await expect(
      service.updateExpense('e-1', { comments: longComment })
    ).rejects.toMatchObject(validationOf('comment'));
  });

  it('rejects a fixed expense with a comment longer than 255 characters', async () => {
    await expect(
      service.createFixedExpenses({ ...baseFixedInput, comment: longComment })
    ).rejects.toMatchObject(validationOf('comment'));
  });

  it('rejects more than 60 repetitions', async () => {
    await expect(
      service.createFixedExpenses({ ...baseFixedInput, numberOfRepetitions: 61 })
    ).rejects.toMatchObject(validationOf('numberOfRepetitions'));
  });
});

describe('savings fund on update', () => {
  const current = {
    goalId: null,
    subCategoryId: 'savings-sub',
    savingsFundId: 'fund-1',
  };
  const savings = () =>
    (service as unknown as { savingsService: Record<string, ReturnType<typeof vi.fn>> }).savingsService;
  const plan = (expense: Partial<typeof current>, input: Record<string, unknown>) =>
    service['planSavingsFund']({ ...current, ...expense } as never, input);

  beforeEach(() => {
    Object.assign(savings(), {
      resolveExpenseFund: vi.fn().mockImplementation(({ savingsFundId }) => savingsFundId),
      isSavingsSubCategory: vi.fn().mockImplementation(async (id) => id === 'savings-sub'),
      getDefaultFund: vi.fn().mockResolvedValue({ id: 'default-fund' }),
    });
  });

  it('keeps the fund when nothing about the link changes', async () => {
    await expect(plan({}, {})).resolves.toEqual({});
    await expect(plan({}, { savingsFundId: 'fund-1' })).resolves.toEqual({});
    expect(savings().resolveExpenseFund).not.toHaveBeenCalled();
  });

  it('clears the fund when a goal is linked', async () => {
    await expect(plan({}, { goalId: 'goal-1' })).resolves.toEqual({ savingsFundId: null });
  });

  it('clears the fund when the expense leaves SAVINGS', async () => {
    await expect(plan({}, { subCategoryId: 'rent-sub' })).resolves.toEqual({ savingsFundId: null });
  });

  it('uses the default fund when an expense becomes SAVINGS', async () => {
    await expect(plan({ subCategoryId: 'rent-sub', savingsFundId: null }, { subCategoryId: 'savings-sub' })).resolves.toEqual(
      { savingsFundId: 'default-fund' }
    );
  });

  it('uses the default fund when the goal is unlinked', async () => {
    await expect(plan({ goalId: 'goal-1', savingsFundId: null }, { goalId: null })).resolves.toEqual({
      savingsFundId: 'default-fund',
    });
  });

  it('applies an explicit fund or null', async () => {
    await expect(plan({}, { savingsFundId: 'fund-2' })).resolves.toEqual({ savingsFundId: 'fund-2' });
    await expect(plan({}, { savingsFundId: null })).resolves.toEqual({ savingsFundId: null });
  });
});

describe('savings fund on a series', () => {
  it('rejects a template whose fund is archived', async () => {
    const assertAssignableFund = vi.fn().mockRejectedValue(new Error('The savings fund is archived'));
    Object.assign(service, { savingsService: { assertAssignableFund } });

    await expect(
      service.planSeries([{ savingsFundId: 'archived-fund' } as never], [new Date('2026-04-01T00:00:00Z')])
    ).rejects.toThrow('The savings fund is archived');
    expect(assertAssignableFund).toHaveBeenCalledWith('archived-fund', 'savingsFundId');
  });
});

describe('savings fund on create', () => {
  const input = {
    concept: 'Ahorro',
    total: 100,
    periodId: 'period-1',
    payBefore: new Date('2026-04-02T00:00:00Z'),
    categoryId: 'cat-1',
    subCategoryId: 'savings-sub',
  };
  let createExpense: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    createExpense = vi.fn().mockImplementation((write: object) => ({ id: crypto.randomUUID(), ...write, userId }));
    Object.assign(service, {
      expenseRepository: { createExpense },
      periodRepository: { getPeriodBy: vi.fn().mockResolvedValue(basePeriod), createPeriod: vi.fn() },
      incomeRepository: { getCurrencyByPeriod: vi.fn().mockResolvedValue(CurrencyCode.MXN) },
      goalService: { assertGoalLinkable: vi.fn().mockResolvedValue({ id: 'goal-1', kind: GoalKind.REIMBURSABLE }) },
      savingsService: {
        resolveExpenseFund: vi.fn().mockImplementation(async ({ goalId }) => (goalId == null ? 'fund-1' : null)),
        isSavingsSubCategory: vi.fn().mockResolvedValue(true),
        assertAssignableFund: vi.fn().mockImplementation(async (id: string) => ({ id })),
        assertOpenLedgers: vi.fn(),
        assertLedgerEdit: vi.fn(),
        restateExpenses: vi.fn(),
      },
    });
  });

  it('stores the resolved fund on a single expense', async () => {
    await service.createExpense(input);

    expect(createExpense.mock.calls[0][0]).toMatchObject({ savingsFundId: 'fund-1' });
  });

  it('stores the resolved fund on every occurrence of a series', async () => {
    await service.createFixedExpenses({ ...baseFixedInput, subCategoryId: 'savings-sub' });
    await service.createFixedExpenses({
      ...baseFixedInput,
      subCategoryId: 'savings-sub',
      total: 300,
      amountMode: SeriesAmountMode.TOTAL,
    });

    expect(createExpense.mock.calls.map(([write]) => write.savingsFundId)).toEqual(Array(6).fill('fund-1'));
  });

  it('stores the fund on the own share of a split and none on the goal share', async () => {
    await service.createSplitExpense(input, { goalId: 'goal-1', amount: 60 });

    expect(createExpense.mock.calls.map(([write]) => write.savingsFundId ?? null)).toEqual(['fund-1', null]);
  });

  it('moves new occurrences of an archived fund to the default fund', async () => {
    const openFundOrDefault = vi.fn().mockImplementation(async (id: string) =>
      id === 'archived-fund' ? 'default-fund' : id
    );
    Object.assign(service, { savingsService: { openFundOrDefault } });
    const planSeries = vi.spyOn(service, 'planSeries').mockResolvedValue([]);
    const dates = [new Date('2026-05-01T00:00:00Z'), new Date('2026-06-01T00:00:00Z')];

    await service.planSeriesExtension(
      [{ savingsFundId: 'archived-fund' }, { savingsFundId: null }] as never,
      dates
    );

    expect(planSeries).toHaveBeenCalledWith([{ savingsFundId: 'default-fund' }, { savingsFundId: null }], dates);
  });
});

describe('expense reads', () => {
  const expense = (id: string, total: number) => ({ id, total }) as ExpenseDTO;
  let reads: Pick<
    ExpenseRepository,
    'getAllExpenses' | 'getExpensesByPeriod' | 'getGroupedExpenses' | 'getExpensesByCategory' | 'getExpenseByPK'
  >;

  beforeEach(() => {
    reads = {
      getAllExpenses: vi.fn().mockResolvedValue([expense('e1', 10)]),
      getExpensesByPeriod: vi.fn().mockResolvedValue([expense('e1', 10.5), expense('e2', 20)]),
      getGroupedExpenses: vi.fn().mockResolvedValue([
        { date: '2026-04-01', expenses: [expense('e1', 10)], total: 10 },
        { date: '2026-04-02', expenses: [expense('e2', 5)], total: 5.25 },
      ]),
      getExpensesByCategory: vi.fn().mockResolvedValue([expense('e3', 7)]),
      getExpenseByPK: vi.fn().mockResolvedValue(expense('e4', 1)),
    };
    Object.assign(service, { expenseRepository: reads });
  });

  it('passes the query options through for all expenses', async () => {
    const options = { limit: 5 };

    await expect(service.getAllExpenses(options)).resolves.toEqual([expense('e1', 10)]);
    expect(reads.getAllExpenses).toHaveBeenCalledWith(options);
  });

  it('parses the date range and totals the expenses of a period', async () => {
    const result = await service.getExpensesByPeriod(
      undefined,
      '2026-04-01T00:00:00Z' as unknown as Date,
      '2026-04-14T00:00:00Z' as unknown as Date,
      ['sub-1']
    );

    expect(reads.getExpensesByPeriod).toHaveBeenCalledWith(
      undefined,
      new Date('2026-04-01T00:00:00Z'),
      new Date('2026-04-14T00:00:00Z'),
      ['sub-1']
    );
    expect(result.expensesTotal).toBe(30.5);
    expect(result.expenses.map((e) => e.id)).toEqual(['e1', 'e2']);
  });

  it('passes an open range when no dates are given', async () => {
    await service.getExpensesByPeriod('period-1');

    expect(reads.getExpensesByPeriod).toHaveBeenCalledWith('period-1', undefined, undefined, undefined);
  });

  it('totals the grouped expenses of a period', async () => {
    const result = await service.getExpensesGroupedExpenses(
      undefined,
      '2026-04-01T00:00:00Z' as unknown as Date,
      '2026-04-14T00:00:00Z' as unknown as Date
    );

    expect(reads.getGroupedExpenses).toHaveBeenCalledWith(
      undefined,
      new Date('2026-04-01T00:00:00Z'),
      new Date('2026-04-14T00:00:00Z')
    );
    expect(result.expensesTotal).toBe(15.25);
    expect(result.expenses).toHaveLength(2);
  });

  it('groups by period without dates', async () => {
    await service.getExpensesGroupedExpenses('period-1');

    expect(reads.getGroupedExpenses).toHaveBeenCalledWith('period-1', undefined, undefined);
  });

  it('filters expenses by category, sub categories and card', async () => {
    await expect(
      service.getExpensesByCategory(
        'period-1',
        '2026-04-01T00:00:00Z' as unknown as Date,
        '2026-04-14T00:00:00Z' as unknown as Date,
        ['sub-1'],
        'card-1'
      )
    ).resolves.toEqual([expense('e3', 7)]);
    expect(reads.getExpensesByCategory).toHaveBeenCalledWith(
      'period-1',
      new Date('2026-04-01T00:00:00Z'),
      new Date('2026-04-14T00:00:00Z'),
      ['sub-1'],
      'card-1'
    );

    await service.getExpensesByCategory('period-1');
    expect(reads.getExpensesByCategory).toHaveBeenLastCalledWith(
      'period-1',
      undefined,
      undefined,
      undefined,
      undefined
    );
  });

  it('returns an expense by id', async () => {
    await expect(service.getExpenseById('e4')).resolves.toEqual(expense('e4', 1));
    expect(reads.getExpenseByPK).toHaveBeenCalledWith('e4');
  });
});

describe('createExpense validation', () => {
  const input = {
    concept: 'Flights',
    total: 100,
    periodId: 'period-1',
    payBefore: new Date('2026-04-02T00:00:00Z'),
    categoryId: 'cat-1',
    subCategoryId: 'sub-1',
  };

  it('rejects a concept longer than 100 characters', async () => {
    await expect(service.createExpense({ ...input, concept: 'a'.repeat(101) })).rejects.toThrow(
      'Concept lenght must be lower than 100'
    );
    expect(mockSequelize.transaction).not.toHaveBeenCalled();
  });

  it('requires payBefore to convert a foreign amount', async () => {
    await expect(
      service.createExpense({
        ...input,
        payBefore: undefined,
        foreignAmount: { amount: 10, currency: CurrencyCode.MXN, fixedRate: false },
      })
    ).rejects.toMatchObject({ extensions: { code: 'VALIDATION_ERROR', argumentName: 'payBefore' } });
    expect(mockSequelize.transaction).not.toHaveBeenCalled();
  });
});

describe('book currency of a date', () => {
  it('falls back to the user default when the date has no period', async () => {
    const getPeriodBy = vi.fn().mockResolvedValue(null);
    const getCurrencyByPeriod = vi.fn();
    Object.assign(service, {
      periodRepository: { getPeriodBy },
      incomeRepository: { getCurrencyByPeriod },
    });
    const date = new Date('2026-05-04T00:00:00Z');

    await expect(service['currencyFor']({ date })).resolves.toBe(CurrencyCode.USD);
    expect(getPeriodBy).toHaveBeenCalledWith({ date });
    expect(getCurrencyByPeriod).not.toHaveBeenCalled();
  });

  it('uses the user default when neither a period nor a date is known', async () => {
    const getPeriodBy = vi.fn();
    Object.assign(service, { periodRepository: { getPeriodBy } });

    await expect(service['currencyFor']({})).resolves.toBe(CurrencyCode.USD);
    expect(getPeriodBy).not.toHaveBeenCalled();
  });
});

describe('updateExpense planning', () => {
  const current = {
    id: 'e-1',
    total: 100,
    payBefore: new Date('2026-04-02T00:00:00Z'),
    goalRole: null,
    subCategoryId: 'sub-1',
    currency: CurrencyCode.USD,
    originalCurrency: null,
    periodId: 'period-1',
  };
  const changes = (input: Partial<ExpenseInput & { payBefore: Date }>) =>
    service['changesLedgerAmount'](current as never, input);

  it('throws when the expense does not exist', async () => {
    Object.assign(service, { expenseRepository: { getExpenseState: vi.fn().mockResolvedValue(null) } });

    await expect(service.planUpdate('missing', { concept: 'Rent' })).rejects.toThrow(
      'Expense id not found'
    );
  });

  it('treats a change of role, sub category or currency as a ledger change', () => {
    expect(changes({ total: 100 })).toBe(false);
    expect(changes({ goalRole: GoalRole.SPENDING })).toBe(true);
    expect(changes({ subCategoryId: 'sub-2' })).toBe(true);
    expect(changes({ currency: CurrencyCode.MXN })).toBe(true);
    expect(changes({ goalRole: null, subCategoryId: 'sub-1', currency: CurrencyCode.USD })).toBe(false);
  });

  it('writes no foreign columns when a domestic expense is sent an explicit null', async () => {
    await expect(
      service['planForeignUpdate'](current as never, current.payBefore, 100, null)
    ).resolves.toEqual({ patch: {}, keepStoredTotal: false });
  });
});

describe('deleteExpense', () => {
  const current = { id: 'e-1', total: 100 };
  let getExpenseState: ReturnType<typeof vi.fn>;
  let deleteExpense: ReturnType<typeof vi.fn>;
  const restateExpenses = () =>
    (service as unknown as { savingsService: { restateExpenses: ReturnType<typeof vi.fn> } })
      .savingsService.restateExpenses;

  beforeEach(() => {
    getExpenseState = vi.fn().mockResolvedValue(current);
    deleteExpense = vi.fn().mockResolvedValue(true);
    Object.assign(service, {
      expenseRepository: { getExpenseState, deleteExpense },
      bankTransactions: { ignoreLiveLinks: vi.fn().mockResolvedValue(0) },
    });
  });

  it('locks, deletes and restates the savings of the expense in one transaction', async () => {
    await expect(service.deleteExpense('e-1')).resolves.toBe(true);

    expect(getExpenseState).toHaveBeenCalledWith('e-1', { transaction: mockTransaction, lock: true });
    expect(deleteExpense).toHaveBeenCalledWith('e-1', { transaction: mockTransaction });
    expect(restateExpenses()).toHaveBeenCalledWith([current], mockTransaction);
    expect(mockTransaction.commit).toHaveBeenCalledTimes(1);
  });

  it('restates nothing when the expense was already gone', async () => {
    getExpenseState.mockResolvedValue(null);

    await service.deleteExpense('e-1');

    expect(restateExpenses()).toHaveBeenCalledWith([], mockTransaction);
  });

  it('rolls back and rethrows when the delete fails', async () => {
    deleteExpense.mockRejectedValue(new Error('Expense not found'));

    await expect(service.deleteExpense('e-1')).rejects.toThrow('Expense not found');

    expect(mockTransaction.rollback).toHaveBeenCalledTimes(1);
    expect(mockTransaction.commit).not.toHaveBeenCalled();
    expect(restateExpenses()).not.toHaveBeenCalled();
  });
});

describe('card ownership', () => {
  const current = { id: 'e-1', cardId: 'card-own' };

  beforeEach(() => {
    Object.assign(service, {
      cardRepository: { ownsCard: vi.fn().mockResolvedValue(false) },
      expenseRepository: { getExpenseState: vi.fn().mockResolvedValue(current) },
    });
  });

  const notFound = {
    extensions: { code: 'VALIDATION_ERROR', argumentName: 'cardId' },
  };

  it('rejects a new expense on a card of another user', async () => {
    await expect(
      service.createExpense({ ...baseFixedInput, cardId: 'card-other', periodId: 'period-1' })
    ).rejects.toMatchObject(notFound);
  });

  it('rejects a new series on a card of another user', async () => {
    await expect(
      service.createFixedExpenses({ ...baseFixedInput, cardId: 'card-other' })
    ).rejects.toMatchObject(notFound);
  });

  it('rejects moving an expense to a card of another user', async () => {
    await expect(
      service.planUpdate('e-1', { cardId: 'card-other' })
    ).rejects.toMatchObject(notFound);
  });
});
