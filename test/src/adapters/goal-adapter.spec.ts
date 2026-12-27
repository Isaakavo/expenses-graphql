import {
  adaptGoal,
  adaptGoalDTO,
  adaptGoalReimbursement,
  adaptGoalReimbursementDTO,
  adaptGoals,
  adaptSavingsFund,
  adaptSavingsFundDTO,
} from '../../../src/adapters/goal-adapter.js';
import { GoalDTO, SavingsFundDTO } from '../../../src/dto/goal-dto.js';
import { CurrencyCode, GoalKind } from '../../../src/generated/graphql.js';
import { cardDto } from './adapter-fixtures.js';

const fundDto = (overrides: Partial<SavingsFundDTO> = {}): SavingsFundDTO => ({
  id: 'fund-1',
  name: 'Emergency',
  currency: CurrencyCode.MXN,
  isDefault: true,
  archived: false,
  openingBalance: '1500.50',
  openingDate: '2026-01-01',
  annualRate: '0.10125',
  interestSince: '2026-02-01',
  ...overrides,
});

const fundRow = {
  id: 'fund-1',
  name: 'Emergency',
  currency: CurrencyCode.MXN,
  isDefault: 1,
  archivedAt: null,
  openingBalance: '1500.50',
  openingDate: '2026-01-01',
  annualRate: '0.10125',
  interestSince: '2026-02-01',
};

const goalDto = (overrides: Partial<GoalDTO> = {}): GoalDTO => ({
  id: 'goal-1',
  userId: 'user-1',
  name: 'Trip',
  kind: GoalKind.SAVINGS,
  targetAmount: 20000,
  currency: CurrencyCode.MXN,
  startDate: '2026-01-01',
  endDate: '2026-12-31',
  fund: fundDto(),
  defaultCard: cardDto(),
  ...overrides,
});

describe('adaptSavingsFundDTO', () => {
  it('maps a fund row, deriving archived from archivedAt', () => {
    expect(adaptSavingsFundDTO(fundRow)).toEqual(fundDto());
    expect(
      adaptSavingsFundDTO({ ...fundRow, archivedAt: new Date(), isDefault: 0 })
    ).toMatchObject({ archived: true, isDefault: false });
  });

  it('defaults the optional columns to null', () => {
    expect(
      adaptSavingsFundDTO({ id: 'fund-2', name: 'USD', currency: CurrencyCode.USD })
    ).toEqual({
      id: 'fund-2',
      name: 'USD',
      currency: CurrencyCode.USD,
      isDefault: false,
      archived: false,
      openingBalance: null,
      openingDate: null,
      annualRate: null,
      interestSince: null,
    });
  });
});

describe('adaptSavingsFund', () => {
  it('formats the opening balance and returns the annual rate as a percentage', () => {
    expect(adaptSavingsFund(fundDto())).toEqual({
      id: 'fund-1',
      name: 'Emergency',
      currency: CurrencyCode.MXN,
      isDefault: true,
      archived: false,
      openingBalance: '$1,500.50',
      openingDate: '2026-01-01',
      annualRate: 10.125,
    });
  });

  it('keeps a missing opening balance and rate as null', () => {
    expect(adaptSavingsFund(fundDto({ openingBalance: null, annualRate: null }))).toMatchObject({
      openingBalance: null,
      annualRate: null,
    });
  });
});

describe('adaptGoalDTO', () => {
  it('maps a goal row with its fund and default card', () => {
    expect(
      adaptGoalDTO({
        ...goalDto(),
        targetAmount: '20000.00',
        fund: fundRow,
        defaultCard: cardDto(),
      })
    ).toEqual(goalDto());
  });

  it('keeps missing optional fields as null', () => {
    expect(
      adaptGoalDTO({ ...goalDto(), targetAmount: null, endDate: undefined, fund: null, defaultCard: null })
    ).toEqual(goalDto({ targetAmount: null, endDate: null, fund: null, defaultCard: null }));
  });
});

describe('adaptGoal', () => {
  it('formats the target amount and the fund, with empty expenses and reimbursements', () => {
    expect(adaptGoal(goalDto())).toEqual({
      id: 'goal-1',
      name: 'Trip',
      kind: GoalKind.SAVINGS,
      targetAmount: '$20,000.00',
      currency: CurrencyCode.MXN,
      startDate: '2026-01-01',
      endDate: '2026-12-31',
      fund: adaptSavingsFund(fundDto()),
      defaultCard: cardDto(),
      expenses: [],
      reimbursements: [],
    });
  });

  it('keeps a missing target amount and fund as null', () => {
    expect(adaptGoal(goalDto({ targetAmount: null, fund: null }))).toMatchObject({
      targetAmount: null,
      fund: null,
    });
  });

  it('adapts every goal of a list', () => {
    expect(adaptGoals([goalDto(), goalDto({ id: 'goal-2' })]).map((goal) => goal.id)).toEqual([
      'goal-1',
      'goal-2',
    ]);
  });
});

describe('goal reimbursements', () => {
  it('parses the stored amount and defaults the comment to null', () => {
    expect(
      adaptGoalReimbursementDTO({
        id: 'reimb-1',
        goalId: 'goal-1',
        amount: '300.25',
        receivedOn: '2026-10-10',
      })
    ).toEqual({
      id: 'reimb-1',
      goalId: 'goal-1',
      amount: 300.25,
      receivedOn: '2026-10-10',
      comment: null,
    });
  });

  it('formats the amount for GraphQL', () => {
    expect(
      adaptGoalReimbursement({
        id: 'reimb-1',
        goalId: 'goal-1',
        amount: 300.25,
        receivedOn: '2026-10-10',
        comment: 'from Ana',
      })
    ).toEqual({
      id: 'reimb-1',
      goalId: 'goal-1',
      amount: '$300.25',
      receivedOn: '2026-10-10',
      comment: 'from Ana',
    });
  });
});
