import { Category } from '../../../../src/models/index.js';
import { SubCategory } from '../../../../src/models/sub-category.js';
import { CategoryService } from '../../../../src/service/category-service.js';
import { CategorySettingsService } from '../../../../src/service/category-setting-service.js';
import { CategoryAllocationService } from '../../../../src/service/category-allocation-service.js';
import { execute, sequelizeClient, userId } from '../graphql-test-server.js';
import { categoryDto, expenseDto, incomeDto } from '../fixtures.js';

vi.mock('../../../../src/service/category-service.js');
vi.mock('../../../../src/service/category-setting-service.js');
vi.mock('../../../../src/service/category-allocation-service.js');
vi.mock('../../../../src/logger.js', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));

beforeEach(() => {
  vi.clearAllMocks();
});

describe('categoryList query', () => {
  it('returns the global and user categories with their subcategories', async () => {
    const timestamp = new Date('2026-03-01T00:00:00Z');
    vi.mocked(CategoryService.prototype.getCategoryList).mockResolvedValue([
      Category.build(
        {
          id: 'cat-1',
          userId: null,
          name: 'Food',
          key: 'FOOD',
          icon: 'restaurant',
          createdAt: timestamp,
          updatedAt: timestamp,
          subCategory: [{ id: 'sub-1', userId: null, categoryId: 'cat-1', name: 'Groceries', key: 'GROCERIES', createdAt: timestamp, updatedAt: timestamp }],
        },
        { include: [{ model: SubCategory, as: 'subCategory' }] }
      ),
      Category.build({ id: 'cat-2', userId, name: 'Custom', createdAt: timestamp, updatedAt: timestamp }),
    ]);

    const result = await execute(
      '{ categoryList { id userId name key icon isSystem subCategory { id userId name key isSystem } } }'
    );

    expect(CategoryService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(result.data).toEqual({
      categoryList: [
        {
          id: 'cat-1',
          userId: null,
          name: 'Food',
          key: 'FOOD',
          icon: 'restaurant',
          isSystem: true,
          subCategory: [{ id: 'sub-1', userId: null, name: 'Groceries', key: 'GROCERIES', isSystem: true }],
        },
        { id: 'cat-2', userId, name: 'Custom', key: null, icon: null, isSystem: false, subCategory: null },
      ],
    });
  });
});

describe('categorySuggestion query', () => {
  const query = 'query Suggestion($concept: String!) { categorySuggestion(concept: $concept) { category { id name } subCategory { id name } } }';

  it('returns the suggested category and subcategory for the concept', async () => {
    vi.mocked(CategoryService.prototype.getCategorySuggestion).mockResolvedValue({
      category: { ...categoryDto, id: 'cat-1', name: 'TRANSPORTATION' },
      subCategory: { id: 'sub-1', userId: null, categoryId: 'cat-1', name: 'RIDES', key: 'RIDES', icon: null, createdAt: null, updatedAt: null },
    });

    const result = await execute(query, { concept: 'Uber' });

    expect(CategoryService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(CategoryService.prototype.getCategorySuggestion).toHaveBeenCalledWith('Uber');
    expect(result.data).toEqual({
      categorySuggestion: { category: { id: 'cat-1', name: 'TRANSPORTATION' }, subCategory: { id: 'sub-1', name: 'RIDES' } },
    });
  });

  it('returns null when there is nothing to suggest', async () => {
    vi.mocked(CategoryService.prototype.getCategorySuggestion).mockResolvedValue(null);

    const result = await execute(query, { concept: 'Nuevo' });

    expect(result.data).toEqual({ categorySuggestion: null });
  });
});

describe('categorySettings query', () => {
  it('returns the settings as percentages with their total', async () => {
    vi.mocked(CategorySettingsService.prototype.getCategorySettings).mockResolvedValue([
      { id: 'set-1', userId, category: categoryDto, categoryId: 'cat-1', percentage: 0.3 },
      { id: 'set-2', userId, category: { ...categoryDto, name: 'Bills' }, categoryId: 'cat-2', percentage: 0.5 },
    ]);

    const result = await execute('{ categorySettings { percentageTotal settings { id userId name percentage } } }');

    expect(CategorySettingsService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(result.data).toEqual({
      categorySettings: {
        percentageTotal: 80,
        settings: [
          { id: 'set-1', userId, name: 'Food', percentage: 30 },
          { id: 'set-2', userId, name: 'Bills', percentage: 50 },
        ],
      },
    });
  });
});

describe('categoryAllocation query', () => {
  it('formats the allocation sums, the first income and the period expenses', async () => {
    vi.mocked(CategoryAllocationService.prototype.getCategoryAllocation).mockResolvedValue({
      categorySum: [
        {
          id: 'alloc-1',
          category: {
            id: 'cat-1', categoryId: 'cat-1', userId: null, name: 'Food', key: 'FOOD', icon: null, isSystem: true, percentage: 30,
          },
          allocated: 6000,
          sum: 1234.5,
          remaining: 4765.5,
        },
      ],
      income: [incomeDto(), incomeDto({ id: 'income-2' })],
      expenses: [expenseDto()],
    });

    const result = await execute(
      `query Allocation($input: CategoryAllocationInput!) {
        categoryAllocation(input: $input) {
          categorySum { id category { id name percentage } allocated remaining sum }
          income { id total }
          expenses { id total }
        }
      }`,
      { input: { periodId: 'period-1', incomeId: 'income-1' } }
    );

    expect(CategoryAllocationService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(CategoryAllocationService.prototype.getCategoryAllocation).toHaveBeenCalledWith('period-1', 'income-1');
    expect(result.data).toEqual({
      categoryAllocation: {
        categorySum: [
          {
            id: 'alloc-1',
            category: { id: 'cat-1', name: 'Food', percentage: 30 },
            allocated: '$6,000.00',
            remaining: '$4,765.50',
            sum: '$1,234.50',
          },
        ],
        income: { id: 'income-1', total: '$20,000.00' },
        expenses: [{ id: 'exp-1', total: '$1,234.50' }],
      },
    });
  });
});
