import { CardPaymentMode, CurrencyCode } from '../../../src/generated/graphql.js';
import { BalanceCard, BalanceCharge, cardBalance, cardPeriod, statementCycle } from '../../../src/utils/card-balance.js';

const fortnightly: BalanceCard = {
  currency: CurrencyCode.MXN,
  paymentMode: CardPaymentMode.FORTNIGHTLY,
  statementDay: null,
  paymentDueDay: null,
  creditLimit: null,
  openingBalance: '0.00',
  balanceSince: '2026-12-01',
};

const charge = (day: string, total: string, overrides: Partial<BalanceCharge> = {}): BalanceCharge => ({
  day,
  total,
  currency: CurrencyCode.MXN,
  originalTotal: null,
  originalCurrency: null,
  ...overrides,
});

describe('cardBalance in the fortnightly mode', () => {
  it('asks for everything spent since tracking started when nothing was paid', () => {
    const result = cardBalance(
      fortnightly,
      [charge('2026-11-30', '999.00'), charge('2026-12-03', '100.50'), charge('2026-12-10', '200.00')],
      [],
      '2026-12-15'
    );

    expect(result).toMatchObject({ balance: 30050, toPay: 30050, newCharges: 30050, carriedOver: 0, lastPayment: null });
  });

  it('splits new charges from what a partial payment left', () => {
    const payment = { paidOn: '2026-12-15', amount: '250.00' };

    const result = cardBalance(
      fortnightly,
      [charge('2026-12-03', '300.00'), charge('2026-12-15', '100.00'), charge('2026-12-20', '80.00')],
      [payment],
      '2026-12-22'
    );

    expect(result).toMatchObject({ balance: 23000, toPay: 23000, newCharges: 8000, carriedOver: 15000 });
    expect(result.lastPayment).toBe(payment);
  });

  it('adds the prior debt and caps the new charges at what is owed', () => {
    const result = cardBalance(
      { ...fortnightly, openingBalance: '50.00' },
      [charge('2026-12-20', '80.00')],
      [{ paidOn: '2026-12-15', amount: '100.00' }],
      '2026-12-22'
    );

    expect(result).toMatchObject({ balance: 3000, toPay: 3000, newCharges: 3000, carriedOver: 0 });
  });

  it('reports an overpayment as a negative balance with nothing to pay', () => {
    const result = cardBalance(fortnightly, [charge('2026-12-03', '10.00')], [{ paidOn: '2026-12-05', amount: '25.00' }], '2026-12-06');

    expect(result).toMatchObject({ balance: -1500, toPay: 0, newCharges: 0, carriedOver: 0, creditUsed: 0 });
  });

  it('leaves out payments dated after today', () => {
    const result = cardBalance(fortnightly, [charge('2026-12-03', '10.00')], [{ paidOn: '2026-12-20', amount: '10.00' }], '2026-12-06');

    expect(result).toMatchObject({ toPay: 1000, lastPayment: null });
  });

  it('ignores payments from before tracking started', () => {
    const result = cardBalance(
      { ...fortnightly, openingBalance: '500.00', balanceSince: '2026-12-16' },
      [charge('2026-12-20', '100.00')],
      [{ paidOn: '2026-12-10', amount: '300.00' }],
      '2026-12-22'
    );

    expect(result).toMatchObject({ toPay: 60000, lastPayment: null });
  });

  it('takes the latest payment whatever their order', () => {
    const latest = { paidOn: '2026-12-15', amount: '10.00' };

    const result = cardBalance(fortnightly, [], [latest, { paidOn: '2026-12-05', amount: '10.00' }], '2026-12-22');

    expect(result.lastPayment).toBe(latest);
  });

  it('reads a missing prior debt as zero', () => {
    const result = cardBalance({ ...fortnightly, openingBalance: null }, [charge('2026-12-03', '10.00')], [], '2026-12-06');

    expect(result.toPay).toBe(1000);
  });

  it('nets an overpayment against future installments', () => {
    const result = cardBalance(
      { ...fortnightly, creditLimit: '1000.00' },
      [charge('2027-01-03', '100.00')],
      [{ paidOn: '2026-12-05', amount: '200.00' }],
      '2026-12-06'
    );

    expect(result).toMatchObject({ balance: -20000, creditUsed: 0, availableCredit: 100000 });
  });

  it('counts future installments only against the credit limit', () => {
    const result = cardBalance(
      { ...fortnightly, creditLimit: '1000.00' },
      [charge('2026-12-03', '100.00'), charge('2027-01-03', '100.00'), charge('2027-02-03', '100.00')],
      [],
      '2026-12-06'
    );

    expect(result).toMatchObject({
      toPay: 10000,
      scheduled: 20000,
      creditUsed: 30000,
      availableCredit: 70000,
      usedFraction: 0.3,
    });
  });

  it('uses the amount in the card currency and skips expenses it cannot convert', () => {
    const result = cardBalance(
      { ...fortnightly, currency: CurrencyCode.USD },
      [
        charge('2026-12-03', '200.00', { originalTotal: '10.00', originalCurrency: CurrencyCode.USD }),
        charge('2026-12-04', '5.00', { currency: CurrencyCode.USD }),
        charge('2026-12-05', '300.00'),
      ],
      [],
      '2026-12-06'
    );

    expect(result).toMatchObject({ toPay: 1500, pendingRateCount: 1 });
  });

  it('has no statement and no credit figures without a limit', () => {
    const result = cardBalance(fortnightly, [], [], '2026-12-06');

    expect(result).toMatchObject({ statement: null, availableCredit: null, usedFraction: null });
  });
});

