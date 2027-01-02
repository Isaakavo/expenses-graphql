import { FindOptions, Sequelize, Transaction } from 'sequelize';
import { ExpenseDTO, ForeignColumns } from '../dto';
import {
  CurrencyCode,
  FixedExpenseFrequency,
  GoalKind,
  GoalRole,
  SeriesAmountMode,
} from '../generated/graphql.js';
import { RecurrenceRepository } from '../repository/recurrence-repository.js';
import { sequential, seriesDates } from '../utils/recurrence-utils.js';
import { isoDay } from '../utils/iso-date.js';
import { BankTransactionRepository } from '../repository/bank-transaction-repository.js';
import { ExpenseRepository } from '../repository/expense-repository.js';
import { GoalService } from './goal-service.js';
import { SavingsService } from './savings-service.js';
import { IncomeRepository } from '../repository/income-repository.js';
import { UserSettingsService } from './user-settings-service.js';
import { logger } from '../logger.js';
import { Expense } from '../models/index.js';
import {
  AMOUNT_SCALE,
  convertAmount,
  deriveRate,
  formatDecimal,
  parseDecimal,
  RATE_SCALE,
} from '../utils/decimal.js';
import { conflictError } from '../utils/conflict-error.js';
import { validationError } from '../utils/validation-error.js';
import { appendRefundComment, dollarsFromCents, refundNote } from '../utils/bank-confirm.js';
import { centsOf } from '../utils/bank-matching.js';
import {
  assertCommentLength,
  assertRepetitions,
  parseAmount,
} from '../utils/expense-validation.js';
import { MAX_AMOUNT } from '../utils/input-validation.js';
import { ReimbursableShare, splitExpense } from '../utils/split-expense.js';
import { seriesAmount, splitSeriesTemplate } from '../utils/split-installments.js';
import {
  BANXICO_FIX_SOURCE,
  ExchangeRateService,
  exchangeRateService,
} from './exchange-rate-service.js';
import { PeriodRepository } from '../repository/period-repository.js';
import { CardRepository } from '../repository/card-repository.js';

export type ForeignAmountParams = {
  amount: number;
  currency: CurrencyCode;
  fixedRate: boolean;
};

export type ExpenseInput = {
  concept: string;
  total: number;
  currency?: CurrencyCode;
  cardId?: string;
  periodId?: string;
  payBefore?: Date;
  comments?: string;
  categoryId: string;
  subCategoryId: string;
  goalId?: string | null;
  goalRole?: GoalRole | null;
  savingsFundId?: string | null;
  foreignAmount?: ForeignAmountParams | null;
};

export type FixedExpenseInput = {
  concept: string;
  total: number;
  cardId?: string;
  payBefore: Date;
  comment?: string;
  categoryId: string;
  subCategoryId: string;
  goalId?: string | null;
  goalRole?: GoalRole | null;
  savingsFundId?: string | null;
  numberOfRepetitions: number;
  frequency: FixedExpenseFrequency;
  foreignAmount?: ForeignAmountParams | null;
  amountMode?: SeriesAmountMode | null;
};

export type SeriesTemplate = Omit<
  FixedExpenseInput,
  'payBefore' | 'numberOfRepetitions' | 'frequency' | 'amountMode'
>;

export type PlannedExpense = {
  payBefore: Date;
  template: SeriesTemplate;
  conversion?: Conversion;
};

type SeriesLink = { recurrenceId: string; firstIndex: number };

type GoalLink = { goalId?: string | null; goalRole?: GoalRole | null };

export type UpdatePlan = {
  id: string;
  current: Expense;
  fields: Partial<ExpenseInput & { payBefore: Date }>;
  payBefore: Date;
  foreignPatch: ForeignPlan['patch'];
};

type ForeignPlan = {
  patch: Partial<ForeignColumns> & { total?: number; currency?: CurrencyCode };
  keepStoredTotal: boolean;
};

export type Conversion = { total: number; columns: ForeignColumns };

const MANUAL_SOURCE = 'MANUAL';
const MAX_RATE = 10n ** BigInt(18);

