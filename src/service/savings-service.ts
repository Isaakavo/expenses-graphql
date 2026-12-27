import { GraphQLError } from 'graphql';
import { Sequelize, Transaction } from 'sequelize';
import {
  CurrencyCode,
  GoalRole,
  SavingsDirection,
  SavingsMovementKind,
  SavingsMovementSource,
} from '../generated/graphql.js';
import {
  SavingsFundDTO,
  SavingsLedgerDTO,
  SavingsMovementDTO,
  SavingsSummaryDTO,
} from '../dto/index.js';
import { SubCategory } from '../models/index.js';
import { SavingsMovement } from '../models/savings-movement.js';
import {
  SavingsFundRepository,
  SavingsFundWrite,
  savingsFundNotFound,
} from '../repository/savings-fund-repository.js';
import {
  FundExpenseRow,
  FundReimbursementRow,
  SavingsLedgerRepository,
  savingsMovementNotFound,
} from '../repository/savings-ledger-repository.js';
import {
  AMOUNT_SCALE,
  convertAmount,
  deriveRate,
  formatDecimal,
  parseDecimal,
  RATE_SCALE,
} from '../utils/decimal.js';
import { assertIsoDate, isoDay } from '../utils/iso-date.js';
import {
  accrueInterest,
  balanceOn,
  closedMonthsSince,
  LedgerLine,
  monthStart,
  nextMonth,
  summarize,
} from '../utils/savings-ledger.js';
import { validationError } from '../utils/validation-error.js';
import {
  applyRates,
  ConvertibleAmount,
  convertAmounts,
  lacksRates,
  resolveRates,
} from './currency-conversion.js';
import {
  ExchangeRateService,
  exchangeRateService,
} from './exchange-rate-service.js';
import { UserSettingsService } from './user-settings-service.js';

const DEFAULT_FUND_NAME = 'Ahorros';
const SAVINGS_SUB_CATEGORY = 'SAVINGS';
const MAX_NAME_LENGTH = 100;
const MAX_AMOUNT = 9999999999.99;
const MAX_COMMENT_LENGTH = 255;
const MAX_RATE_PERCENT = 100;
const RATE_DIGITS = 6;
const MAX_ACCRUAL_ATTEMPTS = 3;

export type CreateFundInput = {
  name: string;
  currency: CurrencyCode;
  openingBalance: number;
  openingDate: string;
  annualRate?: number | null;
  isDefault?: boolean | null;
};

export type UpdateFundInput = {
  id: string;
  name?: string | null;
  annualRate?: number | null;
  isDefault?: boolean | null;
  openingBalance?: number | null;
  openingDate?: string | null;
};

export type AddMovementInput = {
  fundId: string;
  kind: SavingsMovementKind;
  direction?: SavingsDirection | null;
  amount: number;
  date: string;
  comment?: string | null;
};

export type UpdateMovementInput = {
  id: string;
  amount: number;
  date: string;
  comment?: string | null;
  direction?: SavingsDirection | null;
};

export type TransferInput = {
  fromFundId: string;
  toFundId: string;
  amount: number;
  toAmount?: number | null;
  date: string;
  comment?: string | null;
};

export type ReconcileInput = {
  fundId: string;
  actualBalance: number;
  date?: string | null;
  kind: SavingsMovementKind;
  comment?: string | null;
};

export type LedgerLink = {
  goalId?: string | null;
  savingsFundId?: string | null;
};

export type LedgerExpenseRef = LedgerLink & { payBefore: Date };

export type ExpenseFundLink = {
  goalId: string | null;
  subCategoryId: string;
  savingsFundId?: string | null;
};

type StartedFund = SavingsFundDTO & { openingBalance: string; openingDate: string };

type FundRows = {
  expenses: FundExpenseRow[];
  reimbursements: FundReimbursementRow[];
  manual: SavingsMovement[];
};

const fundInUse = (message: string) =>
  new GraphQLError(message, { extensions: { code: 'SAVINGS_FUND_IN_USE' } });

const fundHasBalance = () =>
  new GraphQLError('Move the balance to another fund before archiving it', {
    extensions: { code: 'SAVINGS_FUND_HAS_BALANCE' },
  });

const fundNotStarted = () =>
  new GraphQLError('Set the opening balance of the fund first', {
    extensions: { code: 'SAVINGS_FUND_NOT_STARTED' },
  });

