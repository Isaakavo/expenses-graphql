import { GraphQLError } from 'graphql';

export const MAX_TARGET_AMOUNT = 9999999999.99;

export const goalNotFound = () =>
  new GraphQLError('Goal not found', {
    extensions: { code: 'GOAL_NOT_FOUND' },
  });

export const isValidAmount = (amount: number) =>
  Number.isFinite(amount) && amount > 0 && amount <= MAX_TARGET_AMOUNT;
