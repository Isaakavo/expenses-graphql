import { Category } from '../../../src/models/category.js';
import { SubCategory } from '../../../src/models/sub-category.js';
import { CategoryRepository } from '../../../src/repository/category-repository.js';
import { useSqliteModels } from './sqlite-test-db.js';

const userA = '11111111-1111-4111-8111-111111111111';
const userB = '22222222-2222-4222-8222-222222222222';

describe('CategoryRepository.getCategoryList', () => {
  const db = useSqliteModels();

  it('returns the shared categories and those of the user, with their sub categories', async () => {
    const shared = await Category.create({ userId: null, name: 'Food' });
    const own = await Category.create({ userId: userA, name: 'Pets' });
    await Category.create({ userId: userB, name: 'Hidden' });
    await SubCategory.create({ userId: null, categoryId: shared.id, name: 'Groceries' });

    const categories = await new CategoryRepository(userA, db()).getCategoryList();

    expect(categories.map((category) => category.name).sort()).toEqual(['Food', 'Pets']);
    const food = categories.find((category) => category.id === shared.id);
    const pets = categories.find((category) => category.id === own.id);
    expect(food.get('subCategory')).toEqual([
      expect.objectContaining({ name: 'Groceries', categoryId: shared.id }),
    ]);
    expect(pets.get('subCategory')).toEqual([]);
  });
});