const isStarted = (fund: SavingsFundDTO): fund is StartedFund =>
  fund.openingBalance != null && fund.openingDate != null;

const toCents = (value: number, argumentName: string, { allowZero = false } = {}): bigint => {
  const valid =
    Number.isFinite(value) && (allowZero ? value >= 0 : value > 0) && value <= MAX_AMOUNT;
  if (!valid) {
    throw validationError(
      `${argumentName} must be ${allowZero ? 'at least 0' : 'greater than 0'} and at most ${MAX_AMOUNT}`,
      argumentName
    );
  }
  return parseDecimal(value, AMOUNT_SCALE);
};

const toDecimal = (cents: bigint) => formatDecimal(cents, AMOUNT_SCALE);

const normalizeComment = (comment?: string | null): string | null => {
  const trimmed = comment?.trim() || null;
  if (trimmed != null && trimmed.length > MAX_COMMENT_LENGTH) {
    throw validationError(`comment must be at most ${MAX_COMMENT_LENGTH} characters`, 'comment');
  }
  return trimmed;
};

const normalizeName = (name: string): string => {
  const trimmed = name.trim();
  if (trimmed.length < 1 || trimmed.length > MAX_NAME_LENGTH) {
    throw validationError(`Name must be between 1 and ${MAX_NAME_LENGTH} characters`, 'name');
  }
  return trimmed;
};

const toRateFraction = (percent: number | null): string | null => {
  if (percent == null) {
    return null;
  }
  if (!Number.isFinite(percent) || percent < 0 || percent > MAX_RATE_PERCENT) {
    throw validationError(
      `annualRate must be between 0 and ${MAX_RATE_PERCENT}`,
      'annualRate'
    );
  }
  return formatDecimal(parseDecimal(percent, RATE_DIGITS - 2), RATE_DIGITS);
};

const sameRate = (a: string | null, b: string | null) =>
  a == null || b == null ? a === b : Number(a) === Number(b);

const directionOf = (kind: SavingsMovementKind, direction?: SavingsDirection | null) => {
  switch (kind) {
  case SavingsMovementKind.DEPOSIT:
  case SavingsMovementKind.INTEREST:
    return SavingsDirection.IN;
  case SavingsMovementKind.WITHDRAWAL:
    return SavingsDirection.OUT;
  case SavingsMovementKind.ADJUSTMENT:
    if (direction == null) {
      throw validationError('direction is required for adjustments', 'direction');
    }
    return direction;
  }
};

const sourceOfManual = (movement: SavingsMovement): SavingsMovementSource =>
  movement.kind as SavingsMovementSource;

const byDate = (a: SavingsMovementDTO, b: SavingsMovementDTO) =>
  a.date.localeCompare(b.date) || a.createdAt.getTime() - b.createdAt.getTime();

const asLine = (movement: SavingsMovementDTO): LedgerLine => ({
  date: movement.date,
  direction: movement.direction,
  amount: movement.amount,
});

const restateFrom = (movement: SavingsMovement, dates: string[]): string =>
  movement.auto && movement.periodMonth != null ? nextMonth(movement.periodMonth) : monthStart([...dates].sort()[0]);

export class SavingsService {
  fundRepository: SavingsFundRepository;
  ledgerRepository: SavingsLedgerRepository;
  userSettingsService: UserSettingsService;
  exchangeRates: ExchangeRateService = exchangeRateService;
  today: () => Date;

  constructor(userId: string, sequelize: Sequelize, today: () => Date = () => new Date()) {
    this.fundRepository = new SavingsFundRepository(userId, sequelize);
    this.ledgerRepository = new SavingsLedgerRepository(userId, sequelize);
    this.userSettingsService = new UserSettingsService(userId, sequelize);
    this.today = today;
  }

  todayIso(): string {
    return isoDay(this.today());
  }

  async getFunds(includeArchived = false): Promise<SavingsFundDTO[]> {
    return this.fundRepository.getFunds(includeArchived);
  }

  async getDefaultFund(): Promise<SavingsFundDTO> {
    return this.fundRepository.getOrCreateDefaultFund(DEFAULT_FUND_NAME, () =>
      this.userSettingsService.getDefaultCurrency()
    );
  }

  async getFund(id: string): Promise<SavingsFundDTO> {
    const fund = await this.fundRepository.getFundByPk(id);
    if (!fund) {
      throw savingsFundNotFound();
    }
    return fund;
  }

