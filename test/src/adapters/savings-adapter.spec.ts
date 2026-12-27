import { adaptSavingsMovement, adaptSavingsSummary } from '../../../src/adapters/savings-adapter.js';
import { SavingsMovementDTO } from '../../../src/dto/index.js';
import { SavingsDirection, SavingsMovementSource } from '../../../src/generated/graphql.js';

const movement = (overrides: Partial<SavingsMovementDTO> = {}): SavingsMovementDTO => ({
  id: 'mov-1',
  fundId: 'fund-1',
  source: SavingsMovementSource.TRANSFER,
  direction: SavingsDirection.OUT,
  amount: 123457n,
  date: '2026-10-15',
  concept: 'To USD',
  comment: null,
  expenseId: null,
  goalId: 'goal-1',
  goalName: 'Trip',
  transferId: 'tr-1',
  counterpartFundId: 'fund-2',
  exchangeRate: '18.4000',
  auto: false,
  editable: true,
  createdAt: new Date('2026-10-15T00:00:00.000Z'),
  ...overrides,
});

describe('adaptSavingsMovement', () => {
  it('formats the cents amount and the rate, and is not scheduled up to today', () => {
    expect(adaptSavingsMovement(movement(), '2026-10-15')).toEqual({
      id: 'mov-1',
      fundId: 'fund-1',
      source: SavingsMovementSource.TRANSFER,
      direction: SavingsDirection.OUT,
      amount: '$1,234.57',
      date: '2026-10-15',
      concept: 'To USD',
      comment: null,
      expenseId: null,
      goalId: 'goal-1',
      goalName: 'Trip',
      transferId: 'tr-1',
      counterpartFundId: 'fund-2',
      exchangeRate: 18.4,
      auto: false,
      scheduled: false,
      editable: true,
    });
  });

  it('keeps a missing amount and rate as null and marks a future movement as scheduled', () => {
    const adapted = adaptSavingsMovement(
      movement({ amount: null, exchangeRate: null, date: '2026-10-16' }),
      '2026-10-15'
    );

    expect(adapted.amount).toBeNull();
    expect(adapted.exchangeRate).toBeNull();
    expect(adapted.scheduled).toBe(true);
  });
});

describe('adaptSavingsSummary', () => {
  it('formats the balance and scheduled cents', () => {
    expect(
      adaptSavingsSummary({ balance: 1000000n, scheduled: -25000n, pendingRateCount: 2 })
    ).toEqual({ balance: '$10,000.00', scheduled: '-$250.00', pendingRateCount: 2 });
  });
});
