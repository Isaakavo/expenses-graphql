import { Date } from '../scalars/date';
import { GraphQLResolveInfo, GraphQLScalarType, GraphQLScalarTypeConfig } from 'graphql';
import { Context } from '../index';
export type Maybe<T> = T | null;
export type InputMaybe<T> = Maybe<T>;
export type RequireFields<T, K extends keyof T> = Omit<T, K> & { [P in K]-?: NonNullable<T[P]> };
/** All built-in and custom scalars, mapped to their actual values */
export type Scalars = {
  ID: { input: string; output: string; }
  String: { input: string; output: string; }
  Boolean: { input: boolean; output: boolean; }
  Int: { input: number; output: number; }
  Float: { input: number; output: number; }
  Date: { input: Date; output: Date; }
};

export enum Auth_Status {
  AUTHENTICATED = 'AUTHENTICATED',
  UNAUTHENTICATED = 'UNAUTHENTICATED'
}

export type AddGoalReimbursementInput = {
  amount: Scalars['Float']['input'];
  comment?: InputMaybe<Scalars['String']['input']>;
  goalId: Scalars['ID']['input'];
  receivedOn: Scalars['String']['input'];
};

export type AddSavingsMovementInput = {
  amount: Scalars['Float']['input'];
  comment?: InputMaybe<Scalars['String']['input']>;
  date: Scalars['String']['input'];
  direction?: InputMaybe<SavingsDirection>;
  fundId: Scalars['ID']['input'];
  kind: SavingsMovementKind;
};

export type AllExpensesByDateRangeInput = {
  endDate?: InputMaybe<EndDate>;
  initialDate?: InputMaybe<InitialDate>;
};

export type BankAccount = {
  __typename?: 'BankAccount';
  balance?: Maybe<Scalars['String']['output']>;
  balanceAt?: Maybe<Scalars['String']['output']>;
  cardId?: Maybe<Scalars['ID']['output']>;
  currency: CurrencyCode;
  id: Scalars['ID']['output'];
  importEnabled: Scalars['Boolean']['output'];
  name: Scalars['String']['output'];
};

export type BankConnection = {
  __typename?: 'BankConnection';
  accounts: Array<BankAccount>;
  historyDeliveredFrom?: Maybe<Scalars['String']['output']>;
  importStartDate: Scalars['String']['output'];
  lastErrors: Array<Scalars['String']['output']>;
  lastSyncedAt?: Maybe<Scalars['Date']['output']>;
  status: BankConnectionStatus;
  syncedThrough?: Maybe<Scalars['String']['output']>;
};

export enum BankConnectionStatus {
  ACTIVE = 'ACTIVE',
  NEEDS_ATTENTION = 'NEEDS_ATTENTION',
  PAYMENT_REQUIRED = 'PAYMENT_REQUIRED',
  REVOKED = 'REVOKED'
}

export enum BankInboxKind {
  CARD_PAYMENT = 'CARD_PAYMENT',
  EXPENSE = 'EXPENSE',
  INCOME = 'INCOME',
  OTHER_INFLOW = 'OTHER_INFLOW',
  REFUND = 'REFUND',
  SAVINGS_TRANSFER = 'SAVINGS_TRANSFER'
}

export enum BankIncomeMode {
  CONVERT_TO_PERIOD_CURRENCY = 'CONVERT_TO_PERIOD_CURRENCY',
  CREATE = 'CREATE',
  UPDATE_EXISTING = 'UPDATE_EXISTING'
}

export enum BankSuggestedKind {
  CARD_PAYMENT = 'CARD_PAYMENT',
  EXPENSE = 'EXPENSE',
  INCOME = 'INCOME',
  OTHER_INFLOW = 'OTHER_INFLOW',
  REFUND = 'REFUND',
  SAVINGS_TRANSFER = 'SAVINGS_TRANSFER'
}

export type BankSyncResult = {
  __typename?: 'BankSyncResult';
  connection: BankConnection;
  moreRemaining: Scalars['Boolean']['output'];
};

export type BankTransaction = {
  __typename?: 'BankTransaction';
  accountId?: Maybe<Scalars['ID']['output']>;
  amount: Scalars['String']['output'];
  badge?: Maybe<Scalars['String']['output']>;
  cardId?: Maybe<Scalars['ID']['output']>;
  currency: CurrencyCode;
  description: Scalars['String']['output'];
  id: Scalars['ID']['output'];
  matchCardPaymentId?: Maybe<Scalars['ID']['output']>;
  matchExpenseId?: Maybe<Scalars['ID']['output']>;
  matchIncomeId?: Maybe<Scalars['ID']['output']>;
  pairId?: Maybe<Scalars['ID']['output']>;
  pairedTransactionId?: Maybe<Scalars['ID']['output']>;
  pending: Scalars['Boolean']['output'];
  periodId?: Maybe<Scalars['ID']['output']>;
  periodLabel: Scalars['String']['output'];
  periodWillBeCreated: Scalars['Boolean']['output'];
  postedOn?: Maybe<Scalars['String']['output']>;
  startsBeforeFirstPeriod: Scalars['Boolean']['output'];
  status: BankTransactionStatus;
  suggestedCategoryId?: Maybe<Scalars['ID']['output']>;
  suggestedKind: BankSuggestedKind;
  suggestedSubcategoryId?: Maybe<Scalars['ID']['output']>;
};

export enum BankTransactionStatus {
  IGNORED = 'IGNORED',
  IMPORTED = 'IMPORTED',
  LINKED = 'LINKED',
  NEEDS_DATE = 'NEEDS_DATE',
  REMOVED = 'REMOVED',
  TO_REVIEW = 'TO_REVIEW'
}

export type Card = {
  __typename?: 'Card';
  alias?: Maybe<Scalars['String']['output']>;
  archived: Scalars['Boolean']['output'];
  bank: Scalars['String']['output'];
  creditSettings?: Maybe<CardCreditSettings>;
  currency?: Maybe<CurrencyCode>;
  id: Scalars['ID']['output'];
  isDebit?: Maybe<Scalars['Boolean']['output']>;
  isDigital?: Maybe<Scalars['Boolean']['output']>;
  userId: Scalars['ID']['output'];
};

export type CardBalance = {
  __typename?: 'CardBalance';
  availableCredit?: Maybe<Scalars['String']['output']>;
  balance: Scalars['String']['output'];
  card: Card;
  carriedOver: Scalars['String']['output'];
  creditUsed: Scalars['String']['output'];
  currency: CurrencyCode;
  lastPayment?: Maybe<CardPayment>;
  newCharges: Scalars['String']['output'];
  pendingRateCount: Scalars['Int']['output'];
  period?: Maybe<CardPeriod>;
  scheduled: Scalars['String']['output'];
  statement?: Maybe<CardStatement>;
  toPay: Scalars['String']['output'];
  usedPercentage?: Maybe<Scalars['Float']['output']>;
};

export type CardBalanceTotal = {
  __typename?: 'CardBalanceTotal';
  currency: CurrencyCode;
  toPay: Scalars['String']['output'];
};

export type CardBalances = {
  __typename?: 'CardBalances';
  cards: Array<CardBalance>;
  totals: Array<CardBalanceTotal>;
};

export type CardCreditSettings = {
  __typename?: 'CardCreditSettings';
  balanceSince: Scalars['String']['output'];
  creditLimit?: Maybe<Scalars['String']['output']>;
  openingBalance: Scalars['String']['output'];
  paymentDueDay?: Maybe<Scalars['Int']['output']>;
  paymentMode: CardPaymentMode;
  statementDay?: Maybe<Scalars['Int']['output']>;
};

export type CardCreditSettingsInput = {
  balanceSince: Scalars['String']['input'];
  creditLimit?: InputMaybe<Scalars['Float']['input']>;
  openingBalance?: InputMaybe<Scalars['Float']['input']>;
  paymentDueDay?: InputMaybe<Scalars['Int']['input']>;
  paymentMode: CardPaymentMode;
  statementDay?: InputMaybe<Scalars['Int']['input']>;
};

export type CardPayment = {
  __typename?: 'CardPayment';
  amount: Scalars['String']['output'];
  cardId: Scalars['ID']['output'];
  comment?: Maybe<Scalars['String']['output']>;
  fromBank: Scalars['Boolean']['output'];
  id: Scalars['ID']['output'];
  paidOn: Scalars['String']['output'];
};

export enum CardPaymentMode {
  FORTNIGHTLY = 'FORTNIGHTLY',
  STATEMENT = 'STATEMENT'
}

export type CardPeriod = {
  __typename?: 'CardPeriod';
  charged: Scalars['String']['output'];
  id: Scalars['ID']['output'];
  paid: Scalars['String']['output'];
  toPay: Scalars['String']['output'];
};

export type CardStatement = {
  __typename?: 'CardStatement';
  amountDue: Scalars['String']['output'];
  closedOn: Scalars['String']['output'];
  currentCycle: Scalars['String']['output'];
  dueOn: Scalars['String']['output'];
  nextClosingOn: Scalars['String']['output'];
};

export type Categories = {
  __typename?: 'Categories';
  icon?: Maybe<Scalars['String']['output']>;
  id?: Maybe<Scalars['ID']['output']>;
  isSystem: Scalars['Boolean']['output'];
  key?: Maybe<Scalars['String']['output']>;
  name?: Maybe<Scalars['String']['output']>;
  subCategory?: Maybe<Array<SubCategory>>;
  userId?: Maybe<Scalars['ID']['output']>;
};

export enum Category {
  BILLS = 'BILLS',
  CAR = 'CAR',
  CLOTHES = 'CLOTHES',
  COMMUNICATION = 'COMMUNICATION',
  EATING_OUT = 'EATING_OUT',
  ENTERTAINMENT = 'ENTERTAINMENT',
  FIXED_EXPENSE = 'FIXED_EXPENSE',
  FOOD = 'FOOD',
  GIFTS = 'GIFTS',
  HANG_OUT = 'HANG_OUT',
  HEALTH = 'HEALTH',
  HOUSE = 'HOUSE',
  INSURANCE = 'INSURANCE',
  MONTHS_WITHOUT_INTEREST = 'MONTHS_WITHOUT_INTEREST',
  PETS = 'PETS',
  SAVINGS = 'SAVINGS',
  SPORTS = 'SPORTS',
  SUBSCRIPTION = 'SUBSCRIPTION',
  SUPER_MARKET = 'SUPER_MARKET',
  TRANSPORT = 'TRANSPORT'
}

export type CategoryAllocation = {
  __typename?: 'CategoryAllocation';
  categorySum?: Maybe<Array<Maybe<CategorySum>>>;
  expenses?: Maybe<Array<Maybe<Expense>>>;
  income?: Maybe<Income>;
};

export type CategoryAllocationInput = {
  incomeId: Scalars['String']['input'];
  periodId: Scalars['String']['input'];
};

export type CategorySetting = {
  __typename?: 'CategorySetting';
  id: Scalars['ID']['output'];
  message: Scalars['String']['output'];
};

export type CategorySettings = {
  __typename?: 'CategorySettings';
  percentageTotal: Scalars['Float']['output'];
  settings?: Maybe<Array<CategoryType>>;
};

export type CategorySuggestion = {
  __typename?: 'CategorySuggestion';
  category: CategoryType;
  subCategory: SubCategory;
};

export type CategorySum = {
  __typename?: 'CategorySum';
  allocated: Scalars['String']['output'];
  category: CategoryType;
  id: Scalars['ID']['output'];
  remaining: Scalars['String']['output'];
  sum: Scalars['String']['output'];
};

export type CategoryType = {
  __typename?: 'CategoryType';
  categoryId?: Maybe<Scalars['ID']['output']>;
  icon?: Maybe<Scalars['String']['output']>;
  id: Scalars['ID']['output'];
  isSystem: Scalars['Boolean']['output'];
  key?: Maybe<Scalars['String']['output']>;
  name: Scalars['String']['output'];
  percentage?: Maybe<Scalars['Float']['output']>;
  userId?: Maybe<Scalars['ID']['output']>;
};

export type CloseGoalInput = {
  endDate: Scalars['String']['input'];
  id: Scalars['ID']['input'];
};

export type CreateCardInput = {
  alias?: InputMaybe<Scalars['String']['input']>;
  bank: Scalars['String']['input'];
  currency?: InputMaybe<CurrencyCode>;
  isDebit?: InputMaybe<Scalars['Boolean']['input']>;
  isDigital?: InputMaybe<Scalars['Boolean']['input']>;
};

export type CreateCategorySettingInput = {
  allocationPercentage: Scalars['Float']['input'];
  categoryId: Scalars['ID']['input'];
};

export type CreateExpenseInput = {
  bankTransactionId?: InputMaybe<Scalars['ID']['input']>;
  cardId?: InputMaybe<Scalars['ID']['input']>;
  categoryId: Scalars['String']['input'];
  comment?: InputMaybe<Scalars['String']['input']>;
  concept: Scalars['String']['input'];
  foreignAmount?: InputMaybe<ForeignAmountInput>;
  goalId?: InputMaybe<Scalars['ID']['input']>;
  goalRole?: InputMaybe<GoalRole>;
  payBefore: Scalars['Date']['input'];
  periodId?: InputMaybe<Scalars['String']['input']>;
  savingsFundId?: InputMaybe<Scalars['ID']['input']>;
  subCategoryId: Scalars['String']['input'];
  total: Scalars['Float']['input'];
};