  async assertAssignableFund(id: string, argumentName: string): Promise<SavingsFundDTO> {
    const fund = await this.fundRepository.getFundByPk(id);
    if (!fund) {
      throw validationError('Savings fund not found', argumentName);
    }
    if (fund.archived) {
      throw validationError('The savings fund is archived', argumentName);
    }
    return fund;
  }

  async openFundOrDefault(id: string): Promise<string> {
    const fund = await this.fundRepository.getFundByPk(id);
    return fund != null && !fund.archived ? fund.id : (await this.getDefaultFund()).id;
  }

  private async getStartedFund(id: string, argumentName = 'fundId'): Promise<StartedFund> {
    const fund = await this.assertAssignableFund(id, argumentName);
    if (!isStarted(fund)) {
      throw fundNotStarted();
    }
    return fund;
  }

  private assertOnOrAfterOpening(fund: StartedFund, date: string) {
    if (date < fund.openingDate) {
      throw validationError('date must be on or after the opening date of the fund', 'date');
    }
  }

  async isSavingsSubCategory(subCategoryId: string): Promise<boolean> {
    const subCategory = await SubCategory.findByPk(subCategoryId, { attributes: ['name'] });
    return subCategory?.name === SAVINGS_SUB_CATEGORY;
  }

  private async isFundEligible(link: ExpenseFundLink): Promise<boolean> {
    return link.goalId == null && this.isSavingsSubCategory(link.subCategoryId);
  }

  async resolveExpenseFund(link: ExpenseFundLink): Promise<string | null> {
    const eligible = await this.isFundEligible(link);
    if (link.savingsFundId === undefined) {
      return eligible ? (await this.getDefaultFund()).id : null;
    }
    if (link.savingsFundId === null) {
      return null;
    }
    if (!eligible) {
      throw validationError(
        'Only SAVINGS expenses without a goal belong to a savings fund',
        'savingsFundId'
      );
    }
    return (await this.assertAssignableFund(link.savingsFundId, 'savingsFundId')).id;
  }

  private async loadFundRows(
    fund: StartedFund,
    options: { transaction?: Transaction } = {}
  ): Promise<FundRows> {
    const [expenses, reimbursements, manual] = await Promise.all([
      this.ledgerRepository.getFundExpenses(fund.id, fund.openingDate, options),
      this.ledgerRepository.getFundReimbursements(fund.id, fund.openingDate, options),
      this.ledgerRepository.getMovements(fund.id, options),
    ]);
    return { expenses, reimbursements, manual };
  }

  private amountItems(fund: StartedFund, { expenses, reimbursements }: FundRows): ConvertibleAmount[] {
    return [
      ...expenses.map((row) => ({
        key: `expense:${row.id}`,
        amount: row.total,
        currency: row.currency,
        originalAmount: row.originalTotal,
        originalCurrency: row.originalCurrency,
        date: isoDay(row.payBefore),
        target: fund.currency,
      })),
      ...reimbursements.map((row) => ({
        key: `reimbursement:${row.id}`,
        amount: row.amount,
        currency: row.goalCurrency,
        originalAmount: null,
        originalCurrency: null,
        date: row.receivedOn,
        target: fund.currency,
      })),
    ];
  }

  private async collectMovements(
    fund: StartedFund,
    options: { transaction?: Transaction } = {}
  ): Promise<SavingsMovementDTO[]> {
    const rows = await this.loadFundRows(fund, options);
    const amounts = await convertAmounts(this.exchangeRates, this.amountItems(fund, rows));
    return this.toMovements(fund, rows, amounts, options);
  }

