import { describe, it, expect } from 'vitest';
import { GraphQLError, Kind } from 'graphql';
import { Date as DateScalar } from '../../../src/scalars/date.js';
import resolvers from '../../../src/resolvers/index.js';
import { execute } from '../resolvers/graphql-test-server.js';

describe('Date scalar', () => {
  it('parses an ISO date time sent as a variable', () => {
    expect(DateScalar.parseValue('2026-04-05T10:00:00Z')).toEqual(
      new Date('2026-04-05T10:00:00Z')
    );
  });

  it('parses a date without time as midnight UTC', () => {
    expect(DateScalar.parseValue('2026-04-05')).toEqual(new Date('2026-04-05T00:00:00Z'));
  });

  it('rejects a value that is not a string', () => {
    expect(() => DateScalar.parseValue(20260405)).toThrow(GraphQLError);
  });

  it('rejects a string that is not a date', () => {
    expect(() => DateScalar.parseValue('2026-02-30')).toThrow('not a valid ISO 8601 date');
    expect(() => DateScalar.parseValue('08/03/2026')).toThrow('not a valid ISO 8601 date');
  });

  it('serializes a date as an ISO string', () => {
    expect(DateScalar.serialize(new Date('2026-04-05T10:00:00Z'))).toBe(
      '2026-04-05T10:00:00.000Z'
    );
  });

  it('serializes a string unchanged', () => {
    expect(DateScalar.serialize('2026-04-05')).toBe('2026-04-05');
  });

  it('parses a string literal', () => {
    expect(
      DateScalar.parseLiteral({ kind: Kind.STRING, value: '2026-04-05T10:00:00Z' })
    ).toEqual(new Date('2026-04-05T10:00:00Z'));
  });

  it('rejects a literal that is not a string', () => {
    expect(() => DateScalar.parseLiteral({ kind: Kind.INT, value: '20260405' })).toThrow(
      GraphQLError
    );
  });

  it('is registered in the resolver map', () => {
    expect(resolvers.Date).toBe(DateScalar);
  });

  it('answers an invalid date variable with BAD_USER_INPUT before any resolver runs', async () => {
    const result = await execute(
      'query Rates($startDate: Date!, $endDate: Date!) { exchangeRates(base: USD, quote: MXN, startDate: $startDate, endDate: $endDate) { rate } }',
      { startDate: 'yesterday', endDate: '2026-03-03' }
    );

    expect(result.errors?.[0].extensions?.code).toBe('BAD_USER_INPUT');
  });
});
