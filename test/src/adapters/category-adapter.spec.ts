import {
  adaptCategoryDTO,
  adaptCategorySettingDTO,
  adaptCategorySettings,
  adaptSubCategoryDTO,
  categoryAdapter,
} from '../../../src/adapters/category-adapter.js';
import { Category } from '../../../src/generated/graphql.js';
import { categoryDto, createdAt, subCategoryDto, updatedAt } from './adapter-fixtures.js';

const subCategoryRow = { ...subCategoryDto(), extra: 'ignored' };
const categoryRow = {
  id: 'cat-1',
  userId: 'user-1',
  name: 'Food',
  createdAt,
  updatedAt,
  subCategories: [subCategoryRow],
};

describe('categoryAdapter', () => {
  it('maps a lower-case category name to the enum', () => {
    expect(categoryAdapter('food' as Category)).toBe(Category.FOOD);
  });
});

describe('adaptSubCategoryDTO', () => {
  it('keeps only the sub category fields', () => {
    expect(adaptSubCategoryDTO(subCategoryRow)).toEqual(subCategoryDto());
  });
});

describe('adaptCategoryDTO', () => {
  it('maps every sub category of the row', () => {
    expect(adaptCategoryDTO(categoryRow)).toEqual(categoryDto());
  });

  it('uses only the given sub category when there is one', () => {
    const fuel = subCategoryDto({ id: 'sub-2', name: 'Fuel' });

    expect(adaptCategoryDTO(categoryRow, fuel).subCategories).toEqual([fuel]);
  });

  it('leaves subCategories undefined when the row has none', () => {
    const { subCategories, ...withoutSubCategories } = categoryRow;

    expect(subCategories).toHaveLength(1);
    expect(adaptCategoryDTO(withoutSubCategories).subCategories).toBeUndefined();
  });
});

describe('adaptCategorySettingDTO', () => {
  it('maps a setting row with its category', () => {
    expect(
      adaptCategorySettingDTO({
        id: 'setting-1',
        userId: 'user-1',
        categoryId: 'cat-1',
        percentage: 0.25,
        category: categoryRow,
      })
    ).toEqual({
      id: 'setting-1',
      userId: 'user-1',
      categoryId: 'cat-1',
      percentage: 0.25,
      category: categoryDto(),
    });
  });
});

describe('adaptCategorySettings', () => {
  const setting = (id: string, percentage: number) => ({
    id,
    userId: 'user-1',
    categoryId: `cat-${id}`,
    percentage,
    category: categoryDto({ name: `Category ${id}` }),
  });

  it('returns percentages times 100 and drops float noise from the total', () => {
    expect(adaptCategorySettings([setting('1', 0.1), setting('2', 0.2)])).toEqual({
      percentageTotal: 30,
      settings: [
        {
          id: '1',
          userId: 'user-1',
          name: 'Category 1',
          categoryId: 'cat-1',
          percentage: 10,
          key: null,
          icon: null,
          isSystem: false,
        },
        {
          id: '2',
          userId: 'user-1',
          name: 'Category 2',
          categoryId: 'cat-2',
          percentage: 20,
          key: null,
          icon: null,
          isSystem: false,
        },
      ],
    });
  });

  it('keeps a fractional total and sums string percentages', () => {
    const fractional = { ...setting('1', 0), percentage: '0.125' as unknown as number };

    expect(adaptCategorySettings([fractional]).percentageTotal).toBe(12.5);
  });

  it('returns a zero total for no settings', () => {
    expect(adaptCategorySettings([])).toEqual({ percentageTotal: 0, settings: [] });
  });
});
