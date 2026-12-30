import { describe, it, expect, vi, afterEach } from 'vitest';
import { Sequelize } from 'sequelize';
import { CategoryRepository } from '../../../src/repository/category-repository.js';
import { CategoryService } from '../../../src/service/category-service.js';
import { ExpenseRepository } from '../../../src/repository/expense-repository.js';
import { ExpenseDTO } from '../../../src/dto/index.js';

type CategoryList = Awaited<ReturnType<CategoryRepository['getCategoryList']>>;

describe('CategoryService', () => {
  it('returns the category list of the repository for the user', async () => {
    const categories = [{ id: 'cat-1', name: 'Food' }] as unknown as CategoryList;
    const spy = vi
      .spyOn(CategoryRepository.prototype, 'getCategoryList')
      .mockResolvedValue(categories);
    const service = new CategoryService(
      'test-user',
      new Sequelize('sqlite::memory:', { logging: false })
    );

    await expect(service.getCategoryList()).resolves.toBe(categories);
    expect(spy).toHaveBeenCalledTimes(1);
    expect(spy.mock.contexts[0]).toMatchObject({ userId: 'test-user' });
    spy.mockRestore();
  });
});

describe('CategoryService.getCategorySuggestion', () => {
  const service = () => new CategoryService('test-user', new Sequelize('sqlite::memory:', { logging: false }));
  const subCategory = { id: 'sub-1', userId: null, categoryId: 'cat-1', name: 'RIDES', createdAt: null, updatedAt: null };
  const category = { id: 'cat-1', userId: null, name: 'TRANSPORTATION', subCategories: [subCategory], createdAt: null, updatedAt: null };

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('suggests the category and subcategory of the latest expense with the concept', async () => {
    const spy = vi
      .spyOn(ExpenseRepository.prototype, 'getLatestExpenseWithConcept')
      .mockResolvedValue({ category } as ExpenseDTO);

    await expect(service().getCategorySuggestion('Uber')).resolves.toEqual({ category, subCategory });
    expect(spy).toHaveBeenCalledWith('Uber');
  });

  it('suggests nothing when no expense has the concept', async () => {
    vi.spyOn(ExpenseRepository.prototype, 'getLatestExpenseWithConcept').mockResolvedValue(null);

    await expect(service().getCategorySuggestion('Uber')).resolves.toBeNull();
  });
});