const DOMESTIC_COLUMNS: ForeignColumns = {
  originalTotal: null,
  originalCurrency: null,
  exchangeRate: null,
  rateDate: null,
  rateSource: null,
  fixedRate: false,
};

export class ExpensesService {
  private cardRepository: CardRepository;
  private bankTransactions: BankTransactionRepository;
  private expenseRepository: ExpenseRepository;
  private periodRepository: PeriodRepository;
  private goalService: GoalService;
  private savingsService: SavingsService;
  private incomeRepository: IncomeRepository;
  private userSettingsService: UserSettingsService;
  private recurrenceRepository: RecurrenceRepository;
  private exchangeRates: ExchangeRateService = exchangeRateService;
  userId: string;
  sequelize: Sequelize;

  constructor(userId: string, sequelize: Sequelize) {
    this.cardRepository = new CardRepository(userId);
    this.bankTransactions = new BankTransactionRepository(userId);
    this.expenseRepository = new ExpenseRepository(userId, sequelize);
    this.periodRepository = new PeriodRepository(userId, sequelize);
    this.goalService = new GoalService(userId, sequelize);
    this.savingsService = new SavingsService(userId, sequelize);
    this.incomeRepository = new IncomeRepository(userId, sequelize);
    this.userSettingsService = new UserSettingsService(userId, sequelize);
    this.recurrenceRepository = new RecurrenceRepository(userId, sequelize);
    this.userId = userId;
    this.sequelize = sequelize;
  }

  private async assertGoalLink({ goalId, goalRole }: GoalLink) {
    if (goalId != null && goalRole == null) {
      throw validationError('goalRole is required when goalId is set', 'goalRole');
    }
    if (goalId == null && goalRole != null) {
      throw validationError('goalId is required when goalRole is set', 'goalId');
    }
    if (goalId != null) {
      await this.goalService.assertGoalLinkable(goalId);
    }
  }

  private async assertOwnCard(cardId: string | null | undefined) {
    if (cardId != null && !(await this.cardRepository.ownsCard(cardId))) {
      throw validationError('Card not found', 'cardId');
    }
  }

  private async resolvePeriodId(
    date: Date,
    options: { transaction?: Transaction } = {}
  ): Promise<string> {
    const period = await this.periodRepository.getPeriodBy({ date }, options);
    if (period) {
      return period.id;
    }
    const created = await this.periodRepository.createPeriod(date, options);
    return created.id;
  }

  private async resolveCurrency(
    periodId: string,
    options: { transaction?: Transaction } = {}
  ): Promise<CurrencyCode> {
    return (
      (await this.incomeRepository.getCurrencyByPeriod(periodId, options)) ??
      (await this.userSettingsService.getDefaultCurrency(options))
    );
  }

  private async currencyFor(target: {
    periodId?: string;
    date?: Date;
  }): Promise<CurrencyCode> {
    const periodId =
      target.periodId ??
      (target.date
        ? (await this.periodRepository.getPeriodBy({ date: target.date }))?.id
        : undefined);
    return periodId
      ? this.resolveCurrency(periodId)
      : this.userSettingsService.getDefaultCurrency();
  }

