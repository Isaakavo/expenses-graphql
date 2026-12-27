import { toCamelCaseDeep } from '../../../src/utils/case-converter.js';

describe('toCamelCaseDeep', () => {
  it('camel-cases the keys of nested objects and arrays and keeps the values', () => {
    const createdAt = new Date('2026-01-01T00:00:00.000Z');

    expect(
      toCamelCaseDeep({
        user_id: 'user-1',
        created_at: createdAt,
        expenses: [{ goal_role: null, pay_before: '2026-01-02' }],
        extra_info: { card_id: 3 },
      })
    ).toEqual({
      userId: 'user-1',
      createdAt,
      expenses: [{ goalRole: null, payBefore: '2026-01-02' }],
      extraInfo: { cardId: 3 },
    });
  });

  it('returns a Date as the same instance', () => {
    const date = new Date();

    expect(toCamelCaseDeep(date)).toBe(date);
  });

  it.each([null, undefined, 'total_amount', 12])('returns the primitive %s unchanged', (value) => {
    expect(toCamelCaseDeep(value)).toBe(value);
  });
});