export type CreateFixedExpenseInput = {
  amountMode?: InputMaybe<SeriesAmountMode>;
  cardId?: InputMaybe<Scalars['ID']['input']>;
  categoryId: Scalars['String']['input'];
  comment?: InputMaybe<Scalars['String']['input']>;
  concept: Scalars['String']['input'];
  foreignAmount?: InputMaybe<ForeignAmountInput>;
  frequency: FixedExpenseFrequency;
  goalId?: InputMaybe<Scalars['ID']['input']>;
  goalRole?: InputMaybe<GoalRole>;
  numberOfRepetitions: Scalars['Int']['input'];
  payBefore: Scalars['Date']['input'];
  savingsFundId?: InputMaybe<Scalars['ID']['input']>;
  subCategoryId: Scalars['String']['input'];
  total: Scalars['Float']['input'];
};

export type CreateGoalInput = {
  currency?: InputMaybe<CurrencyCode>;
  defaultCardId?: InputMaybe<Scalars['ID']['input']>;
  endDate?: InputMaybe<Scalars['String']['input']>;
  fundId?: InputMaybe<Scalars['ID']['input']>;
  kind?: InputMaybe<GoalKind>;
  name: Scalars['String']['input'];
  startDate: Scalars['String']['input'];
  targetAmount?: InputMaybe<Scalars['Float']['input']>;
};

export type CreateIncomeInput = {
  comment?: InputMaybe<Scalars['String']['input']>;
  currency?: InputMaybe<CurrencyCode>;
  paymentDate: Scalars['Date']['input'];
  total: Scalars['Float']['input'];
};

export type CreateSavingsFundInput = {
  annualRate?: InputMaybe<Scalars['Float']['input']>;
  currency: CurrencyCode;
  isDefault?: InputMaybe<Scalars['Boolean']['input']>;
  name: Scalars['String']['input'];
  openingBalance: Scalars['Float']['input'];
  openingDate: Scalars['String']['input'];
};

export enum CurrencyCode {
  MXN = 'MXN',
  USD = 'USD'
}

export type ExchangeRate = {
  __typename?: 'ExchangeRate';
  base: CurrencyCode;
  quote: CurrencyCode;
  rate: Scalars['Float']['output'];
  rateDate: Scalars['Date']['output'];
  source: Scalars['String']['output'];
  stale: Scalars['Boolean']['output'];
};

export type Expense = {
  __typename?: 'Expense';
  card?: Maybe<Card>;
  category: CategoryType;
  comment?: Maybe<Scalars['String']['output']>;
  concept: Scalars['String']['output'];
  createdAt?: Maybe<Scalars['String']['output']>;
  currency: CurrencyCode;
  foreignAmount?: Maybe<ForeignAmount>;
  goalAmount?: Maybe<Scalars['String']['output']>;
  goalId?: Maybe<Scalars['ID']['output']>;
  goalRole?: Maybe<GoalRole>;
  id: Scalars['ID']['output'];
  payBefore: Scalars['String']['output'];
  periodId?: Maybe<Scalars['String']['output']>;
  recurrence?: Maybe<ExpenseRecurrence>;
  savingsFundId?: Maybe<Scalars['ID']['output']>;
  subCategory: SubCategory;
  total: Scalars['String']['output'];
  updatedAt?: Maybe<Scalars['Date']['output']>;
  userId?: Maybe<Scalars['String']['output']>;
};

export type ExpenseRecurrence = {
  __typename?: 'ExpenseRecurrence';
  count: Scalars['Int']['output'];
  frequency: FixedExpenseFrequency;
  id: Scalars['ID']['output'];
  plannedTotal?: Maybe<Scalars['String']['output']>;
  position: Scalars['Int']['output'];
};

export type ExpensesBy = {
  __typename?: 'ExpensesBy';
  expenses?: Maybe<Array<Maybe<Expense>>>;
  expensesTotal?: Maybe<Scalars['Float']['output']>;
};

export type ExpensesByCategory = {
  __typename?: 'ExpensesByCategory';
  category: CategoryType;
  subCategories: Array<ExpensesBySubCategory>;
  total: Scalars['String']['output'];
};

export type ExpensesBySubCategory = {
  __typename?: 'ExpensesBySubCategory';
  expenses: Array<Expense>;
  subCategory: SubCategory;
  total: Scalars['String']['output'];
};

export type FilterInput = {
  cardId?: InputMaybe<Scalars['ID']['input']>;
  endDate?: InputMaybe<Scalars['Date']['input']>;
  month?: InputMaybe<Scalars['String']['input']>;
  periodId?: InputMaybe<Scalars['ID']['input']>;
  startDate?: InputMaybe<Scalars['Date']['input']>;
  subCategoryIds?: InputMaybe<Array<Scalars['ID']['input']>>;
  year?: InputMaybe<Scalars['String']['input']>;
};

export enum FixedExpenseFrequency {
  BIWEEKLY = 'Biweekly',
  MONTHLY = 'Monthly'
}

export type ForeignAmount = {
  __typename?: 'ForeignAmount';
  amount: Scalars['String']['output'];
  currency: CurrencyCode;
  fixedRate: Scalars['Boolean']['output'];
  rate: Scalars['Float']['output'];
  rateDate: Scalars['Date']['output'];
  rateSource: Scalars['String']['output'];
};

export type ForeignAmountInput = {
  amount: Scalars['Float']['input'];
  currency: CurrencyCode;
  fixedRate: Scalars['Boolean']['input'];
};

export enum Fortnight {
  FIRST = 'FIRST',
  SECOND = 'SECOND'
}

export type Goal = {
  __typename?: 'Goal';
  currency: CurrencyCode;
  defaultCard?: Maybe<Card>;
  endDate?: Maybe<Scalars['String']['output']>;
  expenses: Array<Expense>;
  fund?: Maybe<SavingsFund>;
  id: Scalars['ID']['output'];
  kind: GoalKind;
  name: Scalars['String']['output'];
  reimbursements: Array<GoalReimbursement>;
  startDate: Scalars['String']['output'];
  targetAmount?: Maybe<Scalars['String']['output']>;
};

export enum GoalKind {
  REIMBURSABLE = 'REIMBURSABLE',
  SAVINGS = 'SAVINGS'
}

export type GoalReimbursement = {
  __typename?: 'GoalReimbursement';
  amount: Scalars['String']['output'];
  comment?: Maybe<Scalars['String']['output']>;
  goalId: Scalars['ID']['output'];
  id: Scalars['ID']['output'];
  receivedOn: Scalars['String']['output'];
};

export enum GoalRole {
  CONTRIBUTION = 'CONTRIBUTION',
  SPENDING = 'SPENDING'
}

export type GroupedExpenses = {
  __typename?: 'GroupedExpenses';
  date: Scalars['String']['output'];
  expenses?: Maybe<Array<Expense>>;
  total: Scalars['String']['output'];
};

export type Income = {
  __typename?: 'Income';
  comment?: Maybe<Scalars['String']['output']>;
  createdAt?: Maybe<Scalars['Date']['output']>;
  currency: CurrencyCode;
  id: Scalars['ID']['output'];
  paymentDate: PaymentDate;
  period?: Maybe<Period>;
  total: Scalars['String']['output'];
  updatedAt?: Maybe<Scalars['Date']['output']>;
  userId: Scalars['String']['output'];
};

export type IncomesGroupedBy = {
  __typename?: 'IncomesGroupedBy';
  incomes: Array<Income>;
  month: Scalars['String']['output'];
  total: Scalars['String']['output'];
  year: Scalars['String']['output'];
};

export type IncomesList = {
  __typename?: 'IncomesList';
  incomes: Array<Income>;
  total: Scalars['Float']['output'];
  totalByMonth: Array<TotalByMonth>;
};

export type IncomesListAndExpenses = {
  __typename?: 'IncomesListAndExpenses';
  expensesTotal?: Maybe<Scalars['String']['output']>;
  groupedExpenses?: Maybe<Array<GroupedExpenses>>;
  incomes?: Maybe<Array<Income>>;
  incomesTotal: Scalars['String']['output'];
  remaining?: Maybe<Scalars['String']['output']>;
};

export type InvestmentDetail = {
  __typename?: 'InvestmentDetail';
  conversion: Scalars['String']['output'];
  financialReturn: Scalars['String']['output'];
  totalOfUdis: Scalars['Float']['output'];
  totalSpent: Scalars['String']['output'];
  udiValue: Scalars['String']['output'];
};

export type InvestmentRecord = {
  __typename?: 'InvestmentRecord';
  amount: Scalars['String']['output'];
  conversion?: Maybe<Scalars['String']['output']>;
  fee?: Maybe<Scalars['Float']['output']>;
  feeConversion?: Maybe<Scalars['String']['output']>;
  id: Scalars['ID']['output'];
  monthlyPremium?: Maybe<Scalars['Float']['output']>;
  purchasedOn: Scalars['String']['output'];
  udiAmount: Scalars['Float']['output'];
  udiValue: Scalars['String']['output'];
  userId: Scalars['ID']['output'];
};

export type InvestmentRecordInput = {
  amount: Scalars['Float']['input'];
  date: Scalars['Date']['input'];
  udiValue?: InputMaybe<Scalars['Float']['input']>;
};

export type LoginResponse = {
  __typename?: 'LoginResponse';
  status: Auth_Status;
};

export type Mutation = {
  __typename?: 'Mutation';
  addGoalReimbursement: GoalReimbursement;
  addSavingsMovement: SavingsMovement;
  archiveCard: Card;
  archiveSavingsFund: SavingsFund;
  closeGoal: Goal;
  confirmBankIncome: BankTransaction;
  confirmBankMatch: BankTransaction;
  confirmBankRefund: BankTransaction;
  connectSimplefin: BankConnection;
  createCard?: Maybe<Card>;
  createCategorySetting: CategorySetting;
  createExpense?: Maybe<Expense>;
  createFixedExpense?: Maybe<Array<Maybe<Expense>>>;
  createGoal: Goal;
  createIncome: Income;
  createInvestmentRecord: InvestmentRecord;
  createSavingsFund: SavingsFund;
  createSplitExpense: Array<Expense>;
  deleteCard: Scalars['Boolean']['output'];
  deleteCardPayment: Scalars['Boolean']['output'];
  deleteCategorySetting: CategorySetting;
  deleteExpense: Scalars['Boolean']['output'];
  deleteGoal: Scalars['Boolean']['output'];
  deleteGoalReimbursement: Scalars['Boolean']['output'];
  deleteIncomeById: Scalars['Boolean']['output'];
  deleteRecurringExpense: Scalars['Int']['output'];
  deleteSavingsFund: Scalars['Boolean']['output'];
  deleteSavingsMovement: Scalars['Boolean']['output'];
  disconnectBank: Scalars['Boolean']['output'];
  dismissBankMatch: BankTransaction;
  ignoreBankTransaction: BankTransaction;
  reconcileSavingsFund?: Maybe<SavingsMovement>;
  recordCardPayment: CardPayment;
  restoreBankTransaction: BankTransaction;
  setCardCreditSettings: Card;
  syncBankIfStale: BankSyncResult;
  syncBankNow: BankSyncResult;
  transferSavings: Array<SavingsMovement>;
  unarchiveCard: Card;
  unarchiveSavingsFund: SavingsFund;
  unlinkBankTransaction: BankTransaction;
  updateBankAccount: BankAccount;
  updateBankImportStart: BankConnection;
  updateCard: Card;
  updateCardPayment: CardPayment;
  updateCategoryAllocation: CategorySetting;
  updateCategorySetting: CategorySettings;
  updateExpense: Expense;
  updateGoal: Goal;
  updateGoalReimbursement: GoalReimbursement;
  updateIncome?: Maybe<Income>;
  updateRecurrence: RecurringSeries;
  updateRecurringExpense: Array<Expense>;
  updateSavingsFund: SavingsFund;
  updateSavingsMovement: SavingsMovement;
  updateUserSettings: UserSettings;
};


export type MutationAddGoalReimbursementArgs = {
  input: AddGoalReimbursementInput;
};


export type MutationAddSavingsMovementArgs = {
  input: AddSavingsMovementInput;
};


export type MutationArchiveCardArgs = {
  id: Scalars['ID']['input'];
};


export type MutationArchiveSavingsFundArgs = {
  id: Scalars['ID']['input'];
};


export type MutationCloseGoalArgs = {
  input: CloseGoalInput;
};


export type MutationConfirmBankIncomeArgs = {
  bankTransactionId: Scalars['ID']['input'];
  convertedTotal?: InputMaybe<Scalars['Float']['input']>;
  mode: BankIncomeMode;
};


