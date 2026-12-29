import { GraphQLError } from 'graphql';

export const cardNotFound = () =>
  new GraphQLError('Card not found', {
    extensions: { code: 'NOT_FOUND', http: { status: 404 } },
  });

export const cardHasExpenses = () =>
  new GraphQLError('The card has expenses, archive it instead', {
    extensions: { code: 'CARD_HAS_EXPENSES', http: { status: 409 } },
  });

export const cardNotCredit = () =>
  new GraphQLError('Only credit cards track payments', {
    extensions: { code: 'CARD_NOT_CREDIT', http: { status: 409 } },
  });

export const cardNotTracked = () =>
  new GraphQLError('Set how the card is paid before recording payments', {
    extensions: { code: 'CARD_NOT_TRACKED', http: { status: 409 } },
  });

export const cardPaymentNotFound = () =>
  new GraphQLError('Card payment not found', {
    extensions: { code: 'CARD_PAYMENT_NOT_FOUND', http: { status: 404 } },
  });