  private async toMovements(
    fund: StartedFund,
    { expenses, reimbursements, manual }: FundRows,
    amounts: Map<string, bigint | null>,
    options: { transaction?: Transaction } = {}
  ): Promise<SavingsMovementDTO[]> {
    const counterparts = await this.ledgerRepository.getCounterparts(
      manual.filter((movement) => movement.transferId).map((movement) => movement.transferId),
      options
    );

    const fromExpense = (row: FundExpenseRow): SavingsMovementDTO => {
      const spending = row.goalRole === GoalRole.SPENDING;
      const source = (() => {
        if (row.goalId == null) return SavingsMovementSource.SAVINGS_EXPENSE;
        return spending ? SavingsMovementSource.GOAL_SPENDING : SavingsMovementSource.GOAL_CONTRIBUTION;
      })();
      return {
        id: row.id,
        fundId: fund.id,
        source,
        direction: spending ? SavingsDirection.OUT : SavingsDirection.IN,
        amount: amounts.get(`expense:${row.id}`) ?? null,
        date: isoDay(row.payBefore),
        concept: row.concept,
        comment: row.comment,
        expenseId: row.id,
        goalId: row.goalId,
        goalName: row.goalName,
        transferId: null,
        counterpartFundId: null,
        exchangeRate: null,
        auto: false,
        editable: false,
        createdAt: row.createdAt,
      };
    };

    const fromReimbursement = (row: FundReimbursementRow): SavingsMovementDTO => ({
      id: row.id,
      fundId: fund.id,
      source: SavingsMovementSource.REIMBURSEMENT,
      direction: SavingsDirection.IN,
      amount: amounts.get(`reimbursement:${row.id}`) ?? null,
      date: row.receivedOn,
      concept: row.goalName,
      comment: row.comment,
      expenseId: null,
      goalId: row.goalId,
      goalName: row.goalName,
      transferId: null,
      counterpartFundId: null,
      exchangeRate: null,
      auto: false,
      editable: false,
      createdAt: row.createdAt,
    });

    const fromManual = (movement: SavingsMovement): SavingsMovementDTO => ({
      id: movement.id,
      fundId: fund.id,
      source: sourceOfManual(movement),
      direction: movement.direction as SavingsDirection,
      amount: parseDecimal(movement.amount, AMOUNT_SCALE),
      date: movement.occurredOn,
      concept: null,
      comment: movement.comment,
      expenseId: null,
      goalId: null,
      goalName: null,
      transferId: movement.transferId,
      counterpartFundId:
        counterparts.find(
          (other) => other.transferId === movement.transferId && other.id !== movement.id
        )?.fundId ?? null,
      exchangeRate: movement.exchangeRate,
      auto: movement.auto,
      editable: true,
      createdAt: movement.createdAt,
    });

    return [
      ...expenses.map(fromExpense),
      ...reimbursements.map(fromReimbursement),
      ...manual.map(fromManual),
    ].sort(byDate);
  }

  private async accrue(snapshot: SavingsFundDTO, attempt = 0): Promise<void> {
    const accrues = (fund: SavingsFundDTO | null): fund is StartedFund =>
      fund != null && isStarted(fund) && fund.annualRate != null && Number(fund.annualRate) !== 0;
    const pending = async (fund: StartedFund, transaction?: Transaction) => {
      const openingMonth = monthStart(fund.openingDate);
      const from =
        fund.interestSince != null && fund.interestSince > openingMonth ? fund.interestSince : openingMonth;
      const accrued = new Set(await this.ledgerRepository.getAccruedMonths(fund.id, { transaction }));
      return closedMonthsSince(from, this.todayIso()).filter((month) => !accrued.has(month));
    };
    if (!accrues(snapshot) || (await pending(snapshot)).length === 0) {
      return;
    }
    const rates = await resolveRates(
      this.exchangeRates,
      this.amountItems(snapshot, await this.loadFundRows(snapshot))
    );

    const changed = await this.ledgerRepository.withFundLock(snapshot.id, async (transaction) => {
      const fund = await this.fundRepository.getFundByPk(snapshot.id, { transaction });
      if (!accrues(fund)) {
        return null;
      }
      const months = await pending(fund, transaction);
      if (months.length === 0) {
        return null;
      }
      const rows = await this.loadFundRows(fund, { transaction });
      const items = this.amountItems(fund, rows);
      if (attempt < MAX_ACCRUAL_ATTEMPTS - 1 && lacksRates(items, rates)) {
        return fund;
      }
      const lines = (await this.toMovements(fund, rows, applyRates(items, rates), { transaction })).map(asLine);
      const posts = accrueInterest(
        parseDecimal(fund.openingBalance, AMOUNT_SCALE),
        lines,
        months,
        fund.annualRate
      );
      await posts.reduce(
        (chain, post) =>
          chain.then(() =>
            this.ledgerRepository
              .createMovement(
                {
                  fundId: fund.id,
                  kind: 'INTEREST',
                  direction: 'IN',
                  amount: toDecimal(post.amount),
                  occurredOn: post.date,
                  comment: null,
                  auto: true,
                  periodMonth: post.periodMonth,
                },
                { transaction }
              )
              .then(() => undefined)
          ),
        Promise.resolve()
      );
      return null;
    });
    if (changed != null) {
      await this.accrue(changed, attempt + 1);
    }
  }

