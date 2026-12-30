import {
  CardDTO,
  CategoryDTO,
  ExpenseDTO,
  GoalDTO,
  GoalReimbursementDTO,
  IncomeDTO,
  PeriodDTO,
  SavingsFundDTO,
  SavingsMovementDTO,
} from '../../../src/dto/index.js';
import {
  CurrencyCode,
  GoalKind,
  SavingsDirection,
  SavingsMovementSource,
} from '../../../src/generated/graphql.js';
import { userId } from './graphql-test-server.js';

const timestamp = new Date('2026-03-01T12:00:00Z');

export const cardDto: CardDTO = {
  id: 'card-1',
  userId,
  bank: 'BBVA',
  alias: 'Main',
  isDebit: false,
  isDigital: true,
  currency: CurrencyCode.MXN,
  archived: false,
  creditSettings: null,
};

export const categoryDto: CategoryDTO = {
  id: 'cat-1',
  userId,
  name: 'Food',
  key: null,
  icon: null,
  subCategories: [
    {
      id: 'sub-1',
      userId,
      categoryId: 'cat-1',
      name: 'Groceries',
      key: null,
      icon: null,
      createdAt: timestamp,
      updatedAt: timestamp,
    },
  ],
  createdAt: timestamp,
  updatedAt: timestamp,
};

export const expenseDto = (overrides: Partial<ExpenseDTO> = {}): ExpenseDTO => ({
  id: 'exp-1',
  userId,
  card: cardDto,
  category: categoryDto,
  periodId: 'period-1',
  subCategoryId: 'sub-1',
  goalId: null,
  goalRole: null,
  savingsFundId: null,
  concept: 'Groceries',
  total: 1234.5,
  currency: CurrencyCode.MXN,
  foreignAmount: null,
  comments: 'weekly',
  payBefore: new Date('2026-03-15T00:00:00Z'),
  createdAt: timestamp,
  updatedAt: timestamp,
  ...overrides,
});

export const periodDto: PeriodDTO = {
  id: 'period-1',
  userId,
  startDate: '2026-03-01T00:00:00Z',
  endDate: '2026-03-15T00:00:00Z',
  createdAt: '2026-03-01T00:00:00Z',
  updatedAt: '2026-03-02T00:00:00Z',
};

export const incomeDto = (overrides: Partial<IncomeDTO> = {}): IncomeDTO => ({
  id: 'income-1',
  userId,
  total: 20000,
  currency: CurrencyCode.MXN,
  paymentDate: new Date('2026-03-20T00:00:00Z'),
  comment: 'salary',
  period: periodDto,
  createdAt: timestamp,
  updatedAt: timestamp,
  ...overrides,
});

export const fundDto = (overrides: Partial<SavingsFundDTO> = {}): SavingsFundDTO => ({
  id: 'fund-1',
  name: 'Emergency',
  currency: CurrencyCode.MXN,
  isDefault: true,
  archived: false,
  openingBalance: '1500.5',
  openingDate: '2026-01-01',
  annualRate: '0.105',
  interestSince: null,
  ...overrides,
});

export const goalDto = (overrides: Partial<GoalDTO> = {}): GoalDTO => ({
  id: 'goal-1',
  userId,
  name: 'Trip',
  kind: GoalKind.SAVINGS,
  targetAmount: 5000,
  currency: CurrencyCode.MXN,
  startDate: '2026-01-01',
  endDate: null,
  fund: fundDto(),
  defaultCard: cardDto,
  ...overrides,
});

export const reimbursementDto: GoalReimbursementDTO = {
  id: 'reimb-1',
  goalId: 'goal-1',
  amount: 250,
  receivedOn: '2026-02-01',
  comment: 'paid back',
};

export const movementDto = (overrides: Partial<SavingsMovementDTO> = {}): SavingsMovementDTO => ({
  id: 'mov-1',
  fundId: 'fund-1',
  source: SavingsMovementSource.DEPOSIT,
  direction: SavingsDirection.IN,
  amount: 12345n,
  date: '2026-02-10',
  concept: null,
  comment: 'deposit',
  expenseId: null,
  goalId: null,
  goalName: null,
  transferId: null,
  counterpartFundId: null,
  exchangeRate: null,
  auto: false,
  editable: true,
  createdAt: timestamp,
  ...overrides,
});
