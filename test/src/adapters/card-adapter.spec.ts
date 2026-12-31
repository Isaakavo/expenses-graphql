import { adaptCardDTO, adaptCardPayment } from '../../../src/adapters/card-adapter.js';
import { CardPaymentMode } from '../../../src/generated/graphql.js';
import { CardPayment } from '../../../src/models/card-payment.js';
import { cardDto } from './adapter-fixtures.js';

describe('adaptCardDTO', () => {
  it('keeps only the card fields', () => {
    const row = { ...cardDto(), createdAt: new Date() };

    expect(adaptCardDTO(row)).toEqual(cardDto());
  });

  it('defaults a missing currency to null', () => {
    expect(adaptCardDTO({ ...cardDto(), currency: undefined }).currency).toBeNull();
  });

  it('formats the credit settings of a tracked card', () => {
    const row = {
      ...cardDto(),
      paymentMode: CardPaymentMode.STATEMENT,
      statementDay: 28,
      paymentDueDay: 18,
      creditLimit: '50000.00',
      openingBalance: '0.00',
      balanceSince: '2026-12-01',
    };

    expect(adaptCardDTO(row).creditSettings).toEqual({
      paymentMode: CardPaymentMode.STATEMENT,
      statementDay: 28,
      paymentDueDay: 18,
      creditLimit: '$50,000.00',
      openingBalance: '$0.00',
      balanceSince: '2026-12-01',
    });
  });

  it('reads a missing prior debt as zero', () => {
    const row = { ...cardDto(), paymentMode: CardPaymentMode.FORTNIGHTLY, openingBalance: null, balanceSince: '2026-12-01' };

    expect(adaptCardDTO(row).creditSettings).toMatchObject({ openingBalance: '$0.00', creditLimit: null });
  });
});

describe('adaptCardPayment', () => {
  const payment = {
    id: 'pay-1',
    cardId: 'card-1',
    amount: '18.00',
    paidOn: '2026-12-12',
    comment: null,
  } as CardPayment;

  it('defaults fromBank to false and formats the amount', () => {
    expect(adaptCardPayment(payment)).toEqual({
      id: 'pay-1',
      cardId: 'card-1',
      amount: '$18.00',
      paidOn: '2026-12-12',
      comment: null,
      fromBank: false,
    });
  });

  it('marks a payment that a bank row links', () => {
    expect(adaptCardPayment(payment, true).fromBank).toBe(true);
  });
});
