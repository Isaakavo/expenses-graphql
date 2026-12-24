import { GraphQLError } from 'graphql';
import { Op, QueryTypes, Sequelize, Transaction } from 'sequelize';
import { logger } from '../logger.js';
import { CurrencyCode, GoalRole } from '../generated/graphql.js';
import {
  Expense,
  Goal,
  GoalReimbursement,
  SavingsMovement,
} from '../models/index.js';
import {
  SavingsDirection,
  SavingsMovementKind,
} from '../models/savings-movement.js';

export const savingsMovementNotFound = () =>
  new GraphQLError('Savings movement not found', {
    extensions: { code: 'SAVINGS_MOVEMENT_NOT_FOUND' },
  });

export type FundExpenseRow = {
  id: string;
  concept: string;
  comment: string | null;
  total: string;
  currency: CurrencyCode;
  originalTotal: string | null;
  originalCurrency: CurrencyCode | null;
  payBefore: Date;
  goalId: string | null;
  goalName: string | null;
  goalRole: GoalRole | null;
  createdAt: Date;
};

export type FundReimbursementRow = {
  id: string;
  goalId: string;
  goalName: string;
  goalCurrency: CurrencyCode;
  amount: string;
  receivedOn: string;
  comment: string | null;
  createdAt: Date;
};

export type MovementWrite = {
  fundId: string;
  kind: SavingsMovementKind;
  direction: SavingsDirection;
  amount: string;
  occurredOn: string;
  comment: string | null;
  transferId?: string | null;
  exchangeRate?: string | null;
  auto?: boolean;
  periodMonth?: string | null;
};

export type MovementUpdate = Pick<MovementWrite, 'amount' | 'occurredOn' | 'comment'> &
  Partial<Pick<MovementWrite, 'direction'>>;

type GoalAttributes = { goal: Pick<Goal, 'id' | 'name' | 'currency' | 'kind'> | null };

const fundGoalInclude = (fundId: string) => ({
  model: Goal,
  as: 'goal',
  required: true,
  attributes: ['id', 'name', 'currency', 'kind'],
  where: { fundId },
});

export class SavingsLedgerRepository {
  userId: string;
  sequelize: Sequelize;

  constructor(userId: string, sequelize: Sequelize) {
    this.userId = userId;
    this.sequelize = sequelize;
  }

  async getFundExpenses(
    fundId: string,
    from: string,
    options: { transaction?: Transaction } = {}
  ): Promise<FundExpenseRow[]> {
    const since = { [Op.gte]: new Date(`${from}T00:00:00Z`) };
    const [unlinked, linked] = await Promise.all([
      Expense.findAll({
        where: { userId: this.userId, savingsFundId: fundId, goalId: null, payBefore: since },
        transaction: options.transaction,
      }),
      Expense.findAll({
        where: { userId: this.userId, payBefore: since },
        include: [fundGoalInclude(fundId)],
        transaction: options.transaction,
      }),
    ]);

    return [...unlinked, ...linked].map((expense) => {
      const { goal } = expense as unknown as GoalAttributes;
      return {
        id: String(expense.id),
        concept: expense.concept,
        comment: expense.comments ?? null,
        total: String(expense.total),
        currency: expense.currency,
        originalTotal: expense.originalTotal ?? null,
        originalCurrency: expense.originalCurrency ?? null,
        payBefore: expense.payBefore,
        goalId: goal?.id ?? null,
        goalName: goal?.name ?? null,
        goalRole: (expense.goalRole as GoalRole | null) ?? null,
        createdAt: expense.createdAt,
      };
    });
  }

  async getFundReimbursements(
    fundId: string,
    from: string,
    options: { transaction?: Transaction } = {}
  ): Promise<FundReimbursementRow[]> {
    const reimbursements = await GoalReimbursement.findAll({
      where: { userId: this.userId, receivedOn: { [Op.gte]: from } },
      include: [fundGoalInclude(fundId)],
      transaction: options.transaction,
    });

    return reimbursements.map((reimbursement) => {
      const { goal } = reimbursement as unknown as GoalAttributes;
      return {
        id: reimbursement.id,
        goalId: goal.id,
        goalName: goal.name,
        goalCurrency: goal.currency,
        amount: String(reimbursement.amount),
        receivedOn: reimbursement.receivedOn,
        comment: reimbursement.comment ?? null,
        createdAt: reimbursement.createdAt,
      };
    });
  }

  async getMovements(
    fundId: string,
    options: { transaction?: Transaction } = {}
  ): Promise<SavingsMovement[]> {
    return SavingsMovement.findAll({
      where: { userId: this.userId, fundId, dismissedAt: null },
      transaction: options.transaction,
    });
  }

  async getCounterparts(
    transferIds: string[],
    options: { transaction?: Transaction } = {}
  ): Promise<SavingsMovement[]> {
    if (transferIds.length === 0) {
      return [];
    }
    return SavingsMovement.findAll({
      where: { userId: this.userId, transferId: { [Op.in]: transferIds } },
      transaction: options.transaction,
    });
  }

