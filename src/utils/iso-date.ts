import { isValid, parseISO } from 'date-fns';
import { validationError } from './validation-error.js';

const DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

export const isValidIsoDate = (value: unknown): value is string =>
  typeof value === 'string' &&
  DATE_REGEX.test(value) &&
  isValid(parseISO(value)) &&
  new Date(`${value}T00:00:00Z`).toISOString().startsWith(value);

export const assertIsoDate = (value: unknown, argumentName: string): string => {
  if (!isValidIsoDate(value)) {
    throw validationError(
      `${argumentName} must be a valid date in yyyy-MM-dd format`,
      argumentName
    );
  }
  return value;
};

export const isoDay = (date: Date): string => date.toISOString().slice(0, 10);
