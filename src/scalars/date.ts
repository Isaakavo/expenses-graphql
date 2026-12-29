import { GraphQLError, GraphQLScalarType, Kind } from 'graphql';
import { isValid, parseISO } from 'date-fns';

const DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;

const parseDate = (value: unknown): globalThis.Date => {
  if (typeof value !== 'string') {
    throw new GraphQLError('Date must be an ISO 8601 string');
  }
  const parsed = parseISO(DATE_ONLY.test(value) ? `${value}T00:00:00Z` : value);
  if (!isValid(parsed)) {
    throw new GraphQLError(`Date is not a valid ISO 8601 date: ${value}`);
  }
  return parsed;
};

export const Date = new GraphQLScalarType<globalThis.Date, string>({
  name: 'Date',
  description: 'ISO 8601 date; a date without time is midnight UTC',

  parseValue: parseDate,

  serialize(value) {
    return value instanceof globalThis.Date ? value.toISOString() : String(value);
  },

  parseLiteral(ast) {
    if (ast.kind !== Kind.STRING) {
      throw new GraphQLError('Date must be an ISO 8601 string');
    }
    return parseDate(ast.value);
  },
});
