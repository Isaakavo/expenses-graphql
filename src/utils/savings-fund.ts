import { GraphQLError } from 'graphql';
import {
  SavingsDirection,
  SavingsMovementKind,
  SavingsMovementSource,
} from '../generated/graphql.js';
import { SavingsFundDTO, SavingsMovementDTO } from '../dto/index.js';
import { SavingsMovement } from '../models/savings-movement.js';
import { AMOUNT_SCALE, formatDecimal, parseDecimal } from './decimal.js';
import { LedgerLine, monthStart, nextMonth } from './savings-ledger.js';
import { validationError } from './validation-error.js';

const MAX_NAME_LENGTH = 100;
const MAX_AMOUNT = 9999999999.99;
const MAX_COMMENT_LENGTH = 255;
const MAX_RATE_PERCENT = 100;
const RATE_DIGITS = 6;

export type StartedFund = SavingsFundDTO & { openingBalance: string; openingDate: string };

export const fundInUse = (message: string) =>
  new GraphQLError(message, { extensions: { code: 'SAVINGS_FUND_IN_USE' } });

export const fundHasBalance = () =>
  new GraphQLError('Move the balance to another fund before archiving it', {
    extensions: { code: 'SAVINGS_FUND_HAS_BALANCE' },
  });

export const fundNotStarted = () =>
  new GraphQLError('Set the opening balance of the fund first', {
    extensions: { code: 'SAVINGS_FUND_NOT_STARTED' },
  });

export const isStarted = (fund: SavingsFundDTO): fund is StartedFund =>
  fund.openingBalance != null && fund.openingDate != null;

export const toCents = (value: number, argumentName: string, { allowZero = false } = {}): bigint => {
  const valid =
    Number.isFinite(value) && (allowZero ? value >= 0 : value > 0) && value <= MAX_AMOUNT;
  if (!valid) {
    throw validationError(
      `${argumentName} must be ${allowZero ? 'at least 0' : 'greater than 0'} and at most ${MAX_AMOUNT}`,
      argumentName
    );
  }
  return parseDecimal(value, AMOUNT_SCALE);
};

export const toDecimal = (cents: bigint) => formatDecimal(cents, AMOUNT_SCALE);

export const normalizeComment = (comment?: string | null): string | null => {
  const trimmed = comment?.trim() || null;
  if (trimmed != null && trimmed.length > MAX_COMMENT_LENGTH) {
    throw validationError(`comment must be at most ${MAX_COMMENT_LENGTH} characters`, 'comment');
  }
  return trimmed;
};

export const normalizeName = (name: string): string => {
  const trimmed = name.trim();
  if (trimmed.length < 1 || trimmed.length > MAX_NAME_LENGTH) {
    throw validationError(`Name must be between 1 and ${MAX_NAME_LENGTH} characters`, 'name');
  }
  return trimmed;
};

export const toRateFraction = (percent: number | null): string | null => {
  if (percent == null) {
    return null;
  }
  if (!Number.isFinite(percent) || percent < 0 || percent > MAX_RATE_PERCENT) {
    throw validationError(
      `annualRate must be between 0 and ${MAX_RATE_PERCENT}`,
      'annualRate'
    );
  }
  return formatDecimal(parseDecimal(percent, RATE_DIGITS - 2), RATE_DIGITS);
};

export const sameRate = (a: string | null, b: string | null) =>
  a == null || b == null ? a === b : Number(a) === Number(b);

export const directionOf = (kind: SavingsMovementKind, direction?: SavingsDirection | null) => {
  switch (kind) {
  case SavingsMovementKind.DEPOSIT:
  case SavingsMovementKind.INTEREST:
    return SavingsDirection.IN;
  case SavingsMovementKind.WITHDRAWAL:
    return SavingsDirection.OUT;
  case SavingsMovementKind.ADJUSTMENT:
    if (direction == null) {
      throw validationError('direction is required for adjustments', 'direction');
    }
    return direction;
  }
};

export const sourceOfManual = (movement: SavingsMovement): SavingsMovementSource =>
  movement.kind as SavingsMovementSource;

export const byDate = (a: SavingsMovementDTO, b: SavingsMovementDTO) =>
  a.date.localeCompare(b.date) || a.createdAt.getTime() - b.createdAt.getTime();

export const asLine = (movement: SavingsMovementDTO): LedgerLine => ({
  date: movement.date,
  direction: movement.direction,
  amount: movement.amount,
});

export const restateFrom = (movement: SavingsMovement, dates: string[]): string =>
  movement.auto && movement.periodMonth != null ? nextMonth(movement.periodMonth) : monthStart([...dates].sort()[0]);