  async getGoalFunds(
    goalIds: string[],
    options: { transaction?: Transaction } = {}
  ): Promise<Map<string, string | null>> {
    if (goalIds.length === 0) {
      return new Map();
    }
    const goals = await Goal.findAll({
      attributes: ['id', 'fundId'],
      where: { userId: this.userId, id: { [Op.in]: goalIds } },
      transaction: options.transaction,
    });
    return new Map(goals.map((goal) => [goal.id, goal.fundId ?? null]));
  }

  async getAccruedMonths(
    fundId: string,
    options: { transaction?: Transaction } = {}
  ): Promise<string[]> {
    const rows = await SavingsMovement.findAll({
      attributes: ['periodMonth'],
      where: { userId: this.userId, fundId, auto: true },
      transaction: options.transaction,
    });
    return rows.map((row) => row.periodMonth);
  }

  async deleteAutoInterest(
    fundId: string,
    { from, uneditedOnly = false }: { from?: string; uneditedOnly?: boolean } = {},
    options: { transaction?: Transaction } = {}
  ): Promise<void> {
    await SavingsMovement.destroy({
      where: {
        userId: this.userId,
        fundId,
        auto: true,
        dismissedAt: null,
        ...(from != null && { periodMonth: { [Op.gte]: from } }),
        ...(uneditedOnly && {
          [Op.and]: [Sequelize.where(Sequelize.col('updated_at'), Op.eq, Sequelize.col('created_at'))],
        }),
      },
      transaction: options.transaction,
    });
  }

  async getMovementByPk(id: string, options: { transaction?: Transaction } = {}): Promise<SavingsMovement | null> {
    return SavingsMovement.findOne({
      where: { id, userId: this.userId, dismissedAt: null },
      transaction: options.transaction,
    });
  }

  async earliestMovementDate(fundId: string): Promise<string | null> {
    const first = await SavingsMovement.findOne({
      attributes: ['occurredOn'],
      where: { userId: this.userId, fundId, dismissedAt: null, auto: false },
      order: [['occurredOn', 'ASC']],
    });
    return first?.occurredOn ?? null;
  }

  async createMovement(
    input: MovementWrite,
    options: { transaction?: Transaction } = {}
  ): Promise<SavingsMovement> {
    const movement = await SavingsMovement.create(
      { ...input, userId: this.userId },
      { transaction: options.transaction }
    );

    logger.info(`Created savings movement id ${movement.id} for user ${this.userId}`);

    return movement;
  }

  async createTransfer(
    out: Omit<MovementWrite, 'kind' | 'direction'>,
    into: Omit<MovementWrite, 'kind' | 'direction'>,
    options: { transaction?: Transaction } = {}
  ): Promise<SavingsMovement[]> {
    return [
      await this.createMovement({ ...out, kind: 'TRANSFER', direction: 'OUT' }, options),
      await this.createMovement({ ...into, kind: 'TRANSFER', direction: 'IN' }, options),
    ];
  }

  async updateMovement(
    id: string,
    input: MovementUpdate,
    options: { transaction?: Transaction } = {}
  ): Promise<SavingsMovement> {
    const [affected] = await SavingsMovement.update(input, {
      where: { id, userId: this.userId, dismissedAt: null },
      transaction: options.transaction,
    });
    if (affected === 0) {
      throw savingsMovementNotFound();
    }

    logger.info(`Updated savings movement id ${id} for user ${this.userId}`);

    return this.getMovementByPk(id, options);
  }

  async deleteMovement(movement: SavingsMovement, options: { transaction?: Transaction } = {}): Promise<boolean> {
    if (movement.auto) {
      await SavingsMovement.update(
        { dismissedAt: new Date() },
        { where: { id: movement.id, userId: this.userId }, transaction: options.transaction }
      );
    } else {
      await SavingsMovement.destroy({
        where: movement.transferId
          ? { transferId: movement.transferId, userId: this.userId }
          : { id: movement.id, userId: this.userId },
        transaction: options.transaction,
      });
    }

    logger.info(`Deleted savings movement id ${movement.id} for user ${this.userId}`);
    return true;
  }

  async withFundLock<T>(
    fundIds: string | string[],
    work: (transaction: Transaction) => Promise<T>,
    outer?: Transaction
  ): Promise<T> {
    const locked = async (transaction: Transaction) => {
      await [...new Set([fundIds].flat())].sort().reduce(
        (chain, fundId) =>
          chain.then(async () => {
            await this.sequelize.query('SELECT pg_advisory_xact_lock(hashtext(:key))', {
              replacements: { key: `savings-fund:${fundId}` },
              type: QueryTypes.SELECT,
              transaction,
            });
          }),
        Promise.resolve()
      );
      return work(transaction);
    };
    return outer ? locked(outer) : this.sequelize.transaction(locked);
  }

  async countFundGoals(fundId: string, activeOn?: string): Promise<number> {
    return Goal.count({
      where: {
        userId: this.userId,
        fundId,
        ...(activeOn && { [Op.or]: [{ endDate: null }, { endDate: { [Op.gte]: activeOn } }] }),
      },
    });
  }

  async countFundExpenses(fundId: string): Promise<number> {
    return Expense.count({ where: { userId: this.userId, savingsFundId: fundId } });
  }

  async countFundMovements(fundId: string): Promise<number> {
    return SavingsMovement.count({ where: { userId: this.userId, fundId } });
  }
}