export type MutationConfirmBankMatchArgs = {
  bankTransactionId: Scalars['ID']['input'];
  cardPaymentId?: InputMaybe<Scalars['ID']['input']>;
  expenseId?: InputMaybe<Scalars['ID']['input']>;
};


export type MutationConfirmBankRefundArgs = {
  bankTransactionId: Scalars['ID']['input'];
  expenseId: Scalars['ID']['input'];
};


export type MutationConnectSimplefinArgs = {
  importStartDate: Scalars['String']['input'];
  setupToken: Scalars['String']['input'];
};


export type MutationCreateCardArgs = {
  input?: InputMaybe<CreateCardInput>;
};


export type MutationCreateCategorySettingArgs = {
  input: CreateCategorySettingInput;
};


export type MutationCreateExpenseArgs = {
  input: CreateExpenseInput;
};


export type MutationCreateFixedExpenseArgs = {
  input?: InputMaybe<CreateFixedExpenseInput>;
};


export type MutationCreateGoalArgs = {
  input: CreateGoalInput;
};


export type MutationCreateIncomeArgs = {
  input: CreateIncomeInput;
};


export type MutationCreateInvestmentRecordArgs = {
  input?: InputMaybe<InvestmentRecordInput>;
};


export type MutationCreateSavingsFundArgs = {
  input: CreateSavingsFundInput;
};


export type MutationCreateSplitExpenseArgs = {
  input: CreateExpenseInput;
  reimbursable: ReimbursableShareInput;
};


export type MutationDeleteCardArgs = {
  id: Scalars['ID']['input'];
};


export type MutationDeleteCardPaymentArgs = {
  id: Scalars['ID']['input'];
};


export type MutationDeleteCategorySettingArgs = {
  categoryId: Scalars['ID']['input'];
};


export type MutationDeleteExpenseArgs = {
  id: Scalars['ID']['input'];
};


export type MutationDeleteGoalArgs = {
  id: Scalars['ID']['input'];
};


export type MutationDeleteGoalReimbursementArgs = {
  id: Scalars['ID']['input'];
};


export type MutationDeleteIncomeByIdArgs = {
  id: Scalars['ID']['input'];
};


export type MutationDeleteRecurringExpenseArgs = {
  id: Scalars['ID']['input'];
  scope: RecurrenceScope;
};


export type MutationDeleteSavingsFundArgs = {
  id: Scalars['ID']['input'];
};


export type MutationDeleteSavingsMovementArgs = {
  id: Scalars['ID']['input'];
};


export type MutationDisconnectBankArgs = {
  deleteUnreviewed: Scalars['Boolean']['input'];
};


export type MutationDismissBankMatchArgs = {
  bankTransactionId: Scalars['ID']['input'];
};


export type MutationIgnoreBankTransactionArgs = {
  bankTransactionId: Scalars['ID']['input'];
};


export type MutationReconcileSavingsFundArgs = {
  input: ReconcileSavingsFundInput;
};


export type MutationRecordCardPaymentArgs = {
  input: RecordCardPaymentInput;
};


export type MutationRestoreBankTransactionArgs = {
  bankTransactionId: Scalars['ID']['input'];
};


export type MutationSetCardCreditSettingsArgs = {
  cardId: Scalars['ID']['input'];
  input?: InputMaybe<CardCreditSettingsInput>;
};


export type MutationTransferSavingsArgs = {
  input: TransferSavingsInput;
};


export type MutationUnarchiveCardArgs = {
  id: Scalars['ID']['input'];
};


export type MutationUnarchiveSavingsFundArgs = {
  id: Scalars['ID']['input'];
};


export type MutationUnlinkBankTransactionArgs = {
  bankTransactionId: Scalars['ID']['input'];
};


export type MutationUpdateBankAccountArgs = {
  input: UpdateBankAccountInput;
};


export type MutationUpdateBankImportStartArgs = {
  importStartDate: Scalars['String']['input'];
};


export type MutationUpdateCardArgs = {
  input?: InputMaybe<UpdateCardInput>;
};


export type MutationUpdateCardPaymentArgs = {
  input: UpdateCardPaymentInput;
};


export type MutationUpdateCategoryAllocationArgs = {
  input?: InputMaybe<UpdateCategoryAllocationInput>;
};


export type MutationUpdateCategorySettingArgs = {
  input: UpdateCategorySettingInput;
};


export type MutationUpdateExpenseArgs = {
  input: UpdateExpenseInput;
};


export type MutationUpdateGoalArgs = {
  input: UpdateGoalInput;
};


export type MutationUpdateGoalReimbursementArgs = {
  input: UpdateGoalReimbursementInput;
};


export type MutationUpdateIncomeArgs = {
  input?: InputMaybe<UpdateIncomeInput>;
};


export type MutationUpdateRecurrenceArgs = {
  input: UpdateRecurrenceInput;
};


export type MutationUpdateRecurringExpenseArgs = {
  input: UpdateExpenseInput;
  scope: RecurrenceScope;
};


export type MutationUpdateSavingsFundArgs = {
  input: UpdateSavingsFundInput;
};


export type MutationUpdateSavingsMovementArgs = {
  input: UpdateSavingsMovementInput;
};


export type MutationUpdateUserSettingsArgs = {
  input: UpdateUserSettingsInput;
};

export type PaymentDate = {
  __typename?: 'PaymentDate';
  date: Scalars['String']['output'];
  fortnight: Fortnight;
};

export type Period = {
  __typename?: 'Period';
  createdAt?: Maybe<Scalars['String']['output']>;
  endDate: Scalars['String']['output'];
  id: Scalars['ID']['output'];
  startDate: Scalars['String']['output'];
  updatedAt?: Maybe<Scalars['String']['output']>;
  userId: Scalars['String']['output'];
};

export type Query = {
  __typename?: 'Query';
  allExpenses?: Maybe<Array<Maybe<Expense>>>;
  allInvestmentRecords?: Maybe<Array<InvestmentRecord>>;
  bankConnection?: Maybe<BankConnection>;
  bankInbox: Array<BankTransaction>;
  bankInboxCount: Scalars['Int']['output'];
  bankTransaction: BankTransaction;
  cardBalances: CardBalances;
  cardById?: Maybe<Card>;
  cardList?: Maybe<Array<Maybe<Card>>>;
  cardPayments: Array<CardPayment>;
  categoryAllocation?: Maybe<CategoryAllocation>;
  categoryList?: Maybe<Array<Categories>>;
  categorySettings?: Maybe<CategorySettings>;
  categorySuggestion?: Maybe<CategorySuggestion>;
  exchangeRates: Array<ExchangeRate>;
  expenseById?: Maybe<Expense>;
  expensesByCategory: Array<ExpensesByCategory>;
  goal?: Maybe<Goal>;
  goals: Array<Goal>;
  incomeById?: Maybe<Income>;
  incomesGroupedBy?: Maybe<Array<IncomesGroupedBy>>;
  incomesList?: Maybe<IncomesList>;
  incomesWithExpenses: IncomesListAndExpenses;
  investmentDetails: InvestmentDetail;
  latestExchangeRate: ExchangeRate;
  login: LoginResponse;
  period?: Maybe<Period>;
  periodsList?: Maybe<Array<Period>>;
  recurringSeries?: Maybe<RecurringSeries>;
  savingsFunds: Array<SavingsFund>;
  savingsLedger: SavingsLedger;
  udiValue: UdiValue;
  userSettings: UserSettings;
};


export type QueryBankInboxArgs = {
  kind?: InputMaybe<BankInboxKind>;
  periodId?: InputMaybe<Scalars['ID']['input']>;
  status?: InputMaybe<BankTransactionStatus>;
};


export type QueryBankTransactionArgs = {
  id: Scalars['ID']['input'];
};


export type QueryCardBalancesArgs = {
  periodId?: InputMaybe<Scalars['ID']['input']>;
  today: Scalars['String']['input'];
};


export type QueryCardByIdArgs = {
  cardId: Scalars['ID']['input'];
};


export type QueryCardListArgs = {
  includeArchived?: InputMaybe<Scalars['Boolean']['input']>;
};


export type QueryCardPaymentsArgs = {
  cardId: Scalars['ID']['input'];
};


export type QueryCategoryAllocationArgs = {
  input: CategoryAllocationInput;
};


export type QueryCategorySuggestionArgs = {
  concept: Scalars['String']['input'];
};


export type QueryExchangeRatesArgs = {
  base: CurrencyCode;
  endDate: Scalars['Date']['input'];
  quote: CurrencyCode;
  startDate: Scalars['Date']['input'];
};


export type QueryExpenseByIdArgs = {
  id: Scalars['ID']['input'];
};


export type QueryExpensesByCategoryArgs = {
  input: FilterInput;
};


export type QueryGoalArgs = {
  id: Scalars['ID']['input'];
};


export type QueryIncomeByIdArgs = {
  incomeId: Scalars['ID']['input'];
};


export type QueryIncomesWithExpensesArgs = {
  input: FilterInput;
};


export type QueryLatestExchangeRateArgs = {
  base: CurrencyCode;
  quote: CurrencyCode;
};


export type QueryPeriodArgs = {
  input: FilterInput;
};


export type QueryRecurringSeriesArgs = {
  id: Scalars['ID']['input'];
};


export type QuerySavingsFundsArgs = {
  includeArchived?: InputMaybe<Scalars['Boolean']['input']>;
};


export type QuerySavingsLedgerArgs = {
  fundId: Scalars['ID']['input'];
};

export type ReconcileSavingsFundInput = {
  actualBalance: Scalars['Float']['input'];
  comment?: InputMaybe<Scalars['String']['input']>;
  date?: InputMaybe<Scalars['String']['input']>;
  fundId: Scalars['ID']['input'];
  kind: SavingsMovementKind;
};

export type RecordCardPaymentInput = {
  amount: Scalars['Float']['input'];
  bankTransactionId?: InputMaybe<Scalars['ID']['input']>;
  cardId: Scalars['ID']['input'];
  comment?: InputMaybe<Scalars['String']['input']>;
  paidOn: Scalars['String']['input'];
  periodId?: InputMaybe<Scalars['ID']['input']>;
};

export enum RecurrenceScope {
  ALL = 'ALL',
  FOLLOWING = 'FOLLOWING',
  THIS = 'THIS'
}

export type RecurringSeries = {
  __typename?: 'RecurringSeries';
  expenses: Array<Expense>;
  frequency: FixedExpenseFrequency;
  id: Scalars['ID']['output'];
};

export type ReimbursableShareInput = {
  amount: Scalars['Float']['input'];
  goalId: Scalars['ID']['input'];
};

export enum SavingsDirection {
  IN = 'IN',
  OUT = 'OUT'
}

export type SavingsFund = {
  __typename?: 'SavingsFund';
  annualRate?: Maybe<Scalars['Float']['output']>;
  archived: Scalars['Boolean']['output'];
  currency: CurrencyCode;
  id: Scalars['ID']['output'];
  isDefault: Scalars['Boolean']['output'];
  name: Scalars['String']['output'];
  openingBalance?: Maybe<Scalars['String']['output']>;
  openingDate?: Maybe<Scalars['String']['output']>;
  summary?: Maybe<SavingsFundSummary>;
};

export type SavingsFundSummary = {
  __typename?: 'SavingsFundSummary';
  balance: Scalars['String']['output'];
  pendingRateCount: Scalars['Int']['output'];
  scheduled: Scalars['String']['output'];
};

export type SavingsLedger = {
  __typename?: 'SavingsLedger';
  fund: SavingsFund;
  movements: Array<SavingsMovement>;
};

export type SavingsMovement = {
  __typename?: 'SavingsMovement';
  amount?: Maybe<Scalars['String']['output']>;
  auto: Scalars['Boolean']['output'];
  comment?: Maybe<Scalars['String']['output']>;
  concept?: Maybe<Scalars['String']['output']>;
  counterpartFundId?: Maybe<Scalars['ID']['output']>;
  date: Scalars['String']['output'];
  direction: SavingsDirection;
  editable: Scalars['Boolean']['output'];
  exchangeRate?: Maybe<Scalars['Float']['output']>;
  expenseId?: Maybe<Scalars['ID']['output']>;
  fundId: Scalars['ID']['output'];
  goalId?: Maybe<Scalars['ID']['output']>;
  goalName?: Maybe<Scalars['String']['output']>;
  id: Scalars['ID']['output'];
  scheduled: Scalars['Boolean']['output'];
  source: SavingsMovementSource;
  transferId?: Maybe<Scalars['ID']['output']>;
};

export enum SavingsMovementKind {
  ADJUSTMENT = 'ADJUSTMENT',
  DEPOSIT = 'DEPOSIT',
  INTEREST = 'INTEREST',
  WITHDRAWAL = 'WITHDRAWAL'
}

export enum SavingsMovementSource {
  ADJUSTMENT = 'ADJUSTMENT',
  DEPOSIT = 'DEPOSIT',
  GOAL_CONTRIBUTION = 'GOAL_CONTRIBUTION',
  GOAL_SPENDING = 'GOAL_SPENDING',
  INTEREST = 'INTEREST',
  REIMBURSEMENT = 'REIMBURSEMENT',
  SAVINGS_EXPENSE = 'SAVINGS_EXPENSE',
  TRANSFER = 'TRANSFER',
  WITHDRAWAL = 'WITHDRAWAL'
}

