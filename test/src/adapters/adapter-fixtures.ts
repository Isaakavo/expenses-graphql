import { CardDTO, CategoryDTO, ExpenseDTO, PeriodDTO, SubCategoryDTO } from '../../../src/dto/index.js';
import { CurrencyCode } from '../../../src/generated/graphql.js';

export const createdAt = new Date('2026-10-01T10:00:00.000Z');
export const updatedAt = new Date('2026-10-02T10:00:00.000Z');

export const cardDto = (overrides: Partial<CardDTO> = {}): CardDTO => ({
  id: 'card-1',
  userId: 'user-1',
  bank: 'BBVA',
  alias: 'Main',
  isDebit: true,
  isDigital: false,
  currency: CurrencyCode.MXN,
  archived: false,
  creditSettings: null,
  ...overrides,
});

export const subCategoryDto = (overrides: Partial<SubCategoryDTO> = {}): SubCategoryDTO => ({
  id: 'sub-1',
  userId: 'user-1',
  categoryId: 'cat-1',
  name: 'Groceries',
  key: null,
  icon: null,
  createdAt,
  updatedAt,
  ...overrides,
});

export const categoryDto = (overrides: Partial<CategoryDTO> = {}): CategoryDTO => ({
  id: 'cat-1',
  userId: 'user-1',
  name: 'Food',
  key: null,
  icon: null,
  subCategories: [subCategoryDto()],
  createdAt,
  updatedAt,
  ...overrides,
});

export const expenseDto = (overrides: Partial<ExpenseDTO> = {}): ExpenseDTO => ({
  id: 'exp-1',
  userId: 'user-1',
  card: null,
  category: categoryDto(),
  periodId: 'period-1',
  subCategoryId: 'sub-1',
  goalId: null,
  goalRole: null,
  savingsFundId: null,
  concept: 'Market',
  total: 120.5,
  currency: CurrencyCode.MXN,
  foreignAmount: null,
  comments: 'weekly',
  payBefore: new Date('2026-10-15T00:00:00.000Z'),
  createdAt,
  updatedAt,
  ...overrides,
});

export const periodDto = (overrides: Partial<PeriodDTO> = {}): PeriodDTO => ({
  id: 'period-1',
  userId: 'user-1',
  type: null,
  startDate: '2026-10-01T00:00:00.000Z',
  endDate: '2026-10-15T00:00:00.000Z',
  createdAt: '2026-09-30T00:00:00.000Z',
  updatedAt: '2026-09-30T00:00:00.000Z',
  ...overrides,
});
