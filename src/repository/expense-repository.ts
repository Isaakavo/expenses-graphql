import {ExpenseDTO, ExpenseWithCategoryAllocationDTO, ExpenseWithCategoryRaw, ForeignColumns, GroupedExpensesDTO, RecurrencePositionDTO,} from '../dto';
import {col, FindOptions, fn, Op, QueryTypes, Sequelize, Transaction, where} from 'sequelize';
import {
  adaptExpenseWithCategoryAllocationDTO,
  adaptGroupedExpensesDTO,
  adaptRawListExpense,
  adaptSingleRawExpenseDTO,
} from '../adapters/expense-adapter.js';
import {Card, Category, Expense, ExpenseWithCategory, SubCategory} from '../models/index.js';
import {ExpenseInput} from '../service/expenses-service.js';
import {toCamelCaseDeep} from '../utils/case-converter.js';
import {logger} from '../logger.js';
import {excludeGoalSpending} from '../utils/expenses-utils.js';
import {conceptLikePattern, normalizeConcept} from '../utils/concept-match.js';

export type ExpenseWrite = Omit<ExpenseInput, 'foreignAmount'> &
  Partial<ForeignColumns> & {
    recurrenceId?: string;
    recurrenceIndex?: number;
  };

const CONCEPT_CANDIDATE_LIMIT = 50;

export class ExpenseRepository {
  userId: string;
  sequelizeClient: Sequelize;

  constructor(userId: string, sequelizeClient?: Sequelize) {
    this.userId = userId;
    this.sequelizeClient = sequelizeClient;
  }

  async createExpense(
    input: ExpenseWrite,
    options: { transaction?: Transaction } = {}
  ) {
    const expense = await Expense.create(
      {
        userId: this.userId,
        ...input,
      },
      { transaction: options.transaction }
    );

    return await this.getExpenseByPK(expense.id, options);
  }

  async updateExpense(
    id: string,
    input: Partial<ExpenseWrite>,
    options: { transaction?: Transaction } = {}
  ) {
    const [affected] = await Expense.update(
      {
        ...input,
      },
      {
        where: {
          id,
          userId: this.userId,
        },
        validate: true,
        transaction: options.transaction,
      }
    );

    logger.info(`Updated expense id ${id} for user ${this.userId}`);

    if (!affected) {
      throw new Error('Expense id not found');
    }

    const updated = await this.getExpenseByPK(id, {
      transaction: options.transaction,
    });
    if (!updated) {
      throw new Error('Expense id not found');
    }
    return updated;
  }

  async deleteExpense(id: string, options: { transaction?: Transaction } = {}) {
    const deletedCount = await Expense.destroy({
      where: {
        id,
        userId: this.userId,
      },
      transaction: options.transaction,
    });

    if (deletedCount === 0) {
      throw new Error('Expense id not found');
    }

    logger.info(`Deleted expense id ${id} for user ${this.userId}`);
    return true;
  }

  async getAllExpenses(
    queryOptions?: FindOptions
  ): Promise<ExpenseDTO[]> {
    const { limit, where } = queryOptions ?? {};
    const response = await Expense.findAll({
      where: {
        [Op.and]: [{ ...where, userId: this.userId }, excludeGoalSpending],
      },
      include: [
        {
          model: SubCategory,
          as: 'sub_category',
          include: [
            {
              model: Category,
              as: 'category',
              where: {
                [Op.or]: [{ userId: null }, { userId: this.userId }],
              },
            },
          ],
        },
        {
          model: Card,
          as: 'card',
        },
      ],
      order: [['payBefore', 'DESC']],
      limit,
    });

    return adaptRawListExpense(response as ExpenseWithCategoryRaw[]);
  }

  async getExpensesByPeriod(
    periodId?: string,
    startDate?: Date,
    endDate?: Date,
    subCategoryIds?: string[]
  ): Promise<ExpenseDTO[]> {
    const where: FindOptions['where'] = {
      userId: this.userId,
      ...excludeGoalSpending,
    };

    if (periodId) {
      where.periodId = periodId;
    } else if (startDate && endDate) {
      where.payBefore = {
        [Op.between]: [startDate, endDate],
      };
    }

    const expenses = (await Expense.findAll({
      where,
      include: [
        {
          model: SubCategory,
          as: 'sub_category',
          include: [
            {
              model: Category,
              as: 'category',
              where: {
                [Op.or]: [{ userId: null }, { userId: this.userId }],
              },
            },
          ],
          // TODO add logic to handle how to get by category
          where: {
            id: subCategoryIds
              ? { [Op.in]: subCategoryIds }
              : { [Op.ne]: null },
          },
        },
        {
          model: Card,
          as: 'card',
        },
      ],
      order: [['payBefore', 'DESC']],
    })) as ExpenseWithCategoryRaw[];

    return adaptRawListExpense(expenses);
  }