  private async convert(
    foreign: ForeignAmountParams,
    context: { total?: number; payBefore: Date; bookCurrency: CurrencyCode }
  ): Promise<Conversion> {
    const { total, payBefore, bookCurrency } = context;
    if (foreign.currency === bookCurrency) {
      throw validationError(
        'foreignAmount currency must differ from the period currency',
        'foreignAmount'
      );
    }
    const original = parseAmount(foreign.amount, 'foreignAmount');
    if (original <= 0n) {
      throw validationError(
        `foreignAmount amount must be between 0.01 and ${MAX_AMOUNT}`,
        'foreignAmount'
      );
    }

    const rateDay = isoDay(payBefore);
    const base = {
      originalTotal: formatDecimal(original, AMOUNT_SCALE),
      originalCurrency: foreign.currency,
      fixedRate: foreign.fixedRate,
    };

    if (foreign.fixedRate) {
      const charged = parseAmount(total, 'total');
      if (charged <= 0n) {
        throw validationError(
          'total is required and must be positive when foreignAmount.fixedRate is true',
          'total'
        );
      }
      const rate = deriveRate(charged, original);
      if (rate <= 0n || rate >= MAX_RATE) {
        throw validationError('total is out of range for the foreign amount', 'total');
      }
      return {
        total: Number(formatDecimal(charged, AMOUNT_SCALE)),
        columns: {
          ...base,
          exchangeRate: formatDecimal(rate, RATE_SCALE),
          rateDate: rateDay,
          rateSource: MANUAL_SOURCE,
        },
      };
    }

    const { rate, rateDate } = await this.exchangeRates.getConversionRate(
      foreign.currency,
      bookCurrency,
      rateDay
    );
    const converted = convertAmount(original, parseDecimal(rate, RATE_SCALE));
    if (converted <= 0n) {
      throw validationError(
        'foreignAmount converts to less than 0.01',
        'foreignAmount'
      );
    }
    return {
      total: Number(formatDecimal(converted, AMOUNT_SCALE)),
      columns: {
        ...base,
        exchangeRate: rate,
        rateDate,
        rateSource: BANXICO_FIX_SOURCE,
      },
    };
  }

  private changesLedgerAmount(current: Expense, input: Partial<ExpenseInput & { payBefore: Date }>): boolean {
    const payBefore = input.payBefore ?? current.payBefore;
    return (
      (input.total !== undefined && Number(input.total) !== Number(current.total)) ||
      isoDay(payBefore) !== isoDay(current.payBefore) ||
      (input.goalRole !== undefined && input.goalRole !== current.goalRole) ||
      (input.subCategoryId !== undefined && input.subCategoryId !== current.subCategoryId) ||
      (input.currency !== undefined && input.currency !== current.currency) ||
      (input.foreignAmount != null && !this.isUnchanged(current, input.foreignAmount, input.total, payBefore))
    );
  }

  private isUnchanged(
    current: Expense,
    foreign: ForeignAmountParams,
    total: number | undefined,
    payBefore: Date
  ) {
    return (
      current.originalCurrency === foreign.currency &&
      current.fixedRate === foreign.fixedRate &&
      parseDecimal(current.originalTotal, AMOUNT_SCALE) ===
        parseAmount(foreign.amount, 'foreignAmount') &&
      isoDay(payBefore) === isoDay(current.payBefore) &&
      (!foreign.fixedRate ||
        total == null ||
        parseAmount(total, 'total') === parseDecimal(current.total, AMOUNT_SCALE))
    );
  }

  private async planForeignUpdate(
    current: Expense,
    payBefore: Date,
    total: number | undefined,
    foreign: ForeignAmountParams | null | undefined
  ): Promise<ForeignPlan> {
    const isForeign = current.originalCurrency != null;
    if (foreign === null) {
      return { patch: isForeign ? DOMESTIC_COLUMNS : {}, keepStoredTotal: false };
    }
    if (foreign === undefined && !isForeign) {
      return { patch: {}, keepStoredTotal: false };
    }

    const destination = await this.periodRepository.getPeriodBy({ date: payBefore });
    const periodChanges = destination?.id !== current.periodId;
    const bookCurrency = periodChanges
      ? await this.currencyFor({ periodId: destination?.id })
      : current.currency;
    if (isForeign && bookCurrency !== current.currency) {
      throw validationError(
        'A foreign expense cannot move to a period with another currency',
        'payBefore'
      );
    }

    if (foreign && !this.isUnchanged(current, foreign, total, payBefore)) {
      const converted = await this.convert(foreign, { total, payBefore, bookCurrency });
      return {
        patch: { total: converted.total, currency: bookCurrency, ...converted.columns },
        keepStoredTotal: false,
      };
    }
    const dateChanged = isoDay(payBefore) !== isoDay(current.payBefore);
    const currentTotal = Number(current.total);
    const totalChanged =
      current.fixedRate &&
      total != null &&
      parseAmount(total, 'total') !== parseDecimal(current.total, AMOUNT_SCALE);
    if (!dateChanged && !totalChanged) {
      return { patch: {}, keepStoredTotal: true };
    }
    const converted = await this.convert(
      {
        amount: Number(current.originalTotal),
        currency: current.originalCurrency,
        fixedRate: current.fixedRate,
      },
      { total: totalChanged ? total : currentTotal, payBefore, bookCurrency }
    );
    return {
      patch: { total: converted.total, currency: bookCurrency, ...converted.columns },
      keepStoredTotal: false,
    };
  }