export enum SeriesAmountMode {
  PER_OCCURRENCE = 'PER_OCCURRENCE',
  TOTAL = 'TOTAL'
}

export type SubCategory = {
  __typename?: 'SubCategory';
  icon?: Maybe<Scalars['String']['output']>;
  id: Scalars['ID']['output'];
  isSystem: Scalars['Boolean']['output'];
  key?: Maybe<Scalars['String']['output']>;
  name: Scalars['String']['output'];
  userId?: Maybe<Scalars['ID']['output']>;
};

export type Total = {
  date: Scalars['String']['output'];
  month: Scalars['String']['output'];
  total: Scalars['Float']['output'];
  year: Scalars['String']['output'];
};

export type TotalByCardId = {
  __typename?: 'TotalByCardId';
  totalByFortnight?: Maybe<Array<Maybe<TotalByFortnight>>>;
  totalByMonth?: Maybe<Array<Maybe<TotalByMonth>>>;
};

export type TotalByFortnight = Total & {
  __typename?: 'TotalByFortnight';
  date: Scalars['String']['output'];
  fortnight: Fortnight;
  month: Scalars['String']['output'];
  total: Scalars['Float']['output'];
  year: Scalars['String']['output'];
};

export type TotalByMonth = Total & {
  __typename?: 'TotalByMonth';
  date: Scalars['String']['output'];
  month: Scalars['String']['output'];
  total: Scalars['Float']['output'];
  year: Scalars['String']['output'];
};

export type TransferSavingsInput = {
  amount: Scalars['Float']['input'];
  comment?: InputMaybe<Scalars['String']['input']>;
  date: Scalars['String']['input'];
  fromFundId: Scalars['ID']['input'];
  toAmount?: InputMaybe<Scalars['Float']['input']>;
  toFundId: Scalars['ID']['input'];
};

export type UdiValue = {
  __typename?: 'UdiValue';
  amount?: Maybe<Scalars['String']['output']>;
  date?: Maybe<Scalars['String']['output']>;
};

export type UpdateBankAccountInput = {
  accountId: Scalars['ID']['input'];
  cardId?: InputMaybe<Scalars['ID']['input']>;
  importEnabled: Scalars['Boolean']['input'];
};

export type UpdateCardInput = {
  alias?: InputMaybe<Scalars['String']['input']>;
  bank: Scalars['String']['input'];
  currency?: InputMaybe<CurrencyCode>;
  id: Scalars['ID']['input'];
  isDebit?: InputMaybe<Scalars['Boolean']['input']>;
  isDigital?: InputMaybe<Scalars['Boolean']['input']>;
};

export type UpdateCardPaymentInput = {
  amount: Scalars['Float']['input'];
  comment?: InputMaybe<Scalars['String']['input']>;
  id: Scalars['ID']['input'];
  paidOn: Scalars['String']['input'];
};

export type UpdateCategoryAllocationInput = {
  id: Scalars['ID']['input'];
  incomeId: Scalars['ID']['input'];
  percentage: Scalars['Float']['input'];
};

export type UpdateCategorySettingInput = {
  id: Scalars['ID']['input'];
  percentage: Scalars['Float']['input'];
};

export type UpdateExpenseInput = {
  cardId?: InputMaybe<Scalars['ID']['input']>;
  comment?: InputMaybe<Scalars['String']['input']>;
  concept: Scalars['String']['input'];
  foreignAmount?: InputMaybe<ForeignAmountInput>;
  goalId?: InputMaybe<Scalars['ID']['input']>;
  goalRole?: InputMaybe<GoalRole>;
  id: Scalars['ID']['input'];
  payBefore: Scalars['Date']['input'];
  savingsFundId?: InputMaybe<Scalars['ID']['input']>;
  subCategoryId: Scalars['String']['input'];
  total: Scalars['Float']['input'];
};

export type UpdateGoalInput = {
  currency?: InputMaybe<CurrencyCode>;
  defaultCardId?: InputMaybe<Scalars['ID']['input']>;
  endDate?: InputMaybe<Scalars['String']['input']>;
  fundId?: InputMaybe<Scalars['ID']['input']>;
  id: Scalars['ID']['input'];
  name: Scalars['String']['input'];
  startDate: Scalars['String']['input'];
  targetAmount?: InputMaybe<Scalars['Float']['input']>;
};

export type UpdateGoalReimbursementInput = {
  amount: Scalars['Float']['input'];
  comment?: InputMaybe<Scalars['String']['input']>;
  id: Scalars['ID']['input'];
  receivedOn: Scalars['String']['input'];
};

export type UpdateIncomeInput = {
  comment?: InputMaybe<Scalars['String']['input']>;
  currency?: InputMaybe<CurrencyCode>;
  incomeId: Scalars['ID']['input'];
  paymentDate: Scalars['Date']['input'];
  total: Scalars['Float']['input'];
};

export type UpdateRecurrenceInput = {
  count?: InputMaybe<Scalars['Int']['input']>;
  frequency?: InputMaybe<FixedExpenseFrequency>;
  id: Scalars['ID']['input'];
};

export type UpdateSavingsFundInput = {
  annualRate?: InputMaybe<Scalars['Float']['input']>;
  id: Scalars['ID']['input'];
  isDefault?: InputMaybe<Scalars['Boolean']['input']>;
  name?: InputMaybe<Scalars['String']['input']>;
  openingBalance?: InputMaybe<Scalars['Float']['input']>;
  openingDate?: InputMaybe<Scalars['String']['input']>;
};

export type UpdateSavingsMovementInput = {
  amount: Scalars['Float']['input'];
  comment?: InputMaybe<Scalars['String']['input']>;
  date: Scalars['String']['input'];
  direction?: InputMaybe<SavingsDirection>;
  id: Scalars['ID']['input'];
};

export type UpdateUserSettingsInput = {
  defaultCurrency: CurrencyCode;
};

export type UserSettings = {
  __typename?: 'UserSettings';
  defaultCurrency: CurrencyCode;
};

export type EndDate = {
  day?: InputMaybe<Scalars['Int']['input']>;
  month?: InputMaybe<Scalars['Int']['input']>;
  year?: InputMaybe<Scalars['Int']['input']>;
};

export type InitialDate = {
  day?: InputMaybe<Scalars['Int']['input']>;
  month?: InputMaybe<Scalars['Int']['input']>;
  year?: InputMaybe<Scalars['Int']['input']>;
};

export type WithIndex<TObject> = TObject & Record<string, any>;
export type ResolversObject<TObject> = WithIndex<TObject>;

export type ResolverTypeWrapper<T> = Promise<T> | T;


export type ResolverWithResolve<TResult, TParent, TContext, TArgs> = {
  resolve: ResolverFn<TResult, TParent, TContext, TArgs>;
};
export type Resolver<TResult, TParent = Record<PropertyKey, never>, TContext = Record<PropertyKey, never>, TArgs = Record<PropertyKey, never>> = ResolverFn<TResult, TParent, TContext, TArgs> | ResolverWithResolve<TResult, TParent, TContext, TArgs>;

export type ResolverFn<TResult, TParent, TContext, TArgs> = (
  parent: TParent,
  args: TArgs,
  context: TContext,
  info: GraphQLResolveInfo
) => Promise<TResult> | TResult;

export type SubscriptionSubscribeFn<TResult, TParent, TContext, TArgs> = (
  parent: TParent,
  args: TArgs,
  context: TContext,
  info: GraphQLResolveInfo
) => AsyncIterable<TResult> | Promise<AsyncIterable<TResult>>;

export type SubscriptionResolveFn<TResult, TParent, TContext, TArgs> = (
  parent: TParent,
  args: TArgs,
  context: TContext,
  info: GraphQLResolveInfo
) => TResult | Promise<TResult>;

export interface SubscriptionSubscriberObject<TResult, TKey extends string, TParent, TContext, TArgs> {
  subscribe: SubscriptionSubscribeFn<{ [key in TKey]: TResult }, TParent, TContext, TArgs>;
  resolve?: SubscriptionResolveFn<TResult, { [key in TKey]: TResult }, TContext, TArgs>;
}

export interface SubscriptionResolverObject<TResult, TParent, TContext, TArgs> {
  subscribe: SubscriptionSubscribeFn<any, TParent, TContext, TArgs>;
  resolve: SubscriptionResolveFn<TResult, any, TContext, TArgs>;
}

export type SubscriptionObject<TResult, TKey extends string, TParent, TContext, TArgs> =
  | SubscriptionSubscriberObject<TResult, TKey, TParent, TContext, TArgs>
  | SubscriptionResolverObject<TResult, TParent, TContext, TArgs>;

export type SubscriptionResolver<TResult, TKey extends string, TParent = Record<PropertyKey, never>, TContext = Record<PropertyKey, never>, TArgs = Record<PropertyKey, never>> =
  | ((...args: any[]) => SubscriptionObject<TResult, TKey, TParent, TContext, TArgs>)
  | SubscriptionObject<TResult, TKey, TParent, TContext, TArgs>;

export type TypeResolveFn<TTypes, TParent = Record<PropertyKey, never>, TContext = Record<PropertyKey, never>> = (
  parent: TParent,
  context: TContext,
  info: GraphQLResolveInfo
) => Maybe<TTypes> | Promise<Maybe<TTypes>>;

export type IsTypeOfResolverFn<T = Record<PropertyKey, never>, TContext = Record<PropertyKey, never>> = (obj: T, context: TContext, info: GraphQLResolveInfo) => boolean | Promise<boolean>;

export type NextResolverFn<T> = () => Promise<T>;

export type DirectiveResolverFn<TResult = Record<PropertyKey, never>, TParent = Record<PropertyKey, never>, TContext = Record<PropertyKey, never>, TArgs = Record<PropertyKey, never>> = (
  next: NextResolverFn<TResult>,
  parent: TParent,
  args: TArgs,
  context: TContext,
  info: GraphQLResolveInfo
) => TResult | Promise<TResult>;




/** Mapping of interface types */
export type ResolversInterfaceTypes<_RefType extends Record<string, unknown>> = ResolversObject<{
  Total:
    | ( TotalByFortnight )
    | ( TotalByMonth )
  ;
}>;

