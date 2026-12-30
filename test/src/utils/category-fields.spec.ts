import { categoryFields } from '../../../src/utils/category-fields.js';

describe('categoryFields', () => {
  it('marks a row with a key as a system category', () => {
    expect(categoryFields({ id: 'cat-1', userId: null, name: 'SAVINGS', key: 'SAVINGS', icon: 'savings' })).toEqual({
      id: 'cat-1',
      userId: null,
      name: 'SAVINGS',
      key: 'SAVINGS',
      icon: 'savings',
      isSystem: true,
    });
  });

  it('marks a row without a key as the user\'s own and fills the missing fields with null', () => {
    expect(categoryFields({ id: 'cat-2', name: 'Pádel' })).toEqual({
      id: 'cat-2',
      userId: null,
      name: 'Pádel',
      key: null,
      icon: null,
      isSystem: false,
    });
  });
});