  private async convertNew(input: ExpenseInput): Promise<Conversion | null> {
    if (!input.foreignAmount) {
      return null;
    }
    return this.convert(input.foreignAmount, {
      total: input.total,
      payBefore: this.requirePayBefore(input.payBefore),
      bookCurrency: await this.currencyFor({
        periodId: input.periodId,
        date: input.payBefore,
      }),
    });
  }

  private async convertSeries(
    templates: SeriesTemplate[],
    dates: Date[]
  ): Promise<(Conversion | undefined)[]> {
    return sequential(dates, async (payBefore, i) => {
      const { foreignAmount, total } = templates[i];
      if (!foreignAmount) {
        return undefined;
      }
      return this.convert(foreignAmount, {
        total,
        payBefore,
        bookCurrency: await this.currencyFor({ date: payBefore }),
      });
    });
  }

  private requirePayBefore(payBefore: Date | undefined) {
    if (!payBefore) {
      throw validationError('payBefore is required', 'payBefore');
    }
    return payBefore;
  }

  private async prepareCreate(input: ExpenseInput) {
    assertCommentLength(input.comments);
    await this.assertOwnCard(input.cardId);
    await this.assertGoalLink(input);
    const needsPeriod = !input.periodId;
    if (needsPeriod) {
      if (input.goalRole !== GoalRole.SPENDING) {
        throw validationError('periodId is required', 'periodId');
      }
      if (!input.payBefore) {
        throw validationError('payBefore is required', 'payBefore');
      }
    }

    const { foreignAmount, ...fields } = input;
    const conceptLengthMax = 100;
    const { concept, total } = fields;
    if (concept.length === 0) {
      // logger.error('Concept is empty');
      throw new Error('Concept must not be empty');
    }

    const derivesTotal = foreignAmount != null && !foreignAmount.fixedRate;
    if (!derivesTotal && (total === 0 || total < 0)) {
      // logger.error('Total bad input');
      throw new Error('Total must not be negative or zero');
    }

    if (concept.length > conceptLengthMax) {
      // logger.error('concept error');
      throw new Error(`Concept lenght must be lower than ${conceptLengthMax}`);
    }

    const savingsFundId = await this.savingsService.resolveExpenseFund({
      goalId: input.goalId ?? null,
      subCategoryId: input.subCategoryId,
      savingsFundId: input.savingsFundId,
    });
    await this.savingsService.assertOpenLedgers([{ goalId: input.goalId, savingsFundId }]);
    const converted = await this.convertNew(input);
    return {
      ...fields,
      savingsFundId,
      ...(converted && { total: converted.total, ...converted.columns }),
    };
  }

  async createExpense(input: ExpenseInput, transaction?: Transaction) {
    const write = await this.prepareCreate(input);
    if (transaction) {
      return this.writeCreatedExpense(input, write, transaction);
    }
    const owned = await this.sequelize.transaction();
    try {
      const created = await this.writeCreatedExpense(input, write, owned);
      await owned.commit();
      return created;
    } catch (error) {
      await owned.rollback();
      throw error;
    }
  }

  private async writeCreatedExpense(
    input: ExpenseInput,
    write: Awaited<ReturnType<ExpensesService['prepareCreate']>>,
    transaction: Transaction
  ) {
    const periodId = input.periodId
      ? input.periodId
      : await this.resolvePeriodId(input.payBefore, { transaction });
    const created = await this.expenseRepository.createExpense(
      {
        ...write,
        periodId,
        currency: await this.resolveCurrency(periodId, { transaction }),
      },
      { transaction }
    );
    await this.savingsService.restateExpenses([created], transaction);
    return created;
  }