  async getGroupedExpenses(
    periodId?: string,
    startDate?: Date,
    endDate?: Date,
    limit?: number
  ): Promise<GroupedExpensesDTO[]> {
    const replacements: Record<string, unknown> = { userId: this.userId };
    // Keep in sync with GoalRole.SPENDING in generated/graphql.ts
    let where =
      'WHERE e.user_id = :userId AND e.goal_role IS DISTINCT FROM \'SPENDING\'';

    if (periodId) {
      where += ' AND e.period_id = :periodId';
      replacements.periodId = periodId;
    }

    if (startDate) {
      where += ' AND e.pay_before >= :startDate';
      replacements.startDate = startDate;
    }

    if (endDate) {
      where += ' AND e.pay_before <= :endDate';
      replacements.endDate = endDate;
    }

    const sql = `
     SELECT
      DATE_TRUNC('day', e.pay_before) AS date,
      SUM(e.total) AS total,
      COUNT(*) AS count,
      JSON_AGG(
        JSON_BUILD_OBJECT(
          'expense', e,
          'subCategory', sc,
          'category', c,
          'card', cd
        ) ORDER BY e.pay_before
      ) AS expenses
    FROM expenses e
    LEFT JOIN sub_categories sc ON e.sub_category_id = sc.id
	  LEFT JOIN categories c ON sc.category_id = c.id
    LEFT JOIN "Cards" cd ON e.card_id = cd.id
    ${where}
    GROUP BY DATE_TRUNC('day', e.pay_before)
    ORDER BY DATE_TRUNC('day', e.pay_before) DESC
    ${limit ? 'LIMIT :limit' : ''}
    `;

    const rows = await this.sequelizeClient.query(sql, {
      type: QueryTypes.SELECT,
      replacements: { ...replacements, limit },
      raw: true,
    });

    return toCamelCaseDeep<unknown[]>(rows).map((row) => adaptGroupedExpensesDTO(row));
  }

  async getExpensesSumByCategory(
    periodId: string
  ): Promise<ExpenseWithCategoryAllocationDTO[]> {
    const result = await Expense.findAll({
      attributes: [
        [Sequelize.col('sub_category.category.name'), 'categoryName'],
        [Sequelize.col('sub_category.category.id'), 'categoryId'],
        [Sequelize.fn('SUM', Sequelize.col('Expense.total')), 'totalSpent'],
      ],
      include: [
        {
          model: SubCategory,
          as: 'sub_category',
          attributes: [],
          include: [
            {
              model: Category,
              as: 'category',
              attributes: [],
            },
          ],
        },
      ],
      where: { periodId, userId: this.userId, ...excludeGoalSpending },
      group: [
        Sequelize.col('sub_category.category.id'),
        Sequelize.col('sub_category.category.name'),
      ],
      raw: true,
    });

    return result.map((row) => adaptExpenseWithCategoryAllocationDTO(row));
  }

  async getExpensesByCategory(
    periodId?: string,
    startDate?: Date,
    endDate?: Date,
    subCategoryIds?: string[],
    cardId?: string
  ): Promise<ExpenseDTO[]> {
    const where: FindOptions['where'] = {
      userId: this.userId,
      ...excludeGoalSpending,
    };

    if (periodId) {
      where.periodId = periodId;
    } else if (startDate && endDate) {
      where.payBefore = { [Op.between]: [startDate, endDate] };
    }

    if (cardId) {
      where.cardId = cardId;
    }

    const subCategoryWhere: FindOptions['where'] = subCategoryIds
      ? { id: { [Op.in]: subCategoryIds } }
      : {};

    const expenses = (await Expense.findAll({
      where,
      include: [
        {
          model: SubCategory,
          as: 'sub_category',
          where: subCategoryWhere,
          include: [
            {
              model: Category,
              as: 'category',
              where: {
                [Op.or]: [{ userId: null }, { userId: this.userId }],
              },
            },
          ],
        },
        {
          model: Card,
          as: 'card',
        },
      ],
      order: [['payBefore', 'DESC']],
    })) as ExpenseWithCategoryRaw[];

    return adaptRawListExpense(expenses);
  }

  async getExpenseState(
    id: string,
    options: { transaction?: Transaction; lock?: boolean } = {}
  ): Promise<Expense | null> {
    return Expense.findOne({
      where: { id, userId: this.userId },
      transaction: options.transaction,
      lock: options.lock ? Transaction.LOCK.UPDATE : undefined,
    });
  }

