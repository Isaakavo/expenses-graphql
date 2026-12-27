import { GraphQLError } from 'graphql';
import { CategorySettings } from '../../../../src/models/category-settings.js';
import { CategorySettingsService } from '../../../../src/service/category-setting-service.js';
import { CategoryAllocationService } from '../../../../src/service/category-allocation-service.js';
import { logger } from '../../../../src/logger.js';
import { execute, sequelizeClient, userId } from '../graphql-test-server.js';
import { categoryDto, incomeDto } from '../fixtures.js';

vi.mock('../../../../src/service/category-setting-service.js');
vi.mock('../../../../src/service/category-allocation-service.js');
vi.mock('../../../../src/logger.js', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));

const percentageError = () =>
  new GraphQLError('Total percentage exceeds 100%', {
    extensions: { code: 'VALIDATION_ERROR', argumentName: 'percentage' },
  });

beforeEach(() => {
  vi.clearAllMocks();
});

describe('createCategorySetting mutation', () => {
  const CREATE_MUTATION =
    'mutation Create($input: CreateCategorySettingInput!) { createCategorySetting(input: $input) { id message } }';

  it('maps allocationPercentage to percentage and returns the new id', async () => {
    vi.mocked(CategorySettingsService.prototype.createCategorySetting).mockResolvedValue(
      CategorySettings.build({ id: 'set-1', userId, categoryId: 'cat-1', percentage: 0.3 })
    );

    const result = await execute(CREATE_MUTATION, { input: { categoryId: 'cat-1', allocationPercentage: 0.3 } });

    expect(CategorySettingsService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(CategorySettingsService.prototype.createCategorySetting).toHaveBeenCalledWith({
      categoryId: 'cat-1',
      percentage: 0.3,
    });
    expect(result.data).toEqual({
      createCategorySetting: { id: 'set-1', message: 'Category setting created successfully' },
    });
  });

  it('logs and rethrows the validation error', async () => {
    vi.mocked(CategorySettingsService.prototype.createCategorySetting).mockRejectedValue(percentageError());

    const result = await execute(CREATE_MUTATION, { input: { categoryId: 'cat-1', allocationPercentage: 0.9 } });

    expect(result.errors?.[0].extensions).toMatchObject({ code: 'VALIDATION_ERROR', argumentName: 'percentage' });
    expect(logger.error).toHaveBeenCalledWith('Total percentage exceeds 100%');
  });
});

describe('updateCategorySetting mutation', () => {
  const UPDATE_MUTATION =
    'mutation Update($input: UpdateCategorySettingInput!) { updateCategorySetting(input: $input) { percentageTotal settings { id name percentage } } }';

  it('returns the updated setting as percentages', async () => {
    vi.mocked(CategorySettingsService.prototype.updateCategorySetting).mockResolvedValue({
      id: 'set-1',
      userId,
      category: categoryDto,
      categoryId: 'cat-1',
      percentage: 0.25,
    });

    const result = await execute(UPDATE_MUTATION, { input: { id: 'set-1', percentage: 0.25 } });

    expect(CategorySettingsService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(CategorySettingsService.prototype.updateCategorySetting).toHaveBeenCalledWith({ id: 'set-1', percentage: 0.25 });
    expect(result.data).toEqual({
      updateCategorySetting: { percentageTotal: 25, settings: [{ id: 'set-1', name: 'Food', percentage: 25 }] },
    });
  });

  it('logs and rethrows the validation error', async () => {
    vi.mocked(CategorySettingsService.prototype.updateCategorySetting).mockRejectedValue(percentageError());

    const result = await execute(UPDATE_MUTATION, { input: { id: 'set-1', percentage: 2 } });

    expect(result.errors?.[0].extensions).toMatchObject({ code: 'VALIDATION_ERROR', argumentName: 'percentage' });
    expect(logger.error).toHaveBeenCalledWith('Total percentage exceeds 100%');
  });
});

describe('deleteCategorySetting mutation', () => {
  it('returns the service result', async () => {
    vi.mocked(CategorySettingsService.prototype.deleteCategorySetting).mockResolvedValue({
      id: 'set-1',
      message: 'Setting deleted',
    });

    const result = await execute(
      'mutation Delete($categoryId: ID!) { deleteCategorySetting(categoryId: $categoryId) { id message } }',
      { categoryId: 'set-1' }
    );

    expect(CategorySettingsService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(CategorySettingsService.prototype.deleteCategorySetting).toHaveBeenCalledWith('set-1');
    expect(result.data).toEqual({ deleteCategorySetting: { id: 'set-1', message: 'Setting deleted' } });
  });
});

describe('updateCategoryAllocation mutation', () => {
  const UPDATE_MUTATION =
    'mutation Update($input: UpdateCategoryAllocationInput) { updateCategoryAllocation(input: $input) { id message } }';

  it('updates the allocation of the income and returns its id', async () => {
    vi.mocked(CategoryAllocationService.prototype.updateCategoryAllocation).mockResolvedValue({
      id: 'alloc-1',
      percentage: 0.4,
      amountAllocated: 8000,
      category: categoryDto,
      income: incomeDto(),
    });

    const result = await execute(UPDATE_MUTATION, { input: { id: 'alloc-1', incomeId: 'income-1', percentage: 0.4 } });

    expect(CategoryAllocationService).toHaveBeenCalledWith(userId, sequelizeClient);
    expect(CategoryAllocationService.prototype.updateCategoryAllocation).toHaveBeenCalledWith('income-1', 'alloc-1', 0.4);
    expect(result.data).toEqual({ updateCategoryAllocation: { id: 'alloc-1', message: '' } });
  });

  it('logs and rethrows service errors', async () => {
    vi.mocked(CategoryAllocationService.prototype.updateCategoryAllocation).mockRejectedValue(new Error('Income not found'));

    const result = await execute(UPDATE_MUTATION, { input: { id: 'alloc-1', incomeId: 'missing', percentage: 0.4 } });

    expect(result.errors?.[0]).toMatchObject({ message: 'Income not found', path: ['updateCategoryAllocation'] });
    expect(logger.error).toHaveBeenCalledWith('Income not found');
    expect(logger.error).toHaveBeenCalledWith('[updateCategoryAllocation] Income not found', expect.anything());
  });
});