  async createSplitExpense(input: ExpenseInput, share: ReimbursableShare) {
    if (input.goalId != null || input.goalRole != null) {
      throw validationError('A split expense cannot be linked to a goal', 'goalId');
    }
    if (!input.periodId) {
      throw validationError('periodId is required', 'periodId');
    }
    const { own, reimbursable } = splitExpense(input, share);
    const goal = await this.goalService.assertGoalLinkable(share.goalId);
    if (goal.kind !== GoalKind.REIMBURSABLE) {
      throw validationError('The goal must be reimbursable', 'reimbursable');
    }
    const writes = await sequential(
      [own, reimbursable].filter((part) => part != null),
      (part) => this.prepareCreate(part)
    );
    const currency = await this.resolveCurrency(input.periodId);

    const transaction = await this.sequelize.transaction();
    try {
      const created = await sequential(writes, (write) =>
        this.expenseRepository.createExpense({ ...write, currency }, { transaction })
      );
      await this.savingsService.restateExpenses(created, transaction);
      await transaction.commit();
      return created;
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }

  async updateExpense(
    id: string,
    input: Partial<ExpenseInput & { payBefore: Date }>
  ) {
    const plan = await this.planUpdate(id, input);
    const transaction = await this.sequelize.transaction();
    try {
      const updated = await this.applyUpdate(plan, transaction);
      await transaction.commit();
      return updated;
    } catch (error) {
      logger.error('Error updating expense: ' + error.message);
      await transaction.rollback();
      throw error;
    }
  }

  async planUpdate(
    id: string,
    input: Partial<ExpenseInput & { payBefore: Date }>
  ): Promise<UpdatePlan> {
    assertCommentLength(input.comments);
    const goalKeys = (['goalId', 'goalRole'] as const).filter(
      (key) => key in input && input[key] !== undefined
    );
    if (goalKeys.length === 1) {
      throw validationError(
        'goalId and goalRole must be provided together',
        goalKeys[0] === 'goalId' ? 'goalRole' : 'goalId'
      );
    }
    if (goalKeys.length === 2) {
      await this.assertGoalLink(input);
    }

    const { foreignAmount, ...sentFields } = input;
    const current = await this.expenseRepository.getExpenseState(id);
    if (!current) {
      throw new Error('Expense id not found');
    }
    if (input.cardId !== current.cardId) {
      await this.assertOwnCard(input.cardId);
    }
    const fields = { ...sentFields, ...(await this.planSavingsFund(current, input)) };
    await this.savingsService.assertLedgerEdit(
      current,
      {
        goalId: input.goalId !== undefined ? input.goalId : current.goalId,
        savingsFundId: 'savingsFundId' in fields ? fields.savingsFundId : current.savingsFundId,
      },
      this.changesLedgerAmount(current, input)
    );
    const { patch: foreignPatch, keepStoredTotal } = await this.planForeignUpdate(
      current,
      input.payBefore,
      input.total,
      foreignAmount
    );

    if (keepStoredTotal) {
      delete fields.total;
    }
    return { id, current, fields, payBefore: input.payBefore, foreignPatch };
  }

  private async planSavingsFund(
    current: Expense,
    input: Partial<ExpenseInput>
  ): Promise<{ savingsFundId?: string | null }> {
    const goalId = input.goalId !== undefined ? input.goalId : current.goalId;
    const subCategoryId = input.subCategoryId ?? current.subCategoryId;
    const sameLink = goalId === current.goalId && subCategoryId === current.subCategoryId;
    if (sameLink && (input.savingsFundId ?? null) === (current.savingsFundId ?? null)) {
      return {};
    }
    if (input.savingsFundId !== undefined) {
      return {
        savingsFundId: await this.savingsService.resolveExpenseFund({
          goalId,
          subCategoryId,
          savingsFundId: input.savingsFundId,
        }),
      };
    }
    if (sameLink) {
      return {};
    }
    const eligible =
      goalId == null && (await this.savingsService.isSavingsSubCategory(subCategoryId));
    return eligible
      ? { savingsFundId: current.savingsFundId ?? (await this.savingsService.getDefaultFund()).id }
      : { savingsFundId: null };
  }

  async applyUpdate(plan: UpdatePlan, transaction: Transaction): Promise<ExpenseDTO> {
    const updated = await this.writeUpdate(plan, transaction);
    await this.savingsService.restateExpenses([plan.current, updated], transaction);
    return updated;
  }

  async writeUpdate(
    { id, current, fields, payBefore, foreignPatch }: UpdatePlan,
    transaction: Transaction
  ): Promise<ExpenseDTO> {
    const locked = await this.expenseRepository.getExpenseState(id, { transaction, lock: true });
    if (!locked || locked.updatedAt?.getTime() !== current.updatedAt?.getTime()) {
      throw conflictError('The expense changed, try again');
    }
    const periodId = await this.resolvePeriodId(payBefore, {
      transaction,
    });

    const currentPeriodId = current.periodId;
    const currency =
      currentPeriodId && currentPeriodId !== periodId
        ? await this.resolveCurrency(periodId, { transaction })
        : undefined;

    return this.expenseRepository.updateExpense(
      id,
      {
        ...fields,
        periodId,
        ...(currency && { currency }),
        ...foreignPatch,
      },
      {
        transaction,
      }
    );
  }

  async getExpenseState(id: string, transaction?: Transaction) {
    return this.expenseRepository.getExpenseState(id, { transaction });
  }

  async applyPostedBankAmount(
    expenseId: string,
    amountCents: bigint,
    bankCurrency: CurrencyCode,
    transaction: Transaction
  ): Promise<void> {
    const current = await this.expenseRepository.getExpenseState(expenseId, {
      transaction,
      lock: true,
    });
    if (!current) {
      throw validationError('Expense not found', 'expenseId');
    }
    const dollars = dollarsFromCents(amountCents);
    if (dollars <= 0) {
      throw validationError('Total must not be negative or zero', 'total');
    }
    this.assertReducedCurrency(current, bankCurrency);
    const foreign =
      current.originalCurrency != null
        ? {
          amount: dollars,
          currency: bankCurrency,
          fixedRate: current.fixedRate,
        }
        : null;
    const charged =
      foreign?.fixedRate && current.exchangeRate != null
        ? dollarsFromCents(convertAmount(amountCents, parseDecimal(current.exchangeRate, RATE_SCALE)))
        : dollars;
    const plan = await this.planUpdate(expenseId, {
      total: charged,
      payBefore: current.payBefore,
      concept: current.concept,
      subCategoryId: current.subCategoryId,
      cardId: current.cardId,
      comments: current.comments,
      ...(foreign && { foreignAmount: foreign }),
    });
    await this.applyUpdate(plan, transaction);
    await this.assertStoredAmount(expenseId, amountCents, transaction);
  }

  async applyBankRefund(
    expenseId: string,
    refundCents: bigint,
    refundCurrency: CurrencyCode,
    postedOn: string,
    transaction: Transaction
  ): Promise<void> {
    const current = await this.expenseRepository.getExpenseState(expenseId, {
      transaction,
      lock: true,
    });
    if (!current) {
      throw validationError('Expense not found', 'expenseId');
    }
    this.assertReducedCurrency(current, refundCurrency);
    const foreignSame = current.originalCurrency != null;
    const baseCents = foreignSame
      ? centsOf(current.originalTotal ?? 0)
      : centsOf(Number(current.total));
    if (refundCents > baseCents) {
      throw validationError('The refund is larger than the expense', 'amount');
    }
    const remaining = baseCents - refundCents;
    const comments = appendRefundComment(current.comments, refundNote(refundCents, postedOn));
    if (remaining === 0n) {
      const updated = await this.expenseRepository.updateExpense(
        expenseId,
        {
          comments,
          total: 0,
          ...(foreignSame && { originalTotal: '0.00' }),
        },
        { transaction }
      );
      await this.savingsService.restateExpenses([current, updated], transaction);
      await this.assertStoredAmount(expenseId, 0n, transaction);
      return;
    }
    const dollars = dollarsFromCents(remaining);
    const foreign = foreignSame
      ? {
        amount: dollars,
        currency: refundCurrency,
        fixedRate: current.fixedRate,
      }
      : null;
    const charged =
      foreign?.fixedRate && current.exchangeRate != null
        ? dollarsFromCents(convertAmount(remaining, parseDecimal(current.exchangeRate, RATE_SCALE)))
        : dollars;
    const plan = await this.planUpdate(expenseId, {
      total: charged,
      payBefore: current.payBefore,
      concept: current.concept,
      subCategoryId: current.subCategoryId,
      cardId: current.cardId,
      comments,
      ...(foreign && { foreignAmount: foreign }),
    });
    await this.applyUpdate(plan, transaction);
    await this.assertStoredAmount(expenseId, remaining, transaction);
  }

  private async assertStoredAmount(
    expenseId: string,
    expected: bigint,
    transaction: Transaction
  ): Promise<void> {
    const after = await this.expenseRepository.getExpenseState(expenseId, { transaction });
    if (!after) {
      throw validationError('Expense not found', 'expenseId');
    }
    const stored =
      after.originalCurrency != null
        ? centsOf(after.originalTotal ?? 0)
        : centsOf(Number(after.total));
    if (stored !== expected) {
      throw validationError('The expense amount was not updated', 'amount');
    }
  }

  private assertReducedCurrency(
    current: Expense,
    currency: CurrencyCode
  ): void {
    const reduced = (current.originalCurrency ?? current.currency).trim();
    if (reduced !== currency.trim()) {
      throw validationError('The bank currency does not match the expense amount', 'amount');
    }
  }

  async ignoreBankLinks(expenseId: string, transaction: Transaction): Promise<void> {
    await this.bankTransactions.ignoreLiveLinks({ expenseId }, { transaction });
  }

  async deleteExpense(id: string) {
    const transaction = await this.sequelize.transaction();
    try {
      const current = await this.expenseRepository.getExpenseState(id, { transaction, lock: true });
      await this.ignoreBankLinks(id, transaction);
      const deleted = await this.expenseRepository.deleteExpense(id, { transaction });
      await this.savingsService.restateExpenses(current ? [current] : [], transaction);
      await transaction.commit();
      return deleted;
    } catch (error) {
      await transaction.rollback();
      throw error;
    }
  }

  async getAllExpenses(queryOptions?: FindOptions) {
    return this.expenseRepository.getAllExpenses(queryOptions);
  }

  async getExpensesByPeriod(
    periodId?: string,
    startDate?: Date,
    endDate?: Date,
    subCategoryIds?: string[]
  ) {
    const parsedStartDate = startDate ? new Date(startDate) : undefined;
    const parsedEndDate = endDate ? new Date(endDate) : undefined;

    const expenses = await this.expenseRepository.getExpensesByPeriod(
      periodId,
      parsedStartDate,
      parsedEndDate,
      subCategoryIds
    );

    const expensesTotal = this.calculateTotal(expenses);

    return {
      expenses,
      expensesTotal,
    };
  }

  async getExpensesGroupedExpenses(
    periodId?: string,
    startDate?: Date,
    endDate?: Date
  ) {
    const parsedStartDate = startDate ? new Date(startDate) : undefined;
    const parsedEndDate = endDate ? new Date(endDate) : undefined;

    const groupedExpenses = await this.expenseRepository.getGroupedExpenses(
      periodId,
      parsedStartDate,
      parsedEndDate
    );

    const expensesTotal = groupedExpenses.reduce(
      (acc, groupedExpense) => acc + groupedExpense.total,
      0
    );

    return {
      expenses: groupedExpenses,
      expensesTotal,
    };
  }

  async getExpensesByCategory(
    periodId?: string,
    startDate?: Date,
    endDate?: Date,
    subCategoryIds?: string[],
    cardId?: string
  ) {
    const parsedStartDate = startDate ? new Date(startDate) : undefined;
    const parsedEndDate = endDate ? new Date(endDate) : undefined;

    return this.expenseRepository.getExpensesByCategory(
      periodId,
      parsedStartDate,
      parsedEndDate,
      subCategoryIds,
      cardId
    );
  }

  async getExpenseById(id: string) {
    return this.expenseRepository.getExpenseByPK(id);
  }

  async createFixedExpenses(input: FixedExpenseInput) {
    assertCommentLength(input.comment);
    assertRepetitions(input.numberOfRepetitions, 'numberOfRepetitions');
    await this.assertOwnCard(input.cardId);
    await this.assertGoalLink(input);
    const savingsFundId = await this.savingsService.resolveExpenseFund({
      goalId: input.goalId ?? null,
      subCategoryId: input.subCategoryId,
      savingsFundId: input.savingsFundId,
    });

    const splitsTotal = input.amountMode === SeriesAmountMode.TOTAL;
    const template = { ...input, savingsFundId };
    const templates = splitsTotal
      ? splitSeriesTemplate(template, input.numberOfRepetitions)
      : Array.from({ length: input.numberOfRepetitions }, () => template);
    const planned = await this.planSeries(
      templates,
      seriesDates(input.payBefore, input.frequency, input.numberOfRepetitions)
    );

    const transaction = await this.sequelize.transaction();
    try {
      const recurrence = await this.recurrenceRepository.create(
        input.frequency,
        splitsTotal ? seriesAmount(input) : null,
        { transaction }
      );
      const expenses = await this.createSeriesExpenses(
        planned,
        { recurrenceId: recurrence.id, firstIndex: 0 },
        transaction
      );
      await this.savingsService.restateExpenses(expenses, transaction);

      await transaction.commit();
      logger.info(
        `Created ${expenses.length} fixed expenses (${input.frequency})`
      );
      return expenses;
    } catch (error) {
      await transaction.rollback();
      logger.error('Error creating fixed expenses: ' + error.message);
      throw error;
    }
  }

  async planSeriesExtension(templates: SeriesTemplate[], dates: Date[]): Promise<PlannedExpense[]> {
    const open = await Promise.all(
      templates.map(async (template) =>
        template.savingsFundId == null
          ? template
          : { ...template, savingsFundId: await this.savingsService.openFundOrDefault(template.savingsFundId) }
      )
    );
    return this.planSeries(open, dates);
  }

  async planSeries(
    templates: SeriesTemplate[],
    dates: Date[]
  ): Promise<PlannedExpense[]> {
    const fundIds = new Set(templates.map((template) => template.savingsFundId).filter((id) => id != null));
    await Promise.all(
      [...fundIds].map((fundId) => this.savingsService.assertAssignableFund(fundId, 'savingsFundId'))
    );
    await this.savingsService.assertOpenLedgers(templates);
    const conversions = await this.convertSeries(templates, dates);
    return dates.map((payBefore, i) => ({
      payBefore,
      template: templates[i],
      conversion: conversions[i],
    }));
  }

  async createSeriesExpenses(
    planned: PlannedExpense[],
    { recurrenceId, firstIndex }: SeriesLink,
    transaction: Transaction
  ): Promise<ExpenseDTO[]> {
    return sequential(planned, async ({ payBefore, template, conversion }, i) => {
      const periodId = await this.resolvePeriodId(payBefore, { transaction });
      return this.expenseRepository.createExpense(
        {
          concept: template.concept,
          total: template.total,
          ...(conversion && {
            total: conversion.total,
            ...conversion.columns,
          }),
          currency: await this.resolveCurrency(periodId, { transaction }),
          cardId: template.cardId,
          periodId,
          categoryId: template.categoryId,
          subCategoryId: template.subCategoryId,
          comments: template.comment,
          goalId: template.goalId ?? null,
          goalRole: template.goalRole ?? null,
          savingsFundId: template.savingsFundId ?? null,
          payBefore,
          recurrenceId,
          recurrenceIndex: firstIndex + i,
        },
        { transaction }
      );
    });
  }

  calculateTotal(expenses: ExpenseDTO[]) {
    return expenses.reduce((acc, expense) => acc + expense.total, 0);
  }
}
