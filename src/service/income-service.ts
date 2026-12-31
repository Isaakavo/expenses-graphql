import { Sequelize, Transaction } from 'sequelize';
import {
  adaptIncomeDTO,
  adaptSingleIncome,
} from '../adapters/income-adapter.js';
import {
  CreateIncomeInput,
  CurrencyCode,
  MutationDeleteIncomeByIdArgs,
} from '../generated/graphql.js';
import { logger } from '../logger.js';
import { Income } from '../models';
import { BankTransactionRepository } from '../repository/bank-transaction-repository.js';
import { IncomeRepository } from '../repository/income-repository.js';
import { PeriodRepository } from '../repository/period-repository.js';
import { totalsByCurrency } from '../utils/calculate-total.js';
import { validationError } from '../utils/validation-error.js';
import { UserSettingsService } from './user-settings-service.js';

export type IncomeInput = {
  id: string;
  total: number;
  currency?: CurrencyCode;
  comment?: string;
  periodId?: string;
  paymentDate: Date;
};

export class IncomeService {
  private incomeRepository: IncomeRepository;
  private periodRepository: PeriodRepository;
  private bankTransactions: BankTransactionRepository;
  private userSettingsService: UserSettingsService;
  userId: string;
  sequelize: Sequelize;

  constructor(userId: string, sequelize: Sequelize) {
    this.userId = userId;
    this.sequelize = sequelize;
    this.incomeRepository = new IncomeRepository(userId, sequelize);
    this.periodRepository = new PeriodRepository(userId, sequelize);
    this.bankTransactions = new BankTransactionRepository(userId);
    this.userSettingsService = new UserSettingsService(userId, sequelize);
  }

  async getAllIncomes() {
    return (await this.incomeRepository.getAllIncomes()).map((income) =>
      adaptIncomeDTO(income)
    );
  }

  async getIncomeByPeriod(periodId?: string, startDate?: Date, endDate?: Date) {
    const incomes = await this.incomeRepository.getIncomeByPeriod(
      periodId,
      startDate,
      endDate
    );

    const incomesTotal = this.calculateTotal(incomes);
    const adaptedIncome = await Promise.all(
      incomes.map(async (income) => {
        return adaptSingleIncome(adaptIncomeDTO(income));
      })
    );

    return Promise.resolve({
      incomes: adaptedIncome,
      incomesTotal,
      incomesTotalByCurrency: totalsByCurrency(incomes, (income) => ({
        currency: income.currency,
        amount: income.total,
      })),
    });
  }

  async getIncomeBy() {
    // TODO add logic to handle different type of grouping income by period
    return this.incomeRepository.getIncomeByMonth();
  }

  async createIncome(input: CreateIncomeInput, transaction?: Transaction) {
    const { total, paymentDate, comment } = input;
    const currency =
      input.currency ?? (await this.userSettingsService.getDefaultCurrency());
    const incomeData = {
      userId: this.userId,
      total,
      currency,
      comment: comment?.trim() ?? '',
      paymentDate,
      createdAt: new Date(),
    };

    return adaptIncomeDTO(
      await this.incomeRepository.createIncome(incomeData, {
        relabelCurrency: input.currency != null,
        transaction,
      })
    );
  }

  async deleteIncome(input: MutationDeleteIncomeByIdArgs) {
    const { id } = input;
    await this.bankTransactions.ignoreLiveLinks({ incomeId: id });
    return this.incomeRepository.deleteIncomeById(id);
  }

  async updateIncome(input: IncomeInput) {
    const { id, total, currency, comment, paymentDate } = input;
    const transaction = await this.sequelize.transaction();

    try {
      const period = await this.periodRepository.getPeriodBy(
        { date: input.paymentDate },
        { transaction }
      );

      if (!period) {
        throw validationError('No period found for the payment date', 'paymentDate');
      }

      const updated = await this.incomeRepository.updateIncome(
        {
          id,
          total,
          ...(currency && { currency }),
          comment,
          paymentDate,
          periodId: period.id
        },
        {
          transaction,
        }
      );
      await transaction.commit();
      return updated;
    } catch (error) {
      logger.error('Error updating income: ' + error.message);
      await transaction.rollback();
      throw error;
    }
  }

  calculateTotal(incomes: Income[]) {
    return incomes.reduce((acc, income) => acc + income.total, 0);
  }
}
