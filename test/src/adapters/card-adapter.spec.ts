import { adaptCardDTO } from '../../../src/adapters/card-adapter.js';
import { cardDto } from './adapter-fixtures.js';

describe('adaptCardDTO', () => {
  it('keeps only the card fields', () => {
    const row = { ...cardDto(), createdAt: new Date() };

    expect(adaptCardDTO(row)).toEqual(cardDto());
  });

  it('defaults a missing currency to null', () => {
    expect(adaptCardDTO({ ...cardDto(), currency: undefined }).currency).toBeNull();
  });
});