  async getLedger(fundId: string): Promise<SavingsLedgerDTO> {
    const fund = await this.getFund(fundId);
    if (!isStarted(fund)) {
      return { fund, movements: [] };
    }
    await this.accrue(fund);
    return { fund, movements: await this.collectMovements(fund) };
  }

  async getSummary(fundId: string): Promise<SavingsSummaryDTO | null> {
    const { fund, movements } = await this.getLedger(fundId);
    if (!isStarted(fund)) {
      return null;
    }
    return summarize(
      parseDecimal(fund.openingBalance, AMOUNT_SCALE),
      movements.map(asLine),
      this.todayIso()
    );
  }

  async createFund(input: CreateFundInput): Promise<SavingsFundDTO> {
    const openingDate = assertIsoDate(input.openingDate, 'openingDate');
    if (openingDate > this.todayIso()) {
      throw validationError('openingDate cannot be in the future', 'openingDate');
    }
    return this.fundRepository.createFund(
      {
        name: normalizeName(input.name),
        currency: input.currency,
        openingBalance: toDecimal(toCents(input.openingBalance, 'openingBalance', { allowZero: true })),
        openingDate,
        annualRate: toRateFraction(input.annualRate ?? null),
        interestSince: monthStart(openingDate),
      },
      input.isDefault === true
    );
  }

  private async openingPatch(
    fund: SavingsFundDTO,
    input: UpdateFundInput
  ): Promise<SavingsFundWrite> {
    const hasBalance = input.openingBalance != null;
    const hasDate = input.openingDate != null;
    if (!hasBalance && !hasDate) {
      return {};
    }
    if (hasBalance !== hasDate) {
      throw validationError(
        'openingBalance and openingDate must be sent together',
        hasBalance ? 'openingDate' : 'openingBalance'
      );
    }
    const openingDate = assertIsoDate(input.openingDate, 'openingDate');
    if (openingDate > this.todayIso()) {
      throw validationError('openingDate cannot be in the future', 'openingDate');
    }
    const earliest = await this.ledgerRepository.earliestMovementDate(fund.id);
    if (earliest != null && earliest < openingDate) {
      throw validationError(
        'The fund has movements before that date',
        'openingDate'
      );
    }
    const openingBalance = toDecimal(toCents(input.openingBalance, 'openingBalance', { allowZero: true }));
    if (
      isStarted(fund) &&
      fund.openingDate === openingDate &&
      parseDecimal(fund.openingBalance, AMOUNT_SCALE) === parseDecimal(openingBalance, AMOUNT_SCALE)
    ) {
      return {};
    }
    return {
      openingBalance,
      openingDate,
      interestSince: monthStart(openingDate),
    };
  }

  private newRate(fund: SavingsFundDTO, input: UpdateFundInput): SavingsFundWrite {
    if (!('annualRate' in input) || input.annualRate === undefined) {
      return {};
    }
    const annualRate = toRateFraction(input.annualRate);
    return sameRate(annualRate, fund.annualRate) ? {} : { annualRate };
  }

  private async deleteRestatable(fundId: string, from: string, transaction: Transaction): Promise<void> {
    const fund = await this.fundRepository.getFundByPk(fundId, { transaction });
    const since = fund?.interestSince != null && fund.interestSince > from ? fund.interestSince : from;
    await this.ledgerRepository.deleteAutoInterest(fundId, { from: since, uneditedOnly: true }, { transaction });
  }

  private async restating<T>(
    fromByFund: Map<string, string>,
    write: (transaction: Transaction) => Promise<T>,
    outer?: Transaction
  ): Promise<T> {
    return this.ledgerRepository.withFundLock(
      [...fromByFund.keys()],
      async (transaction) => {
        const result = await write(transaction);
        await [...fromByFund].reduce(
          (chain, [fundId, from]) => chain.then(() => this.deleteRestatable(fundId, from, transaction)),
          Promise.resolve()
        );
        return result;
      },
      outer
    );
  }

  private async restatingInterest<T>(
    fundIds: string[],
    from: string,
    write: (transaction: Transaction) => Promise<T>
  ): Promise<T> {
    return this.restating(new Map(fundIds.map((fundId) => [fundId, from])), write);
  }

