import { AMOUNT_SCALE, parseDecimal } from './decimal.js';
import { MAX_AMOUNT, MAX_COMMENT_LENGTH } from './input-validation.js';
import { validationError } from './validation-error.js';

const MAX_REPETITIONS = 60;

export const assertCommentLength = (comment: string | null | undefined) => {
  if (comment != null && comment.length > MAX_COMMENT_LENGTH) {
    throw validationError(
      `comment must be at most ${MAX_COMMENT_LENGTH} characters`,
      'comment'
    );
  }
};

export const assertRepetitions = (count: number, argumentName: string) => {
  if (!Number.isInteger(count) || count < 1 || count > MAX_REPETITIONS) {
    throw validationError(
      `${argumentName} must be between 1 and ${MAX_REPETITIONS}`,
      argumentName
    );
  }
};

export const parseAmount = (value: number | null | undefined, argumentName: string) => {
  if (!Number.isFinite(value) || Math.abs(value) > MAX_AMOUNT) {
    throw validationError(
      `${argumentName} must be a number up to ${MAX_AMOUNT}`,
      argumentName
    );
  }
  return parseDecimal(value, AMOUNT_SCALE);
};
