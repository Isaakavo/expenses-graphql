import { readLastErrors, writeLastErrors } from '../../../src/utils/bank-last-errors.js';

describe('bank last errors', () => {
  it('stores a list and reads it back', () => {
    expect(writeLastErrors([])).toBeNull();
    expect(readLastErrors(null)).toEqual([]);
    expect(readLastErrors('')).toEqual([]);
    expect(readLastErrors(writeLastErrors(['bank down']))).toEqual(['bank down']);
  });

  it('keeps a plain stored message', () => {
    expect(readLastErrors('bank down')).toEqual(['bank down']);
    expect(readLastErrors('{"msg":"bank down"}')).toEqual(['{"msg":"bank down"}']);
    expect(readLastErrors('[1]')).toEqual(['[1]']);
  });
});