/** Mapping between all available schema types and the resolvers types */
export type ResolversTypes = ResolversObject<{
  AUTH_STATUS: Auth_Status;
  AddGoalReimbursementInput: AddGoalReimbursementInput;
  AddSavingsMovementInput: AddSavingsMovementInput;
  AllExpensesByDateRangeInput: AllExpensesByDateRangeInput;
  BankAccount: ResolverTypeWrapper<BankAccount>;
  BankConnection: ResolverTypeWrapper<BankConnection>;
  BankConnectionStatus: BankConnectionStatus;
  BankInboxKind: BankInboxKind;
  BankIncomeMode: BankIncomeMode;
  BankSuggestedKind: BankSuggestedKind;
  BankSyncResult: ResolverTypeWrapper<BankSyncResult>;
  BankTransaction: ResolverTypeWrapper<BankTransaction>;
  BankTransactionStatus: BankTransactionStatus;
  Boolean: ResolverTypeWrapper<Scalars['Boolean']['output']>;
  Card: ResolverTypeWrapper<Card>;
  CardBalance: ResolverTypeWrapper<CardBalance>;
  CardBalanceTotal: ResolverTypeWrapper<CardBalanceTotal>;
  CardBalances: ResolverTypeWrapper<CardBalances>;
  CardCreditSettings: ResolverTypeWrapper<CardCreditSettings>;
  CardCreditSettingsInput: CardCreditSettingsInput;
  CardPayment: ResolverTypeWrapper<CardPayment>;
  CardPaymentMode: CardPaymentMode;
  CardPeriod: ResolverTypeWrapper<CardPeriod>;
  CardStatement: ResolverTypeWrapper<CardStatement>;
  Categories: ResolverTypeWrapper<Categories>;
  Category: Category;
  CategoryAllocation: ResolverTypeWrapper<CategoryAllocation>;
  CategoryAllocationInput: CategoryAllocationInput;
  CategorySetting: ResolverTypeWrapper<CategorySetting>;
  CategorySettings: ResolverTypeWrapper<CategorySettings>;
  CategorySuggestion: ResolverTypeWrapper<CategorySuggestion>;
  CategorySum: ResolverTypeWrapper<CategorySum>;
  CategoryType: ResolverTypeWrapper<CategoryType>;
  CloseGoalInput: CloseGoalInput;
  CreateCardInput: CreateCardInput;
  CreateCategorySettingInput: CreateCategorySettingInput;
  CreateExpenseInput: CreateExpenseInput;
  CreateFixedExpenseInput: CreateFixedExpenseInput;
  CreateGoalInput: CreateGoalInput;
  CreateIncomeInput: CreateIncomeInput;
  CreateSavingsFundInput: CreateSavingsFundInput;
  CurrencyCode: CurrencyCode;
  Date: ResolverTypeWrapper<Scalars['Date']['output']>;
  ExchangeRate: ResolverTypeWrapper<ExchangeRate>;
  Expense: ResolverTypeWrapper<Expense>;
  ExpenseRecurrence: ResolverTypeWrapper<ExpenseRecurrence>;
  ExpensesBy: ResolverTypeWrapper<ExpensesBy>;
  ExpensesByCategory: ResolverTypeWrapper<ExpensesByCategory>;
  ExpensesBySubCategory: ResolverTypeWrapper<ExpensesBySubCategory>;
  FilterInput: FilterInput;
  FixedExpenseFrequency: FixedExpenseFrequency;
  Float: ResolverTypeWrapper<Scalars['Float']['output']>;
  ForeignAmount: ResolverTypeWrapper<ForeignAmount>;
  ForeignAmountInput: ForeignAmountInput;
  Fortnight: Fortnight;
  Goal: ResolverTypeWrapper<Goal>;
  GoalKind: GoalKind;
  GoalReimbursement: ResolverTypeWrapper<GoalReimbursement>;
  GoalRole: GoalRole;
  GroupedExpenses: ResolverTypeWrapper<GroupedExpenses>;
  ID: ResolverTypeWrapper<Scalars['ID']['output']>;
  Income: ResolverTypeWrapper<Income>;
  IncomesGroupedBy: ResolverTypeWrapper<IncomesGroupedBy>;
  IncomesList: ResolverTypeWrapper<IncomesList>;
  IncomesListAndExpenses: ResolverTypeWrapper<IncomesListAndExpenses>;
  Int: ResolverTypeWrapper<Scalars['Int']['output']>;
  InvestmentDetail: ResolverTypeWrapper<InvestmentDetail>;
  InvestmentRecord: ResolverTypeWrapper<InvestmentRecord>;
  InvestmentRecordInput: InvestmentRecordInput;
  LoginResponse: ResolverTypeWrapper<LoginResponse>;
  Mutation: ResolverTypeWrapper<Record<PropertyKey, never>>;
  PaymentDate: ResolverTypeWrapper<PaymentDate>;
  Period: ResolverTypeWrapper<Period>;
  Query: ResolverTypeWrapper<Record<PropertyKey, never>>;
  ReconcileSavingsFundInput: ReconcileSavingsFundInput;
  RecordCardPaymentInput: RecordCardPaymentInput;
  RecurrenceScope: RecurrenceScope;
  RecurringSeries: ResolverTypeWrapper<RecurringSeries>;
  ReimbursableShareInput: ReimbursableShareInput;
  SavingsDirection: SavingsDirection;
  SavingsFund: ResolverTypeWrapper<SavingsFund>;
  SavingsFundSummary: ResolverTypeWrapper<SavingsFundSummary>;
  SavingsLedger: ResolverTypeWrapper<SavingsLedger>;
  SavingsMovement: ResolverTypeWrapper<SavingsMovement>;
  SavingsMovementKind: SavingsMovementKind;
  SavingsMovementSource: SavingsMovementSource;
  SeriesAmountMode: SeriesAmountMode;
  String: ResolverTypeWrapper<Scalars['String']['output']>;
  SubCategory: ResolverTypeWrapper<SubCategory>;
  Total: ResolverTypeWrapper<ResolversInterfaceTypes<ResolversTypes>['Total']>;
  TotalByCardId: ResolverTypeWrapper<TotalByCardId>;
  TotalByFortnight: ResolverTypeWrapper<TotalByFortnight>;
  TotalByMonth: ResolverTypeWrapper<TotalByMonth>;
  TransferSavingsInput: TransferSavingsInput;
  UdiValue: ResolverTypeWrapper<UdiValue>;
  UpdateBankAccountInput: UpdateBankAccountInput;
  UpdateCardInput: UpdateCardInput;
  UpdateCardPaymentInput: UpdateCardPaymentInput;
  UpdateCategoryAllocationInput: UpdateCategoryAllocationInput;
  UpdateCategorySettingInput: UpdateCategorySettingInput;
  UpdateExpenseInput: UpdateExpenseInput;
  UpdateGoalInput: UpdateGoalInput;
  UpdateGoalReimbursementInput: UpdateGoalReimbursementInput;
  UpdateIncomeInput: UpdateIncomeInput;
  UpdateRecurrenceInput: UpdateRecurrenceInput;
  UpdateSavingsFundInput: UpdateSavingsFundInput;
  UpdateSavingsMovementInput: UpdateSavingsMovementInput;
  UpdateUserSettingsInput: UpdateUserSettingsInput;
  UserSettings: ResolverTypeWrapper<UserSettings>;
  endDate: EndDate;
  initialDate: InitialDate;
}>;

/** Mapping between all available schema types and the resolvers parents */
export type ResolversParentTypes = ResolversObject<{
  AddGoalReimbursementInput: AddGoalReimbursementInput;
  AddSavingsMovementInput: AddSavingsMovementInput;
  AllExpensesByDateRangeInput: AllExpensesByDateRangeInput;
  BankAccount: BankAccount;
  BankConnection: BankConnection;
  BankSyncResult: BankSyncResult;
  BankTransaction: BankTransaction;
  Boolean: Scalars['Boolean']['output'];
  Card: Card;
  CardBalance: CardBalance;
  CardBalanceTotal: CardBalanceTotal;
  CardBalances: CardBalances;
  CardCreditSettings: CardCreditSettings;
  CardCreditSettingsInput: CardCreditSettingsInput;
  CardPayment: CardPayment;
  CardPeriod: CardPeriod;
  CardStatement: CardStatement;
  Categories: Categories;
  CategoryAllocation: CategoryAllocation;
  CategoryAllocationInput: CategoryAllocationInput;
  CategorySetting: CategorySetting;
  CategorySettings: CategorySettings;
  CategorySuggestion: CategorySuggestion;
  CategorySum: CategorySum;
  CategoryType: CategoryType;
  CloseGoalInput: CloseGoalInput;
  CreateCardInput: CreateCardInput;
  CreateCategorySettingInput: CreateCategorySettingInput;
  CreateExpenseInput: CreateExpenseInput;
  CreateFixedExpenseInput: CreateFixedExpenseInput;
  CreateGoalInput: CreateGoalInput;
  CreateIncomeInput: CreateIncomeInput;
  CreateSavingsFundInput: CreateSavingsFundInput;
  Date: Scalars['Date']['output'];
  ExchangeRate: ExchangeRate;
  Expense: Expense;
  ExpenseRecurrence: ExpenseRecurrence;
  ExpensesBy: ExpensesBy;
  ExpensesByCategory: ExpensesByCategory;
  ExpensesBySubCategory: ExpensesBySubCategory;
  FilterInput: FilterInput;
  Float: Scalars['Float']['output'];
  ForeignAmount: ForeignAmount;
  ForeignAmountInput: ForeignAmountInput;
  Goal: Goal;
  GoalReimbursement: GoalReimbursement;
  GroupedExpenses: GroupedExpenses;
  ID: Scalars['ID']['output'];
  Income: Income;
  IncomesGroupedBy: IncomesGroupedBy;
  IncomesList: IncomesList;
  IncomesListAndExpenses: IncomesListAndExpenses;
  Int: Scalars['Int']['output'];
  InvestmentDetail: InvestmentDetail;
  InvestmentRecord: InvestmentRecord;
  InvestmentRecordInput: InvestmentRecordInput;
  LoginResponse: LoginResponse;
  Mutation: Record<PropertyKey, never>;
  PaymentDate: PaymentDate;
  Period: Period;
  Query: Record<PropertyKey, never>;
  ReconcileSavingsFundInput: ReconcileSavingsFundInput;
  RecordCardPaymentInput: RecordCardPaymentInput;
  RecurringSeries: RecurringSeries;
  ReimbursableShareInput: ReimbursableShareInput;
  SavingsFund: SavingsFund;
  SavingsFundSummary: SavingsFundSummary;
  SavingsLedger: SavingsLedger;
  SavingsMovement: SavingsMovement;
  String: Scalars['String']['output'];
  SubCategory: SubCategory;
  Total: ResolversInterfaceTypes<ResolversParentTypes>['Total'];
  TotalByCardId: TotalByCardId;
  TotalByFortnight: TotalByFortnight;
  TotalByMonth: TotalByMonth;
  TransferSavingsInput: TransferSavingsInput;
  UdiValue: UdiValue;
  UpdateBankAccountInput: UpdateBankAccountInput;
  UpdateCardInput: UpdateCardInput;
  UpdateCardPaymentInput: UpdateCardPaymentInput;
  UpdateCategoryAllocationInput: UpdateCategoryAllocationInput;
  UpdateCategorySettingInput: UpdateCategorySettingInput;
  UpdateExpenseInput: UpdateExpenseInput;
  UpdateGoalInput: UpdateGoalInput;
  UpdateGoalReimbursementInput: UpdateGoalReimbursementInput;
  UpdateIncomeInput: UpdateIncomeInput;
  UpdateRecurrenceInput: UpdateRecurrenceInput;
  UpdateSavingsFundInput: UpdateSavingsFundInput;
  UpdateSavingsMovementInput: UpdateSavingsMovementInput;
  UpdateUserSettingsInput: UpdateUserSettingsInput;
  UserSettings: UserSettings;
  endDate: EndDate;
  initialDate: InitialDate;
}>;