  private async restateSince(entries: [string | null, string][], transaction?: Transaction): Promise<void> {
    const fromByFund = entries.reduce((earliest, [fundId, date]) => {
      const month = monthStart(date);
      const current = earliest.get(fundId);
      if (fundId != null && (current == null || month < current)) {
        earliest.set(fundId, month);
      }
      return earliest;
    }, new Map<string, string>());
    if (fromByFund.size > 0) {
      await this.restating(fromByFund, async () => undefined, transaction);
    }
  }

  async restateFor(
    fundIds: (string | null | undefined)[],
    fromDate: string,
    transaction?: Transaction
  ): Promise<void> {
    await this.restateSince(
      fundIds.map((fundId): [string | null, string] => [fundId ?? null, fromDate]),
      transaction
    );
  }

  private async ledgerFundsOf(links: LedgerLink[], transaction?: Transaction): Promise<(string | null)[]> {
    const goalIds = [...new Set(links.map((link) => link.goalId).filter((goalId) => goalId != null))];
    const goalFunds = await this.ledgerRepository.getGoalFunds(goalIds, { transaction });
    return links.map((link) =>
      link.goalId != null ? goalFunds.get(link.goalId) ?? null : link.savingsFundId ?? null
    );
  }

  async restateExpenses(expenses: LedgerExpenseRef[], transaction?: Transaction): Promise<void> {
    const fundIds = await this.ledgerFundsOf(expenses, transaction);
    await this.restateSince(
      expenses.map((expense, i): [string | null, string] => [fundIds[i], isoDay(expense.payBefore)]),
      transaction
    );
  }

  async assertOpenLedgers(links: LedgerLink[]): Promise<void> {
    const fundIds = await this.ledgerFundsOf(links);
    const funds = await Promise.all(
      fundIds.map((fundId) => (fundId == null ? null : this.fundRepository.getFundByPk(fundId)))
    );
    const closed = links.find((_, i) => funds[i]?.archived === true);
    if (closed) {
      throw validationError('The savings fund is archived', closed.goalId != null ? 'goalId' : 'savingsFundId');
    }
  }

  async assertLedgerEdit(current: LedgerLink, target: LedgerLink, changesAmount: boolean): Promise<void> {
    const [currentFundId, targetFundId] = await this.ledgerFundsOf([current, target]);
    if (targetFundId == null || (targetFundId === currentFundId && !changesAmount)) {
      return;
    }
    const fund = await this.fundRepository.getFundByPk(targetFundId);
    if (fund?.archived === true) {
      throw validationError('The savings fund is archived', target.goalId != null ? 'goalId' : 'savingsFundId');
    }
  }

  private async ratePatch(fund: SavingsFundDTO, input: UpdateFundInput): Promise<SavingsFundWrite> {
    if (!('annualRate' in input) || input.annualRate === undefined) {
      return {};
    }
    const annualRate = toRateFraction(input.annualRate);
    if (sameRate(annualRate, fund.annualRate)) {
      return {};
    }
    await this.accrue(fund);
    return { annualRate, interestSince: monthStart(this.todayIso()) };
  }

  async updateFund(input: UpdateFundInput): Promise<SavingsFundDTO> {
    const fund = await this.getFund(input.id);
    if (input.isDefault === false && fund.isDefault) {
      throw validationError('Choose another default fund instead', 'isDefault');
    }
    if (input.isDefault === true && fund.archived) {
      throw validationError('An archived fund cannot be the default', 'isDefault');
    }
    const opening = await this.openingPatch(fund, input);
    const reopened = opening.openingDate != null && isStarted(fund);
    const patch: SavingsFundWrite = {
      ...(input.name != null && { name: normalizeName(input.name) }),
      ...(reopened
        ? { ...this.newRate(fund, input), ...opening }
        : { ...(await this.ratePatch(fund, input)), ...opening }),
    };

    const updated = reopened
      ? await this.ledgerRepository.withFundLock(fund.id, async (transaction) => {
        await this.ledgerRepository.deleteAutoInterest(fund.id, {}, { transaction });
        return this.fundRepository.updateFund(fund.id, patch, { transaction });
      })
      : Object.keys(patch).length > 0
        ? await this.fundRepository.updateFund(fund.id, patch)
        : fund;
    return input.isDefault === true && !fund.isDefault
      ? this.fundRepository.makeDefault(fund.id)
      : updated;
  }

