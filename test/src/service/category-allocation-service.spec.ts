import { describe, it, expect, beforeEach, vi } from 'vitest';
import { Sequelize } from 'sequelize';
import { CategoryDTO, ExpenseDTO, IncomeDTO, IncomeWithCategoryAllocationDTO } from '../../../src/dto/index.js';
import { CurrencyCode } from '../../../src/generated/graphql.js';
import { CategoryAllocationRepository } from '../../../src/repository/category-allocation-repository.js';
import { ExpenseRepository } from '../../../src/repository/expense-repository.js';
import { IncomeRepository } from '../../../src/repository/income-repository.js';
import { CategoryAllocationService } from '../../../src/service/category-allocation-service.js';

type CategoryAllocationRow = Awaited<
  ReturnType<CategoryAllocationRepository['getCategoryAllocationByPk']>
>;

const userId = 'test-user';
let service: CategoryAllocationService;
let expenseRepository: Pick<ExpenseRepository, 'getExpensesSumByCategory' | 'getExpensesByPeriod'>;
let incomeRepository: Pick<IncomeRepository, 'getIncomeSumCategoryById' | 'getIncomeByPK'>;
let categoryAllocationRepository: Pick<
  CategoryAllocationRepository,
  'getCategoryAllocationByPk' | 'updateCategoryAllocation'
>;

const income: IncomeDTO = {
  id: 'income-1',
  userId,
  total: 10000,
  currency: CurrencyCode.MXN,
  paymentDate: new Date('2026-04-03T00:00:00Z'),
  comment: 'Salary',
  period: null,
  createdAt: new Date('2026-04-03T00:00:00Z'),
  updatedAt: new Date('2026-04-03T00:00:00Z'),
};

const category = (id: string, name: string): CategoryDTO => ({
  id,
  userId: null,
  name,
  key: name,
  icon: null,
  subCategories: undefined,
  createdAt: undefined,
  updatedAt: undefined,
});

const allocation = (
  id: string,
  categoryId: string,
  percentage: number,
  amountAllocated: number
): IncomeWithCategoryAllocationDTO => ({
  id,
  percentage,
  amountAllocated,
  category: category(categoryId, `Category ${categoryId}`),
  income,
});

beforeEach(() => {
  expenseRepository = {
    getExpensesSumByCategory: vi.fn(),
    getExpensesByPeriod: vi.fn(),
  };
  incomeRepository = {
    getIncomeSumCategoryById: vi.fn(),
    getIncomeByPK: vi.fn(),
  };
  categoryAllocationRepository = {
    getCategoryAllocationByPk: vi.fn(),
    updateCategoryAllocation: vi.fn(),
  };
  service = new CategoryAllocationService(
    userId,
    new Sequelize('sqlite::memory:', { logging: false })
  );
  Object.assign(service, { expenseRepository, incomeRepository, categoryAllocationRepository });
});

describe('CategoryAllocationService', () => {
  it('returns an allocation by primary key', async () => {
    const row = { id: 'alloc-1' } as CategoryAllocationRow;
    vi.mocked(categoryAllocationRepository.getCategoryAllocationByPk).mockResolvedValue(row);

    await expect(service.getCategoryAllocationByPk('alloc-1')).resolves.toBe(row);
    expect(categoryAllocationRepository.getCategoryAllocationByPk).toHaveBeenCalledWith('alloc-1');
  });

  it('compares what each category was allocated with what the period spent', async () => {
    const expenses = [{ id: 'e1' } as ExpenseDTO];
    vi.mocked(incomeRepository.getIncomeSumCategoryById).mockResolvedValue([
      allocation('alloc-1', 'food', 0.3, 3000),
      allocation('alloc-2', 'fun', 0.1, 1000),
    ]);
    vi.mocked(expenseRepository.getExpensesSumByCategory).mockResolvedValue([
      { totalSpent: 1200, category: { id: 'food', name: 'Category food' } },
    ]);
    vi.mocked(expenseRepository.getExpensesByPeriod).mockResolvedValue(expenses);

    const result = await service.getCategoryAllocation('period-1', 'income-1');

    expect(incomeRepository.getIncomeSumCategoryById).toHaveBeenCalledWith('income-1');
    expect(expenseRepository.getExpensesSumByCategory).toHaveBeenCalledWith('period-1');
    expect(expenseRepository.getExpensesByPeriod).toHaveBeenCalledWith('period-1');
    expect(result.categorySum).toEqual([
      {
        id: 'alloc-1',
        category: {
          id: 'food', categoryId: 'food', userId: null, name: 'Category food', key: 'Category food', icon: null, isSystem: true, percentage: 30,
        },
        allocated: 3000,
        sum: 1200,
        remaining: 1800,
      },
      {
        id: 'alloc-2',
        category: {
          id: 'fun', categoryId: 'fun', userId: null, name: 'Category fun', key: 'Category fun', icon: null, isSystem: true, percentage: 10,
        },
        allocated: 1000,
        sum: 0,
        remaining: 1000,
      },
    ]);
    expect(result.income).toEqual([
      expect.objectContaining({ id: 'income-1', total: 10000 }),
      expect.objectContaining({ id: 'income-1', total: 10000 }),
    ]);
    expect(result.expenses).toBe(expenses);
  });

  it('recomputes the allocated amount from the income total when the percentage changes', async () => {
    vi.mocked(incomeRepository.getIncomeByPK).mockResolvedValue(income);
    vi.mocked(categoryAllocationRepository.updateCategoryAllocation).mockResolvedValue(
      allocation('alloc-1', 'food', 0.25, 2500) as unknown as CategoryAllocationRow
    );

    const result = await service.updateCategoryAllocation('income-1', 'alloc-1', 0.25);

    expect(incomeRepository.getIncomeByPK).toHaveBeenCalledWith('income-1');
    expect(categoryAllocationRepository.updateCategoryAllocation).toHaveBeenCalledWith(
      'alloc-1',
      0.25,
      2500
    );
    expect(result).toMatchObject({
      id: 'alloc-1',
      percentage: 0.25,
      amountAllocated: 2500,
      category: { id: 'food', name: 'Category food' },
      income: { id: 'income-1', total: 10000 },
    });
  });
});