export type BankAccountResolvers<ContextType = Context, ParentType extends ResolversParentTypes['BankAccount'] = ResolversParentTypes['BankAccount']> = ResolversObject<{
  balance?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  balanceAt?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  cardId?: Resolver<Maybe<ResolversTypes['ID']>, ParentType, ContextType>;
  currency?: Resolver<ResolversTypes['CurrencyCode'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  importEnabled?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  name?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
}>;

export type BankConnectionResolvers<ContextType = Context, ParentType extends ResolversParentTypes['BankConnection'] = ResolversParentTypes['BankConnection']> = ResolversObject<{
  accounts?: Resolver<Array<ResolversTypes['BankAccount']>, ParentType, ContextType>;
  historyDeliveredFrom?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  importStartDate?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  lastErrors?: Resolver<Array<ResolversTypes['String']>, ParentType, ContextType>;
  lastSyncedAt?: Resolver<Maybe<ResolversTypes['Date']>, ParentType, ContextType>;
  status?: Resolver<ResolversTypes['BankConnectionStatus'], ParentType, ContextType>;
  syncedThrough?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
}>;

export type BankSyncResultResolvers<ContextType = Context, ParentType extends ResolversParentTypes['BankSyncResult'] = ResolversParentTypes['BankSyncResult']> = ResolversObject<{
  connection?: Resolver<ResolversTypes['BankConnection'], ParentType, ContextType>;
  moreRemaining?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
}>;

export type BankTransactionResolvers<ContextType = Context, ParentType extends ResolversParentTypes['BankTransaction'] = ResolversParentTypes['BankTransaction']> = ResolversObject<{
  accountId?: Resolver<Maybe<ResolversTypes['ID']>, ParentType, ContextType>;
  amount?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  badge?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  cardId?: Resolver<Maybe<ResolversTypes['ID']>, ParentType, ContextType>;
  currency?: Resolver<ResolversTypes['CurrencyCode'], ParentType, ContextType>;
  description?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  matchCardPaymentId?: Resolver<Maybe<ResolversTypes['ID']>, ParentType, ContextType>;
  matchExpenseId?: Resolver<Maybe<ResolversTypes['ID']>, ParentType, ContextType>;
  matchIncomeId?: Resolver<Maybe<ResolversTypes['ID']>, ParentType, ContextType>;
  pairId?: Resolver<Maybe<ResolversTypes['ID']>, ParentType, ContextType>;
  pairedTransactionId?: Resolver<Maybe<ResolversTypes['ID']>, ParentType, ContextType>;
  pending?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  periodId?: Resolver<Maybe<ResolversTypes['ID']>, ParentType, ContextType>;
  periodLabel?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  periodWillBeCreated?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  postedOn?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  startsBeforeFirstPeriod?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  status?: Resolver<ResolversTypes['BankTransactionStatus'], ParentType, ContextType>;
  suggestedCategoryId?: Resolver<Maybe<ResolversTypes['ID']>, ParentType, ContextType>;
  suggestedKind?: Resolver<ResolversTypes['BankSuggestedKind'], ParentType, ContextType>;
  suggestedSubcategoryId?: Resolver<Maybe<ResolversTypes['ID']>, ParentType, ContextType>;
}>;

export type CardResolvers<ContextType = Context, ParentType extends ResolversParentTypes['Card'] = ResolversParentTypes['Card']> = ResolversObject<{
  alias?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  archived?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  bank?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  creditSettings?: Resolver<Maybe<ResolversTypes['CardCreditSettings']>, ParentType, ContextType>;
  currency?: Resolver<Maybe<ResolversTypes['CurrencyCode']>, ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  isDebit?: Resolver<Maybe<ResolversTypes['Boolean']>, ParentType, ContextType>;
  isDigital?: Resolver<Maybe<ResolversTypes['Boolean']>, ParentType, ContextType>;
  userId?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
}>;

export type CardBalanceResolvers<ContextType = Context, ParentType extends ResolversParentTypes['CardBalance'] = ResolversParentTypes['CardBalance']> = ResolversObject<{
  availableCredit?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  balance?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  card?: Resolver<ResolversTypes['Card'], ParentType, ContextType>;
  carriedOver?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  creditUsed?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  currency?: Resolver<ResolversTypes['CurrencyCode'], ParentType, ContextType>;
  lastPayment?: Resolver<Maybe<ResolversTypes['CardPayment']>, ParentType, ContextType>;
  newCharges?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  pendingRateCount?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  period?: Resolver<Maybe<ResolversTypes['CardPeriod']>, ParentType, ContextType>;
  scheduled?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  statement?: Resolver<Maybe<ResolversTypes['CardStatement']>, ParentType, ContextType>;
  toPay?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  usedPercentage?: Resolver<Maybe<ResolversTypes['Float']>, ParentType, ContextType>;
}>;

export type CardBalanceTotalResolvers<ContextType = Context, ParentType extends ResolversParentTypes['CardBalanceTotal'] = ResolversParentTypes['CardBalanceTotal']> = ResolversObject<{
  currency?: Resolver<ResolversTypes['CurrencyCode'], ParentType, ContextType>;
  toPay?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
}>;

export type CardBalancesResolvers<ContextType = Context, ParentType extends ResolversParentTypes['CardBalances'] = ResolversParentTypes['CardBalances']> = ResolversObject<{
  cards?: Resolver<Array<ResolversTypes['CardBalance']>, ParentType, ContextType>;
  totals?: Resolver<Array<ResolversTypes['CardBalanceTotal']>, ParentType, ContextType>;
}>;

export type CardCreditSettingsResolvers<ContextType = Context, ParentType extends ResolversParentTypes['CardCreditSettings'] = ResolversParentTypes['CardCreditSettings']> = ResolversObject<{
  balanceSince?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  creditLimit?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  openingBalance?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  paymentDueDay?: Resolver<Maybe<ResolversTypes['Int']>, ParentType, ContextType>;
  paymentMode?: Resolver<ResolversTypes['CardPaymentMode'], ParentType, ContextType>;
  statementDay?: Resolver<Maybe<ResolversTypes['Int']>, ParentType, ContextType>;
}>;

export type CardPaymentResolvers<ContextType = Context, ParentType extends ResolversParentTypes['CardPayment'] = ResolversParentTypes['CardPayment']> = ResolversObject<{
  amount?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  cardId?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  comment?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  fromBank?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  paidOn?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
}>;

export type CardPeriodResolvers<ContextType = Context, ParentType extends ResolversParentTypes['CardPeriod'] = ResolversParentTypes['CardPeriod']> = ResolversObject<{
  charged?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  paid?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  toPay?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
}>;

export type CardStatementResolvers<ContextType = Context, ParentType extends ResolversParentTypes['CardStatement'] = ResolversParentTypes['CardStatement']> = ResolversObject<{
  amountDue?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  closedOn?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  currentCycle?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  dueOn?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  nextClosingOn?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
}>;

export type CategoriesResolvers<ContextType = Context, ParentType extends ResolversParentTypes['Categories'] = ResolversParentTypes['Categories']> = ResolversObject<{
  icon?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  id?: Resolver<Maybe<ResolversTypes['ID']>, ParentType, ContextType>;
  isSystem?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  key?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  name?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  subCategory?: Resolver<Maybe<Array<ResolversTypes['SubCategory']>>, ParentType, ContextType>;
  userId?: Resolver<Maybe<ResolversTypes['ID']>, ParentType, ContextType>;
}>;

export type CategoryAllocationResolvers<ContextType = Context, ParentType extends ResolversParentTypes['CategoryAllocation'] = ResolversParentTypes['CategoryAllocation']> = ResolversObject<{
  categorySum?: Resolver<Maybe<Array<Maybe<ResolversTypes['CategorySum']>>>, ParentType, ContextType>;
  expenses?: Resolver<Maybe<Array<Maybe<ResolversTypes['Expense']>>>, ParentType, ContextType>;
  income?: Resolver<Maybe<ResolversTypes['Income']>, ParentType, ContextType>;
}>;

export type CategorySettingResolvers<ContextType = Context, ParentType extends ResolversParentTypes['CategorySetting'] = ResolversParentTypes['CategorySetting']> = ResolversObject<{
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  message?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
}>;

export type CategorySettingsResolvers<ContextType = Context, ParentType extends ResolversParentTypes['CategorySettings'] = ResolversParentTypes['CategorySettings']> = ResolversObject<{
  percentageTotal?: Resolver<ResolversTypes['Float'], ParentType, ContextType>;
  settings?: Resolver<Maybe<Array<ResolversTypes['CategoryType']>>, ParentType, ContextType>;
}>;

export type CategorySuggestionResolvers<ContextType = Context, ParentType extends ResolversParentTypes['CategorySuggestion'] = ResolversParentTypes['CategorySuggestion']> = ResolversObject<{
  category?: Resolver<ResolversTypes['CategoryType'], ParentType, ContextType>;
  subCategory?: Resolver<ResolversTypes['SubCategory'], ParentType, ContextType>;
}>;

export type CategorySumResolvers<ContextType = Context, ParentType extends ResolversParentTypes['CategorySum'] = ResolversParentTypes['CategorySum']> = ResolversObject<{
  allocated?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  category?: Resolver<ResolversTypes['CategoryType'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  remaining?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  sum?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
}>;

export type CategoryTypeResolvers<ContextType = Context, ParentType extends ResolversParentTypes['CategoryType'] = ResolversParentTypes['CategoryType']> = ResolversObject<{
  categoryId?: Resolver<Maybe<ResolversTypes['ID']>, ParentType, ContextType>;
  icon?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  isSystem?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  key?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  name?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  percentage?: Resolver<Maybe<ResolversTypes['Float']>, ParentType, ContextType>;
  userId?: Resolver<Maybe<ResolversTypes['ID']>, ParentType, ContextType>;
}>;

export interface DateScalarConfig extends GraphQLScalarTypeConfig<ResolversTypes['Date'], any> {
  name: 'Date';
}

export type ExchangeRateResolvers<ContextType = Context, ParentType extends ResolversParentTypes['ExchangeRate'] = ResolversParentTypes['ExchangeRate']> = ResolversObject<{
  base?: Resolver<ResolversTypes['CurrencyCode'], ParentType, ContextType>;
  quote?: Resolver<ResolversTypes['CurrencyCode'], ParentType, ContextType>;
  rate?: Resolver<ResolversTypes['Float'], ParentType, ContextType>;
  rateDate?: Resolver<ResolversTypes['Date'], ParentType, ContextType>;
  source?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  stale?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
}>;

export type ExpenseResolvers<ContextType = Context, ParentType extends ResolversParentTypes['Expense'] = ResolversParentTypes['Expense']> = ResolversObject<{
  card?: Resolver<Maybe<ResolversTypes['Card']>, ParentType, ContextType>;
  category?: Resolver<ResolversTypes['CategoryType'], ParentType, ContextType>;
  comment?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  concept?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  createdAt?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  currency?: Resolver<ResolversTypes['CurrencyCode'], ParentType, ContextType>;
  foreignAmount?: Resolver<Maybe<ResolversTypes['ForeignAmount']>, ParentType, ContextType>;
  goalAmount?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  goalId?: Resolver<Maybe<ResolversTypes['ID']>, ParentType, ContextType>;
  goalRole?: Resolver<Maybe<ResolversTypes['GoalRole']>, ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  payBefore?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  periodId?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  recurrence?: Resolver<Maybe<ResolversTypes['ExpenseRecurrence']>, ParentType, ContextType>;
  savingsFundId?: Resolver<Maybe<ResolversTypes['ID']>, ParentType, ContextType>;
  subCategory?: Resolver<ResolversTypes['SubCategory'], ParentType, ContextType>;
  total?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  updatedAt?: Resolver<Maybe<ResolversTypes['Date']>, ParentType, ContextType>;
  userId?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
}>;

export type ExpenseRecurrenceResolvers<ContextType = Context, ParentType extends ResolversParentTypes['ExpenseRecurrence'] = ResolversParentTypes['ExpenseRecurrence']> = ResolversObject<{
  count?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  frequency?: Resolver<ResolversTypes['FixedExpenseFrequency'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  plannedTotal?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  position?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
}>;

export type ExpensesByResolvers<ContextType = Context, ParentType extends ResolversParentTypes['ExpensesBy'] = ResolversParentTypes['ExpensesBy']> = ResolversObject<{
  expenses?: Resolver<Maybe<Array<Maybe<ResolversTypes['Expense']>>>, ParentType, ContextType>;
  expensesTotal?: Resolver<Maybe<ResolversTypes['Float']>, ParentType, ContextType>;
}>;

export type ExpensesByCategoryResolvers<ContextType = Context, ParentType extends ResolversParentTypes['ExpensesByCategory'] = ResolversParentTypes['ExpensesByCategory']> = ResolversObject<{
  category?: Resolver<ResolversTypes['CategoryType'], ParentType, ContextType>;
  subCategories?: Resolver<Array<ResolversTypes['ExpensesBySubCategory']>, ParentType, ContextType>;
  total?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
}>;

export type ExpensesBySubCategoryResolvers<ContextType = Context, ParentType extends ResolversParentTypes['ExpensesBySubCategory'] = ResolversParentTypes['ExpensesBySubCategory']> = ResolversObject<{
  expenses?: Resolver<Array<ResolversTypes['Expense']>, ParentType, ContextType>;
  subCategory?: Resolver<ResolversTypes['SubCategory'], ParentType, ContextType>;
  total?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
}>;

export type ForeignAmountResolvers<ContextType = Context, ParentType extends ResolversParentTypes['ForeignAmount'] = ResolversParentTypes['ForeignAmount']> = ResolversObject<{
  amount?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  currency?: Resolver<ResolversTypes['CurrencyCode'], ParentType, ContextType>;
  fixedRate?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  rate?: Resolver<ResolversTypes['Float'], ParentType, ContextType>;
  rateDate?: Resolver<ResolversTypes['Date'], ParentType, ContextType>;
  rateSource?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
}>;

export type GoalResolvers<ContextType = Context, ParentType extends ResolversParentTypes['Goal'] = ResolversParentTypes['Goal']> = ResolversObject<{
  currency?: Resolver<ResolversTypes['CurrencyCode'], ParentType, ContextType>;
  defaultCard?: Resolver<Maybe<ResolversTypes['Card']>, ParentType, ContextType>;
  endDate?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  expenses?: Resolver<Array<ResolversTypes['Expense']>, ParentType, ContextType>;
  fund?: Resolver<Maybe<ResolversTypes['SavingsFund']>, ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  kind?: Resolver<ResolversTypes['GoalKind'], ParentType, ContextType>;
  name?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  reimbursements?: Resolver<Array<ResolversTypes['GoalReimbursement']>, ParentType, ContextType>;
  startDate?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  targetAmount?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
}>;

export type GoalReimbursementResolvers<ContextType = Context, ParentType extends ResolversParentTypes['GoalReimbursement'] = ResolversParentTypes['GoalReimbursement']> = ResolversObject<{
  amount?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  comment?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  goalId?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  receivedOn?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
}>;

export type GroupedExpensesResolvers<ContextType = Context, ParentType extends ResolversParentTypes['GroupedExpenses'] = ResolversParentTypes['GroupedExpenses']> = ResolversObject<{
  date?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  expenses?: Resolver<Maybe<Array<ResolversTypes['Expense']>>, ParentType, ContextType>;
  total?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
}>;

export type IncomeResolvers<ContextType = Context, ParentType extends ResolversParentTypes['Income'] = ResolversParentTypes['Income']> = ResolversObject<{
  comment?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  createdAt?: Resolver<Maybe<ResolversTypes['Date']>, ParentType, ContextType>;
  currency?: Resolver<ResolversTypes['CurrencyCode'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  paymentDate?: Resolver<ResolversTypes['PaymentDate'], ParentType, ContextType>;
  period?: Resolver<Maybe<ResolversTypes['Period']>, ParentType, ContextType>;
  total?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  updatedAt?: Resolver<Maybe<ResolversTypes['Date']>, ParentType, ContextType>;
  userId?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
}>;

export type IncomesGroupedByResolvers<ContextType = Context, ParentType extends ResolversParentTypes['IncomesGroupedBy'] = ResolversParentTypes['IncomesGroupedBy']> = ResolversObject<{
  incomes?: Resolver<Array<ResolversTypes['Income']>, ParentType, ContextType>;
  month?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  total?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  year?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
}>;

export type IncomesListResolvers<ContextType = Context, ParentType extends ResolversParentTypes['IncomesList'] = ResolversParentTypes['IncomesList']> = ResolversObject<{
  incomes?: Resolver<Array<ResolversTypes['Income']>, ParentType, ContextType>;
  total?: Resolver<ResolversTypes['Float'], ParentType, ContextType>;
  totalByMonth?: Resolver<Array<ResolversTypes['TotalByMonth']>, ParentType, ContextType>;
}>;

export type IncomesListAndExpensesResolvers<ContextType = Context, ParentType extends ResolversParentTypes['IncomesListAndExpenses'] = ResolversParentTypes['IncomesListAndExpenses']> = ResolversObject<{
  expensesTotal?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  groupedExpenses?: Resolver<Maybe<Array<ResolversTypes['GroupedExpenses']>>, ParentType, ContextType>;
  incomes?: Resolver<Maybe<Array<ResolversTypes['Income']>>, ParentType, ContextType>;
  incomesTotal?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  remaining?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
}>;

export type InvestmentDetailResolvers<ContextType = Context, ParentType extends ResolversParentTypes['InvestmentDetail'] = ResolversParentTypes['InvestmentDetail']> = ResolversObject<{
  conversion?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  financialReturn?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  totalOfUdis?: Resolver<ResolversTypes['Float'], ParentType, ContextType>;
  totalSpent?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  udiValue?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
}>;

export type InvestmentRecordResolvers<ContextType = Context, ParentType extends ResolversParentTypes['InvestmentRecord'] = ResolversParentTypes['InvestmentRecord']> = ResolversObject<{
  amount?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  conversion?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  fee?: Resolver<Maybe<ResolversTypes['Float']>, ParentType, ContextType>;
  feeConversion?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  monthlyPremium?: Resolver<Maybe<ResolversTypes['Float']>, ParentType, ContextType>;
  purchasedOn?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  udiAmount?: Resolver<ResolversTypes['Float'], ParentType, ContextType>;
  udiValue?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  userId?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
}>;

export type LoginResponseResolvers<ContextType = Context, ParentType extends ResolversParentTypes['LoginResponse'] = ResolversParentTypes['LoginResponse']> = ResolversObject<{
  status?: Resolver<ResolversTypes['AUTH_STATUS'], ParentType, ContextType>;
}>;

export type MutationResolvers<ContextType = Context, ParentType extends ResolversParentTypes['Mutation'] = ResolversParentTypes['Mutation']> = ResolversObject<{
  addGoalReimbursement?: Resolver<ResolversTypes['GoalReimbursement'], ParentType, ContextType, RequireFields<MutationAddGoalReimbursementArgs, 'input'>>;
  addSavingsMovement?: Resolver<ResolversTypes['SavingsMovement'], ParentType, ContextType, RequireFields<MutationAddSavingsMovementArgs, 'input'>>;
  archiveCard?: Resolver<ResolversTypes['Card'], ParentType, ContextType, RequireFields<MutationArchiveCardArgs, 'id'>>;
  archiveSavingsFund?: Resolver<ResolversTypes['SavingsFund'], ParentType, ContextType, RequireFields<MutationArchiveSavingsFundArgs, 'id'>>;
  closeGoal?: Resolver<ResolversTypes['Goal'], ParentType, ContextType, RequireFields<MutationCloseGoalArgs, 'input'>>;
  confirmBankIncome?: Resolver<ResolversTypes['BankTransaction'], ParentType, ContextType, RequireFields<MutationConfirmBankIncomeArgs, 'bankTransactionId' | 'mode'>>;
  confirmBankMatch?: Resolver<ResolversTypes['BankTransaction'], ParentType, ContextType, RequireFields<MutationConfirmBankMatchArgs, 'bankTransactionId'>>;
  confirmBankRefund?: Resolver<ResolversTypes['BankTransaction'], ParentType, ContextType, RequireFields<MutationConfirmBankRefundArgs, 'bankTransactionId' | 'expenseId'>>;
  connectSimplefin?: Resolver<ResolversTypes['BankConnection'], ParentType, ContextType, RequireFields<MutationConnectSimplefinArgs, 'importStartDate' | 'setupToken'>>;
  createCard?: Resolver<Maybe<ResolversTypes['Card']>, ParentType, ContextType, Partial<MutationCreateCardArgs>>;
  createCategorySetting?: Resolver<ResolversTypes['CategorySetting'], ParentType, ContextType, RequireFields<MutationCreateCategorySettingArgs, 'input'>>;
  createExpense?: Resolver<Maybe<ResolversTypes['Expense']>, ParentType, ContextType, RequireFields<MutationCreateExpenseArgs, 'input'>>;
  createFixedExpense?: Resolver<Maybe<Array<Maybe<ResolversTypes['Expense']>>>, ParentType, ContextType, Partial<MutationCreateFixedExpenseArgs>>;
  createGoal?: Resolver<ResolversTypes['Goal'], ParentType, ContextType, RequireFields<MutationCreateGoalArgs, 'input'>>;
  createIncome?: Resolver<ResolversTypes['Income'], ParentType, ContextType, RequireFields<MutationCreateIncomeArgs, 'input'>>;
  createInvestmentRecord?: Resolver<ResolversTypes['InvestmentRecord'], ParentType, ContextType, Partial<MutationCreateInvestmentRecordArgs>>;
  createSavingsFund?: Resolver<ResolversTypes['SavingsFund'], ParentType, ContextType, RequireFields<MutationCreateSavingsFundArgs, 'input'>>;
  createSplitExpense?: Resolver<Array<ResolversTypes['Expense']>, ParentType, ContextType, RequireFields<MutationCreateSplitExpenseArgs, 'input' | 'reimbursable'>>;
  deleteCard?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType, RequireFields<MutationDeleteCardArgs, 'id'>>;
  deleteCardPayment?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType, RequireFields<MutationDeleteCardPaymentArgs, 'id'>>;
  deleteCategorySetting?: Resolver<ResolversTypes['CategorySetting'], ParentType, ContextType, RequireFields<MutationDeleteCategorySettingArgs, 'categoryId'>>;
  deleteExpense?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType, RequireFields<MutationDeleteExpenseArgs, 'id'>>;
  deleteGoal?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType, RequireFields<MutationDeleteGoalArgs, 'id'>>;
  deleteGoalReimbursement?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType, RequireFields<MutationDeleteGoalReimbursementArgs, 'id'>>;
  deleteIncomeById?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType, RequireFields<MutationDeleteIncomeByIdArgs, 'id'>>;
  deleteRecurringExpense?: Resolver<ResolversTypes['Int'], ParentType, ContextType, RequireFields<MutationDeleteRecurringExpenseArgs, 'id' | 'scope'>>;
  deleteSavingsFund?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType, RequireFields<MutationDeleteSavingsFundArgs, 'id'>>;
  deleteSavingsMovement?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType, RequireFields<MutationDeleteSavingsMovementArgs, 'id'>>;
  disconnectBank?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType, RequireFields<MutationDisconnectBankArgs, 'deleteUnreviewed'>>;
  dismissBankMatch?: Resolver<ResolversTypes['BankTransaction'], ParentType, ContextType, RequireFields<MutationDismissBankMatchArgs, 'bankTransactionId'>>;
  ignoreBankTransaction?: Resolver<ResolversTypes['BankTransaction'], ParentType, ContextType, RequireFields<MutationIgnoreBankTransactionArgs, 'bankTransactionId'>>;
  reconcileSavingsFund?: Resolver<Maybe<ResolversTypes['SavingsMovement']>, ParentType, ContextType, RequireFields<MutationReconcileSavingsFundArgs, 'input'>>;
  recordCardPayment?: Resolver<ResolversTypes['CardPayment'], ParentType, ContextType, RequireFields<MutationRecordCardPaymentArgs, 'input'>>;
  restoreBankTransaction?: Resolver<ResolversTypes['BankTransaction'], ParentType, ContextType, RequireFields<MutationRestoreBankTransactionArgs, 'bankTransactionId'>>;
  setCardCreditSettings?: Resolver<ResolversTypes['Card'], ParentType, ContextType, RequireFields<MutationSetCardCreditSettingsArgs, 'cardId'>>;
  syncBankIfStale?: Resolver<ResolversTypes['BankSyncResult'], ParentType, ContextType>;
  syncBankNow?: Resolver<ResolversTypes['BankSyncResult'], ParentType, ContextType>;
  transferSavings?: Resolver<Array<ResolversTypes['SavingsMovement']>, ParentType, ContextType, RequireFields<MutationTransferSavingsArgs, 'input'>>;
  unarchiveCard?: Resolver<ResolversTypes['Card'], ParentType, ContextType, RequireFields<MutationUnarchiveCardArgs, 'id'>>;
  unarchiveSavingsFund?: Resolver<ResolversTypes['SavingsFund'], ParentType, ContextType, RequireFields<MutationUnarchiveSavingsFundArgs, 'id'>>;
  unlinkBankTransaction?: Resolver<ResolversTypes['BankTransaction'], ParentType, ContextType, RequireFields<MutationUnlinkBankTransactionArgs, 'bankTransactionId'>>;
  updateBankAccount?: Resolver<ResolversTypes['BankAccount'], ParentType, ContextType, RequireFields<MutationUpdateBankAccountArgs, 'input'>>;
  updateBankImportStart?: Resolver<ResolversTypes['BankConnection'], ParentType, ContextType, RequireFields<MutationUpdateBankImportStartArgs, 'importStartDate'>>;
  updateCard?: Resolver<ResolversTypes['Card'], ParentType, ContextType, Partial<MutationUpdateCardArgs>>;
  updateCardPayment?: Resolver<ResolversTypes['CardPayment'], ParentType, ContextType, RequireFields<MutationUpdateCardPaymentArgs, 'input'>>;
  updateCategoryAllocation?: Resolver<ResolversTypes['CategorySetting'], ParentType, ContextType, Partial<MutationUpdateCategoryAllocationArgs>>;
  updateCategorySetting?: Resolver<ResolversTypes['CategorySettings'], ParentType, ContextType, RequireFields<MutationUpdateCategorySettingArgs, 'input'>>;
  updateExpense?: Resolver<ResolversTypes['Expense'], ParentType, ContextType, RequireFields<MutationUpdateExpenseArgs, 'input'>>;
  updateGoal?: Resolver<ResolversTypes['Goal'], ParentType, ContextType, RequireFields<MutationUpdateGoalArgs, 'input'>>;
  updateGoalReimbursement?: Resolver<ResolversTypes['GoalReimbursement'], ParentType, ContextType, RequireFields<MutationUpdateGoalReimbursementArgs, 'input'>>;
  updateIncome?: Resolver<Maybe<ResolversTypes['Income']>, ParentType, ContextType, Partial<MutationUpdateIncomeArgs>>;
  updateRecurrence?: Resolver<ResolversTypes['RecurringSeries'], ParentType, ContextType, RequireFields<MutationUpdateRecurrenceArgs, 'input'>>;
  updateRecurringExpense?: Resolver<Array<ResolversTypes['Expense']>, ParentType, ContextType, RequireFields<MutationUpdateRecurringExpenseArgs, 'input' | 'scope'>>;
  updateSavingsFund?: Resolver<ResolversTypes['SavingsFund'], ParentType, ContextType, RequireFields<MutationUpdateSavingsFundArgs, 'input'>>;
  updateSavingsMovement?: Resolver<ResolversTypes['SavingsMovement'], ParentType, ContextType, RequireFields<MutationUpdateSavingsMovementArgs, 'input'>>;
  updateUserSettings?: Resolver<ResolversTypes['UserSettings'], ParentType, ContextType, RequireFields<MutationUpdateUserSettingsArgs, 'input'>>;
}>;

export type PaymentDateResolvers<ContextType = Context, ParentType extends ResolversParentTypes['PaymentDate'] = ResolversParentTypes['PaymentDate']> = ResolversObject<{
  date?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  fortnight?: Resolver<ResolversTypes['Fortnight'], ParentType, ContextType>;
}>;

export type PeriodResolvers<ContextType = Context, ParentType extends ResolversParentTypes['Period'] = ResolversParentTypes['Period']> = ResolversObject<{
  createdAt?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  endDate?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  startDate?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  updatedAt?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  userId?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
}>;

export type QueryResolvers<ContextType = Context, ParentType extends ResolversParentTypes['Query'] = ResolversParentTypes['Query']> = ResolversObject<{
  allExpenses?: Resolver<Maybe<Array<Maybe<ResolversTypes['Expense']>>>, ParentType, ContextType>;
  allInvestmentRecords?: Resolver<Maybe<Array<ResolversTypes['InvestmentRecord']>>, ParentType, ContextType>;
  bankConnection?: Resolver<Maybe<ResolversTypes['BankConnection']>, ParentType, ContextType>;
  bankInbox?: Resolver<Array<ResolversTypes['BankTransaction']>, ParentType, ContextType, Partial<QueryBankInboxArgs>>;
  bankInboxCount?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  bankTransaction?: Resolver<ResolversTypes['BankTransaction'], ParentType, ContextType, RequireFields<QueryBankTransactionArgs, 'id'>>;
  cardBalances?: Resolver<ResolversTypes['CardBalances'], ParentType, ContextType, RequireFields<QueryCardBalancesArgs, 'today'>>;
  cardById?: Resolver<Maybe<ResolversTypes['Card']>, ParentType, ContextType, RequireFields<QueryCardByIdArgs, 'cardId'>>;
  cardList?: Resolver<Maybe<Array<Maybe<ResolversTypes['Card']>>>, ParentType, ContextType, Partial<QueryCardListArgs>>;
  cardPayments?: Resolver<Array<ResolversTypes['CardPayment']>, ParentType, ContextType, RequireFields<QueryCardPaymentsArgs, 'cardId'>>;
  categoryAllocation?: Resolver<Maybe<ResolversTypes['CategoryAllocation']>, ParentType, ContextType, RequireFields<QueryCategoryAllocationArgs, 'input'>>;
  categoryList?: Resolver<Maybe<Array<ResolversTypes['Categories']>>, ParentType, ContextType>;
  categorySettings?: Resolver<Maybe<ResolversTypes['CategorySettings']>, ParentType, ContextType>;
  categorySuggestion?: Resolver<Maybe<ResolversTypes['CategorySuggestion']>, ParentType, ContextType, RequireFields<QueryCategorySuggestionArgs, 'concept'>>;
  exchangeRates?: Resolver<Array<ResolversTypes['ExchangeRate']>, ParentType, ContextType, RequireFields<QueryExchangeRatesArgs, 'base' | 'endDate' | 'quote' | 'startDate'>>;
  expenseById?: Resolver<Maybe<ResolversTypes['Expense']>, ParentType, ContextType, RequireFields<QueryExpenseByIdArgs, 'id'>>;
  expensesByCategory?: Resolver<Array<ResolversTypes['ExpensesByCategory']>, ParentType, ContextType, RequireFields<QueryExpensesByCategoryArgs, 'input'>>;
  goal?: Resolver<Maybe<ResolversTypes['Goal']>, ParentType, ContextType, RequireFields<QueryGoalArgs, 'id'>>;
  goals?: Resolver<Array<ResolversTypes['Goal']>, ParentType, ContextType>;
  incomeById?: Resolver<Maybe<ResolversTypes['Income']>, ParentType, ContextType, RequireFields<QueryIncomeByIdArgs, 'incomeId'>>;
  incomesGroupedBy?: Resolver<Maybe<Array<ResolversTypes['IncomesGroupedBy']>>, ParentType, ContextType>;
  incomesList?: Resolver<Maybe<ResolversTypes['IncomesList']>, ParentType, ContextType>;
  incomesWithExpenses?: Resolver<ResolversTypes['IncomesListAndExpenses'], ParentType, ContextType, RequireFields<QueryIncomesWithExpensesArgs, 'input'>>;
  investmentDetails?: Resolver<ResolversTypes['InvestmentDetail'], ParentType, ContextType>;
  latestExchangeRate?: Resolver<ResolversTypes['ExchangeRate'], ParentType, ContextType, RequireFields<QueryLatestExchangeRateArgs, 'base' | 'quote'>>;
  login?: Resolver<ResolversTypes['LoginResponse'], ParentType, ContextType>;
  period?: Resolver<Maybe<ResolversTypes['Period']>, ParentType, ContextType, RequireFields<QueryPeriodArgs, 'input'>>;
  periodsList?: Resolver<Maybe<Array<ResolversTypes['Period']>>, ParentType, ContextType>;
  recurringSeries?: Resolver<Maybe<ResolversTypes['RecurringSeries']>, ParentType, ContextType, RequireFields<QueryRecurringSeriesArgs, 'id'>>;
  savingsFunds?: Resolver<Array<ResolversTypes['SavingsFund']>, ParentType, ContextType, Partial<QuerySavingsFundsArgs>>;
  savingsLedger?: Resolver<ResolversTypes['SavingsLedger'], ParentType, ContextType, RequireFields<QuerySavingsLedgerArgs, 'fundId'>>;
  udiValue?: Resolver<ResolversTypes['UdiValue'], ParentType, ContextType>;
  userSettings?: Resolver<ResolversTypes['UserSettings'], ParentType, ContextType>;
}>;

export type RecurringSeriesResolvers<ContextType = Context, ParentType extends ResolversParentTypes['RecurringSeries'] = ResolversParentTypes['RecurringSeries']> = ResolversObject<{
  expenses?: Resolver<Array<ResolversTypes['Expense']>, ParentType, ContextType>;
  frequency?: Resolver<ResolversTypes['FixedExpenseFrequency'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
}>;

export type SavingsFundResolvers<ContextType = Context, ParentType extends ResolversParentTypes['SavingsFund'] = ResolversParentTypes['SavingsFund']> = ResolversObject<{
  annualRate?: Resolver<Maybe<ResolversTypes['Float']>, ParentType, ContextType>;
  archived?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  currency?: Resolver<ResolversTypes['CurrencyCode'], ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  isDefault?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  name?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  openingBalance?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  openingDate?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  summary?: Resolver<Maybe<ResolversTypes['SavingsFundSummary']>, ParentType, ContextType>;
}>;

export type SavingsFundSummaryResolvers<ContextType = Context, ParentType extends ResolversParentTypes['SavingsFundSummary'] = ResolversParentTypes['SavingsFundSummary']> = ResolversObject<{
  balance?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  pendingRateCount?: Resolver<ResolversTypes['Int'], ParentType, ContextType>;
  scheduled?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
}>;

export type SavingsLedgerResolvers<ContextType = Context, ParentType extends ResolversParentTypes['SavingsLedger'] = ResolversParentTypes['SavingsLedger']> = ResolversObject<{
  fund?: Resolver<ResolversTypes['SavingsFund'], ParentType, ContextType>;
  movements?: Resolver<Array<ResolversTypes['SavingsMovement']>, ParentType, ContextType>;
}>;

export type SavingsMovementResolvers<ContextType = Context, ParentType extends ResolversParentTypes['SavingsMovement'] = ResolversParentTypes['SavingsMovement']> = ResolversObject<{
  amount?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  auto?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  comment?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  concept?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  counterpartFundId?: Resolver<Maybe<ResolversTypes['ID']>, ParentType, ContextType>;
  date?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  direction?: Resolver<ResolversTypes['SavingsDirection'], ParentType, ContextType>;
  editable?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  exchangeRate?: Resolver<Maybe<ResolversTypes['Float']>, ParentType, ContextType>;
  expenseId?: Resolver<Maybe<ResolversTypes['ID']>, ParentType, ContextType>;
  fundId?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  goalId?: Resolver<Maybe<ResolversTypes['ID']>, ParentType, ContextType>;
  goalName?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  scheduled?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  source?: Resolver<ResolversTypes['SavingsMovementSource'], ParentType, ContextType>;
  transferId?: Resolver<Maybe<ResolversTypes['ID']>, ParentType, ContextType>;
}>;

export type SubCategoryResolvers<ContextType = Context, ParentType extends ResolversParentTypes['SubCategory'] = ResolversParentTypes['SubCategory']> = ResolversObject<{
  icon?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  id?: Resolver<ResolversTypes['ID'], ParentType, ContextType>;
  isSystem?: Resolver<ResolversTypes['Boolean'], ParentType, ContextType>;
  key?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  name?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  userId?: Resolver<Maybe<ResolversTypes['ID']>, ParentType, ContextType>;
}>;

export type TotalResolvers<ContextType = Context, ParentType extends ResolversParentTypes['Total'] = ResolversParentTypes['Total']> = ResolversObject<{
  __resolveType: TypeResolveFn<'TotalByFortnight' | 'TotalByMonth', ParentType, ContextType>;
}>;

export type TotalByCardIdResolvers<ContextType = Context, ParentType extends ResolversParentTypes['TotalByCardId'] = ResolversParentTypes['TotalByCardId']> = ResolversObject<{
  totalByFortnight?: Resolver<Maybe<Array<Maybe<ResolversTypes['TotalByFortnight']>>>, ParentType, ContextType>;
  totalByMonth?: Resolver<Maybe<Array<Maybe<ResolversTypes['TotalByMonth']>>>, ParentType, ContextType>;
}>;

export type TotalByFortnightResolvers<ContextType = Context, ParentType extends ResolversParentTypes['TotalByFortnight'] = ResolversParentTypes['TotalByFortnight']> = ResolversObject<{
  date?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  fortnight?: Resolver<ResolversTypes['Fortnight'], ParentType, ContextType>;
  month?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  total?: Resolver<ResolversTypes['Float'], ParentType, ContextType>;
  year?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type TotalByMonthResolvers<ContextType = Context, ParentType extends ResolversParentTypes['TotalByMonth'] = ResolversParentTypes['TotalByMonth']> = ResolversObject<{
  date?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  month?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  total?: Resolver<ResolversTypes['Float'], ParentType, ContextType>;
  year?: Resolver<ResolversTypes['String'], ParentType, ContextType>;
  __isTypeOf?: IsTypeOfResolverFn<ParentType, ContextType>;
}>;

export type UdiValueResolvers<ContextType = Context, ParentType extends ResolversParentTypes['UdiValue'] = ResolversParentTypes['UdiValue']> = ResolversObject<{
  amount?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
  date?: Resolver<Maybe<ResolversTypes['String']>, ParentType, ContextType>;
}>;

export type UserSettingsResolvers<ContextType = Context, ParentType extends ResolversParentTypes['UserSettings'] = ResolversParentTypes['UserSettings']> = ResolversObject<{
  defaultCurrency?: Resolver<ResolversTypes['CurrencyCode'], ParentType, ContextType>;
}>;

export type Resolvers<ContextType = Context> = ResolversObject<{
  BankAccount?: BankAccountResolvers<ContextType>;
  BankConnection?: BankConnectionResolvers<ContextType>;
  BankSyncResult?: BankSyncResultResolvers<ContextType>;
  BankTransaction?: BankTransactionResolvers<ContextType>;
  Card?: CardResolvers<ContextType>;
  CardBalance?: CardBalanceResolvers<ContextType>;
  CardBalanceTotal?: CardBalanceTotalResolvers<ContextType>;
  CardBalances?: CardBalancesResolvers<ContextType>;
  CardCreditSettings?: CardCreditSettingsResolvers<ContextType>;
  CardPayment?: CardPaymentResolvers<ContextType>;
  CardPeriod?: CardPeriodResolvers<ContextType>;
  CardStatement?: CardStatementResolvers<ContextType>;
  Categories?: CategoriesResolvers<ContextType>;
  CategoryAllocation?: CategoryAllocationResolvers<ContextType>;
  CategorySetting?: CategorySettingResolvers<ContextType>;
  CategorySettings?: CategorySettingsResolvers<ContextType>;
  CategorySuggestion?: CategorySuggestionResolvers<ContextType>;
  CategorySum?: CategorySumResolvers<ContextType>;
  CategoryType?: CategoryTypeResolvers<ContextType>;
  Date?: GraphQLScalarType;
  ExchangeRate?: ExchangeRateResolvers<ContextType>;
  Expense?: ExpenseResolvers<ContextType>;
  ExpenseRecurrence?: ExpenseRecurrenceResolvers<ContextType>;
  ExpensesBy?: ExpensesByResolvers<ContextType>;
  ExpensesByCategory?: ExpensesByCategoryResolvers<ContextType>;
  ExpensesBySubCategory?: ExpensesBySubCategoryResolvers<ContextType>;
  ForeignAmount?: ForeignAmountResolvers<ContextType>;
  Goal?: GoalResolvers<ContextType>;
  GoalReimbursement?: GoalReimbursementResolvers<ContextType>;
  GroupedExpenses?: GroupedExpensesResolvers<ContextType>;
  Income?: IncomeResolvers<ContextType>;
  IncomesGroupedBy?: IncomesGroupedByResolvers<ContextType>;
  IncomesList?: IncomesListResolvers<ContextType>;
  IncomesListAndExpenses?: IncomesListAndExpensesResolvers<ContextType>;
  InvestmentDetail?: InvestmentDetailResolvers<ContextType>;
  InvestmentRecord?: InvestmentRecordResolvers<ContextType>;
  LoginResponse?: LoginResponseResolvers<ContextType>;
  Mutation?: MutationResolvers<ContextType>;
  PaymentDate?: PaymentDateResolvers<ContextType>;
  Period?: PeriodResolvers<ContextType>;
  Query?: QueryResolvers<ContextType>;
  RecurringSeries?: RecurringSeriesResolvers<ContextType>;
  SavingsFund?: SavingsFundResolvers<ContextType>;
  SavingsFundSummary?: SavingsFundSummaryResolvers<ContextType>;
  SavingsLedger?: SavingsLedgerResolvers<ContextType>;
  SavingsMovement?: SavingsMovementResolvers<ContextType>;
  SubCategory?: SubCategoryResolvers<ContextType>;
  Total?: TotalResolvers<ContextType>;
  TotalByCardId?: TotalByCardIdResolvers<ContextType>;
  TotalByFortnight?: TotalByFortnightResolvers<ContextType>;
  TotalByMonth?: TotalByMonthResolvers<ContextType>;
  UdiValue?: UdiValueResolvers<ContextType>;
  UserSettings?: UserSettingsResolvers<ContextType>;
}>;

