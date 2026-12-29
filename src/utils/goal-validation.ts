import { GraphQLError } from 'graphql';
import { MAX_AMOUNT } from './input-validation.js';

export const goalNotFound = () =>
  new GraphQLError('Goal not found', {
    extensions: { code: 'GOAL_NOT_FOUND' },
  });

export const isValidAmount = (amount: number) =>
  Number.isFinite(amount) && amount > 0 && amount <= MAX_AMOUNT;