  async getExpenseByPK(
    id: string,
    options: { transaction?: Transaction } = {}
  ) {
    const expense = await Expense.findOne({
      where: {
        id,
        userId: this.userId,
      },
      include: this.relations(),
      transaction: options.transaction,
    });
    return expense ? adaptSingleRawExpenseDTO(expense) : null;
  }

  async getSeriesExpenses(recurrenceId: string): Promise<ExpenseDTO[]> {
    const expenses = await Expense.findAll({
      where: { recurrenceId, userId: this.userId },
      include: this.relations(),
      order: [['recurrenceIndex', 'ASC']],
    });
    return adaptRawListExpense(expenses as ExpenseWithCategoryRaw[]);
  }

  async getSeriesStates(
    recurrenceId: string,
    options: { transaction?: Transaction } = {}
  ): Promise<Expense[]> {
    return Expense.findAll({
      where: { recurrenceId, userId: this.userId },
      order: [['recurrenceIndex', 'ASC']],
      transaction: options.transaction,
    });
  }

  async deleteExpenses(
    ids: string[],
    options: { transaction?: Transaction } = {}
  ) {
    const deletedCount = await Expense.destroy({
      where: { id: { [Op.in]: ids }, userId: this.userId },
      transaction: options.transaction,
    });
    logger.info(`Deleted ${deletedCount} expenses for user ${this.userId}`);
    return deletedCount;
  }

  async getRecurrencePositions(
    expenseIds: readonly string[]
  ): Promise<RecurrencePositionDTO[]> {
    return this.sequelizeClient.query<RecurrencePositionDTO>(
      `SELECT e.id AS "expenseId",
              r.id AS "recurrenceId",
              r.frequency,
              s.position::int AS position,
              s.count::int AS count,
              r.planned_total AS "plannedTotal"
       FROM expenses e
       JOIN expense_recurrences r ON r.id = e.recurrence_id
       JOIN LATERAL (
         SELECT COUNT(*) FILTER (WHERE x.recurrence_index <= e.recurrence_index) AS position,
                COUNT(*) AS count
         FROM expenses x
         WHERE x.recurrence_id = e.recurrence_id
       ) s ON true
       WHERE e.id IN (:expenseIds) AND e.user_id = :userId`,
      {
        replacements: { expenseIds, userId: this.userId },
        type: QueryTypes.SELECT,
      }
    );
  }

  async listMatchCandidates(): Promise<
    {
      id: string;
      cardId: string | null;
      total: string | number;
      currency: string;
      originalTotal: string | null;
      originalCurrency: string | null;
      payBefore: Date;
      categoryKey: string | null;
    }[]
    > {
    const expenses = await Expense.findAll({
      where: { userId: this.userId },
      include: this.relations(),
      order: [['payBefore', 'DESC']],
    });
    return expenses.map((expense) => {
      const row = expense as ExpenseWithCategory;
      return {
        id: row.id,
        cardId: row.cardId ?? null,
        total: row.total,
        currency: row.currency,
        originalTotal: row.originalTotal,
        originalCurrency: row.originalCurrency,
        payBefore: row.payBefore,
        categoryKey: row.sub_category?.category?.key ?? null,
      };
    });
  }

  async listConceptCategories(): Promise<
    { concept: string; categoryId: string; subcategoryId: string; createdAt: Date }[]
    > {
    const expenses = await Expense.findAll({
      where: { userId: this.userId },
      include: this.relations(),
      order: [['createdAt', 'DESC']],
    });
    return expenses.flatMap((expense) => {
      const row = expense as ExpenseWithCategory;
      const categoryId = row.sub_category?.category?.id;
      return categoryId == null
        ? []
        : [
          {
            concept: row.concept,
            categoryId,
            subcategoryId: row.subCategoryId,
            createdAt: row.createdAt,
          },
        ];
    });
  }

  async getLatestExpenseWithConcept(concept: string): Promise<ExpenseDTO | null> {
    const normalized = normalizeConcept(concept);
    if (!normalized) return null;
    const candidates = await Expense.findAll({
      where: {
        userId: this.userId,
        [Op.and]: [where(fn('lower', fn('trim', col('concept'))), { [Op.like]: conceptLikePattern(normalized) })],
      },
      include: this.relations(),
      order: [['createdAt', 'DESC']],
      limit: CONCEPT_CANDIDATE_LIMIT,
    });
    const latest = candidates.find((expense) => normalizeConcept(expense.concept) === normalized);
    return latest ? adaptSingleRawExpenseDTO(latest) : null;
  }

  private relations() {
    return [
      {
        model: SubCategory,
        as: 'sub_category',
        include: [
          {
            model: Category,
            as: 'category',
            where: {
              [Op.or]: [{ userId: null }, { userId: this.userId }],
            },
          },
        ],
      },
      {
        model: Card,
        as: 'card',
      },
    ];
  }
}
