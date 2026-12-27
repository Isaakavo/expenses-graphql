import { describe, it, expect, vi } from 'vitest';
import { Sequelize } from 'sequelize';
import { CategoryRepository } from '../../../src/repository/category-repository.js';
import { CategoryService } from '../../../src/service/category-service.js';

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
