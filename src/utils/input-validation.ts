import { validationError } from './validation-error.js';

export const MAX_AMOUNT = 9999999999.99;
export const MAX_NAME_LENGTH = 100;
export const MAX_COMMENT_LENGTH = 255;

export const normalizeName = (name: string): string => {
  const trimmed = name.trim();
  if (trimmed.length < 1 || trimmed.length > MAX_NAME_LENGTH) {
    throw validationError(`Name must be between 1 and ${MAX_NAME_LENGTH} characters`, 'name');
  }
  return trimmed;
};

export const normalizeComment = (comment?: string | null): string | null => {
  const trimmed = comment?.trim() || null;
  if (trimmed != null && trimmed.length > MAX_COMMENT_LENGTH) {
    throw validationError(`comment must be at most ${MAX_COMMENT_LENGTH} characters`, 'comment');
  }
  return trimmed;
};