  async archiveFund(id: string): Promise<SavingsFundDTO> {
    const fund = await this.getFund(id);
    if (fund.isDefault) {
      throw validationError('Choose another default fund before archiving this one', 'id');
    }
    if (fund.archived) {
      return fund;
    }
    if ((await this.ledgerRepository.countFundGoals(id, this.todayIso())) > 0) {
      throw fundInUse('Move or close the goals of this fund before archiving it');
    }
    const summary = await this.getSummary(id);
    if (summary && (summary.balance !== 0n || summary.scheduled !== 0n)) {
      throw fundHasBalance();
    }
    return this.fundRepository.setArchived(id, true);
  }

  async unarchiveFund(id: string): Promise<SavingsFundDTO> {
    const fund = await this.getFund(id);
    if (!fund.archived) {
      return fund;
    }
    return this.fundRepository.setArchived(id, false);
  }

  async deleteFund(id: string): Promise<boolean> {
    const fund = await this.getFund(id);
    if (fund.isDefault) {
      throw validationError('Choose another default fund before deleting this one', 'id');
    }
    const [goals, expenses, movements] = await Promise.all([
      this.ledgerRepository.countFundGoals(id),
      this.ledgerRepository.countFundExpenses(id),
      this.ledgerRepository.countFundMovements(id),
    ]);
    if (goals + expenses + movements > 0) {
      throw fundInUse('A fund with goals, expenses or movements cannot be deleted, archive it instead');
    }
    return this.fundRepository.deleteFund(id);
  }

  async toMovementDTO(movement: SavingsMovement): Promise<SavingsMovementDTO> {
    const fund = await this.getFund(movement.fundId);
    if (!isStarted(fund)) {
      throw fundNotStarted();
    }
    const counterpart = movement.transferId
      ? (await this.ledgerRepository.getCounterparts([movement.transferId])).find(
        (other) => other.id !== movement.id
      )
      : null;
    return {
      id: movement.id,
      fundId: movement.fundId,
      source: sourceOfManual(movement),
      direction: movement.direction as SavingsDirection,
      amount: parseDecimal(movement.amount, AMOUNT_SCALE),
      date: movement.occurredOn,
      concept: null,
      comment: movement.comment,
      expenseId: null,
      goalId: null,
      goalName: null,
      transferId: movement.transferId,
      counterpartFundId: counterpart?.fundId ?? null,
      exchangeRate: movement.exchangeRate,
      auto: movement.auto,
      editable: true,
      createdAt: movement.createdAt,
    };
  }

  async addMovement(input: AddMovementInput): Promise<SavingsMovementDTO> {
    const fund = await this.getStartedFund(input.fundId);
    const date = assertIsoDate(input.date, 'date');
    this.assertOnOrAfterOpening(fund, date);
    const kind = input.kind;
    const direction = directionOf(kind, input.direction);
    const amount = toDecimal(toCents(input.amount, 'amount'));
    const comment = normalizeComment(input.comment);
    const movement = await this.restatingInterest([fund.id], monthStart(date), (transaction) =>
      this.ledgerRepository.createMovement(
        { fundId: fund.id, kind, direction, amount, occurredOn: date, comment },
        { transaction }
      )
    );
    return this.toMovementDTO(movement);
  }

  async updateMovement(input: UpdateMovementInput): Promise<SavingsMovementDTO> {
    const current = await this.ledgerRepository.getMovementByPk(input.id);
    if (!current) {
      throw savingsMovementNotFound();
    }
    if (current.transferId) {
      throw validationError('Delete the transfer and register it again to change it', 'id');
    }
    const fund = await this.getStartedFund(current.fundId, 'id');
    const date = assertIsoDate(input.date, 'date');
    this.assertOnOrAfterOpening(fund, date);
    if (input.direction != null && current.kind !== SavingsMovementKind.ADJUSTMENT) {
      throw validationError('Only adjustments can change direction', 'direction');
    }
    const changes = {
      amount: toDecimal(toCents(input.amount, 'amount')),
      occurredOn: date,
      comment: normalizeComment(input.comment),
      ...(input.direction != null && { direction: input.direction }),
    };
    const updated = await this.restatingInterest(
      [fund.id],
      restateFrom(current, [date, current.occurredOn]),
      (transaction) => this.ledgerRepository.updateMovement(current.id, changes, { transaction })
    );
    return this.toMovementDTO(updated);
  }

