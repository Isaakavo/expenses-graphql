import { describe, it, expect } from 'vitest';
import { PeriodType } from '../../../src/dto/period-dto.js';

describe('PeriodType', () => {
  it('uses the stored period type names as values', () => {
    expect(Object.values(PeriodType)).toEqual(['WEEKLY', 'MONTHLY', 'FORTNIGHTLY']);
  });
});
