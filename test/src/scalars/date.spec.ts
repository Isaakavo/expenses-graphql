import { describe, it, expect } from 'vitest';
import { Kind } from 'graphql';
import { Date as DateScalar } from '../../../src/scalars/date.js';

describe('Date scalar', () => {
  it('parses an ISO string sent as a variable', () => {
    expect(DateScalar.parseValue('2026-04-05T10:00:00Z')).toEqual(
      new Date('2026-04-05T10:00:00Z')
    );
  });

  it('serializes a date as an ISO string', () => {
    expect(DateScalar.serialize(new Date('2026-04-05T10:00:00Z'))).toBe(
      '2026-04-05T10:00:00.000Z'
    );
  });

  it('parses a string literal', () => {
    expect(
      DateScalar.parseLiteral({ kind: Kind.STRING, value: '2026-04-05T10:00:00Z' })
    ).toEqual(new Date('2026-04-05T10:00:00Z'));
  });

  it('returns null for a literal that is not a string', () => {
    expect(DateScalar.parseLiteral({ kind: Kind.INT, value: '20260405' })).toBeNull();
  });
});