  async deleteMovement(id: string): Promise<boolean> {
    const movement = await this.ledgerRepository.getMovementByPk(id);
    if (!movement) {
      throw savingsMovementNotFound();
    }
    const legs = movement.transferId
      ? await this.ledgerRepository.getCounterparts([movement.transferId])
      : [movement];
    await Promise.all(
      [...new Set(legs.map((leg) => leg.fundId))].map((fundId) => this.assertAssignableFund(fundId, 'id'))
    );
    return this.restatingInterest(
      legs.map((leg) => leg.fundId),
      restateFrom(movement, [movement.occurredOn]),
      (transaction) => this.ledgerRepository.deleteMovement(movement, { transaction })
    );
  }

  private async transferTarget(
    from: SavingsFundDTO,
    to: SavingsFundDTO,
    amount: bigint,
    toAmount: number | null | undefined,
    date: string
  ): Promise<bigint> {
    if (toAmount != null) {
      const cents = toCents(toAmount, 'toAmount');
      if (from.currency === to.currency && cents !== amount) {
        throw validationError('Funds in the same currency move the same amount', 'toAmount');
      }
      return cents;
    }
    if (from.currency === to.currency) {
      return amount;
    }
    const { rate } = await this.exchangeRates.getConversionRate(from.currency, to.currency, date);
    return convertAmount(amount, parseDecimal(rate, RATE_SCALE));
  }

  async transfer(input: TransferInput): Promise<SavingsMovementDTO[]> {
    if (input.fromFundId === input.toFundId) {
      throw validationError('Choose two different funds', 'toFundId');
    }
    const from = await this.getStartedFund(input.fromFundId, 'fromFundId');
    const to = await this.getStartedFund(input.toFundId, 'toFundId');
    const date = assertIsoDate(input.date, 'date');
    this.assertOnOrAfterOpening(from, date);
    this.assertOnOrAfterOpening(to, date);
    const amount = toCents(input.amount, 'amount');
    const toAmount = await this.transferTarget(from, to, amount, input.toAmount, date);
    if (toAmount <= 0n) {
      throw validationError('toAmount must be greater than 0', 'toAmount');
    }
    const transferId = crypto.randomUUID();
    const comment = normalizeComment(input.comment);
    const exchangeRate = formatDecimal(deriveRate(toAmount, amount), RATE_SCALE);

    const movements = await this.restatingInterest([from.id, to.id], monthStart(date), (transaction) =>
      this.ledgerRepository.createTransfer(
        { fundId: from.id, amount: toDecimal(amount), occurredOn: date, comment, transferId, exchangeRate },
        { fundId: to.id, amount: toDecimal(toAmount), occurredOn: date, comment, transferId, exchangeRate },
        { transaction }
      )
    );
    return Promise.all(movements.map((movement) => this.toMovementDTO(movement)));
  }

  async reconcile(input: ReconcileInput): Promise<SavingsMovementDTO | null> {
    if (input.kind !== SavingsMovementKind.INTEREST && input.kind !== SavingsMovementKind.ADJUSTMENT) {
      throw validationError('kind must be INTEREST or ADJUSTMENT', 'kind');
    }
    const fund = await this.getStartedFund(input.fundId);
    const date = input.date == null ? this.todayIso() : assertIsoDate(input.date, 'date');
    this.assertOnOrAfterOpening(fund, date);
    const actual = toCents(input.actualBalance, 'actualBalance', { allowZero: true });
    await this.accrue(fund);
    const lines = (await this.collectMovements(fund)).map(asLine);
    const difference = actual - balanceOn(parseDecimal(fund.openingBalance, AMOUNT_SCALE), lines, date);
    if (difference === 0n) {
      return null;
    }
    if (input.kind === SavingsMovementKind.INTEREST && difference < 0n) {
      throw validationError(
        'The actual balance is lower than the registered one, use an adjustment',
        'kind'
      );
    }
    return this.addMovement({
      fundId: fund.id,
      kind: input.kind,
      direction: difference > 0n ? SavingsDirection.IN : SavingsDirection.OUT,
      amount: Number(toDecimal(difference > 0n ? difference : -difference)),
      date,
      comment: input.comment,
    });
  }
}