describe('cardBalance in the statement mode', () => {
  const statement: BalanceCard = {
    ...fortnightly,
    paymentMode: CardPaymentMode.STATEMENT,
    statementDay: 10,
    paymentDueDay: 30,
  };

  it('asks for the closed statement minus what was paid since', () => {
    const result = cardBalance(
      statement,
      [charge('2026-12-02', '100.00'), charge('2026-12-10', '50.00'), charge('2026-12-12', '40.00')],
      [{ paidOn: '2026-12-15', amount: '30.00' }],
      '2026-12-20'
    );

    expect(result.statement).toEqual({
      closedOn: '2026-12-10',
      dueOn: '2026-12-30',
      nextClosingOn: '2027-01-10',
      amountDue: 12000,
      currentCycle: 4000,
    });
    expect(result).toMatchObject({ toPay: 12000, balance: 16000 });
  });

  it('asks for nothing once the statement is paid', () => {
    const result = cardBalance(
      statement,
      [charge('2026-12-02', '100.00'), charge('2026-12-12', '40.00')],
      [{ paidOn: '2026-12-15', amount: '120.00' }],
      '2026-12-20'
    );

    expect(result).toMatchObject({ toPay: 0, balance: 2000 });
  });
});

describe('cardBalance in the fortnightly mode with days', () => {
  it('reports the statement dates and still asks for everything owed', () => {
    const result = cardBalance(
      { ...fortnightly, statementDay: 10, paymentDueDay: 30 },
      [charge('2026-12-02', '100.00'), charge('2026-12-12', '40.00')],
      [],
      '2026-12-20'
    );

    expect(result.statement).toMatchObject({ closedOn: '2026-12-10', dueOn: '2026-12-30', amountDue: 10000 });
    expect(result.toPay).toBe(14000);
  });
});

describe('statementCycle', () => {
  it.each([
    ['2026-12-20', 10, 30, { closedOn: '2026-12-10', dueOn: '2026-12-30', nextClosingOn: '2027-01-10' }],
    ['2026-12-05', 10, 30, { closedOn: '2026-11-10', dueOn: '2026-11-30', nextClosingOn: '2026-12-10' }],
    ['2026-12-28', 28, 18, { closedOn: '2026-12-28', dueOn: '2027-01-18', nextClosingOn: '2027-01-28' }],
    ['2027-03-01', 31, 20, { closedOn: '2027-02-28', dueOn: '2027-03-20', nextClosingOn: '2027-03-31' }],
    ['2027-02-15', 5, 31, { closedOn: '2027-02-05', dueOn: '2027-02-28', nextClosingOn: '2027-03-05' }],
  ])('on %s with cut-off %i and due day %i', (today, statementDay, dueDay, expected) => {
    expect(statementCycle(today, statementDay, dueDay)).toEqual(expected);
  });
});

describe('cardPeriod', () => {
  const period = { id: 'p1', from: '2026-12-01', to: '2026-12-14' };

  it('takes the payments linked to the period, or made on the next one, from what was charged in it', () => {
    const result = cardPeriod(
      CurrencyCode.MXN,
      [charge('2026-11-30', '999.00'), charge('2026-12-01', '100.00'), charge('2026-12-14', '50.00'), charge('2026-12-15', '7.00')],
      [
        { paidOn: '2026-12-29', amount: '30.00', periodId: 'p1' },
        { paidOn: '2026-12-15', amount: '10.00' },
        { paidOn: '2026-12-15', amount: '5.00', periodId: 'another' },
        { paidOn: '2026-12-14', amount: '2.00' },
        { paidOn: '2026-12-29', amount: '1.00' },
      ],
      period
    );

    expect(result).toEqual({ charged: 15000, paid: 4000, toPay: 11000 });
  });

  it('never asks for a negative amount and leaves out charges without a conversion', () => {
    const result = cardPeriod(
      CurrencyCode.MXN,
      [charge('2026-12-02', '10.00'), charge('2026-12-02', '5.00', { currency: CurrencyCode.USD })],
      [{ paidOn: '2026-12-15', amount: '25.00' }],
      period
    );

    expect(result).toEqual({ charged: 1000, paid: 2500, toPay: 0 });
  });
});
