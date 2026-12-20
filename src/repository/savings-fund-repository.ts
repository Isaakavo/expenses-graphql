import { GraphQLError } from 'graphql';
import { QueryTypes, Sequelize, Transaction } from 'sequelize';
import { logger } from '../logger.js';
import { adaptSavingsFundDTO } from '../adapters/goal-adapter.js';
import { SavingsFundDTO } from '../dto/index.js';
import { CurrencyCode } from '../generated/graphql.js';
import { SavingsFund } from '../models/index.js';

export const savingsFundNotFound = () =>
  new GraphQLError('Savings fund not found', {
    extensions: { code: 'SAVINGS_FUND_NOT_FOUND' },
  });

export type SavingsFundWrite = {
  name?: string;
  currency?: CurrencyCode;
  openingBalance?: string;
  openingDate?: string;
  annualRate?: string | null;
  interestSince?: string | null;
};

export class SavingsFundRepository {
  userId: string;
  sequelize: Sequelize;

  constructor(userId: string, sequelize: Sequelize) {
    this.userId = userId;
    this.sequelize = sequelize;
  }

  async getFunds(includeArchived = false): Promise<SavingsFundDTO[]> {
    const funds = await SavingsFund.findAll({
      where: {
        userId: this.userId,
        ...(!includeArchived && { archivedAt: null }),
      },
      order: [
        ['isDefault', 'DESC'],
        ['createdAt', 'ASC'],
      ],
    });

    return funds.map(adaptSavingsFundDTO);
  }

  async getFundByPk(
    id: string,
    options: { transaction?: Transaction } = {}
  ): Promise<SavingsFundDTO | null> {
    const fund = await SavingsFund.findOne({
      where: { id, userId: this.userId },
      transaction: options.transaction,
    });

    return fund ? adaptSavingsFundDTO(fund) : null;
  }

  private async lockUser(transaction: Transaction) {
    await this.sequelize.query('SELECT pg_advisory_xact_lock(hashtext(:userId))', {
      replacements: { userId: this.userId },
      type: QueryTypes.SELECT,
      transaction,
    });
  }

  async getOrCreateDefaultFund(
    name: string,
    currency: () => Promise<CurrencyCode>
  ): Promise<SavingsFundDTO> {
    return this.sequelize.transaction(async (transaction: Transaction) => {
      await this.lockUser(transaction);

      const existing = await SavingsFund.findOne({
        where: { userId: this.userId, archivedAt: null },
        order: [
          ['isDefault', 'DESC'],
          ['createdAt', 'ASC'],
        ],
        transaction,
      });
      if (existing?.isDefault) {
        return adaptSavingsFundDTO(existing);
      }
      if (existing) {
        await existing.update({ isDefault: true }, { transaction });
        return adaptSavingsFundDTO(existing);
      }

      const fund = await SavingsFund.create(
        { name, currency: await currency(), userId: this.userId, isDefault: true },
        { transaction }
      );

      logger.info(`Created savings fund id ${fund.id} for user ${this.userId}`);

      return adaptSavingsFundDTO(fund);
    });
  }

  private async clearDefault(transaction: Transaction) {
    await SavingsFund.update(
      { isDefault: false },
      { where: { userId: this.userId, isDefault: true }, transaction }
    );
  }

  async createFund(
    input: Required<Pick<SavingsFundWrite, 'name' | 'currency' | 'openingBalance' | 'openingDate'>> &
      SavingsFundWrite,
    isDefault: boolean
  ): Promise<SavingsFundDTO> {
    return this.sequelize.transaction(async (transaction: Transaction) => {
      await this.lockUser(transaction);
      const hasDefault =
        (await SavingsFund.count({
          where: { userId: this.userId, isDefault: true },
          transaction,
        })) > 0;
      const makeDefault = isDefault || !hasDefault;
      if (makeDefault) {
        await this.clearDefault(transaction);
      }
      const fund = await SavingsFund.create(
        { ...input, userId: this.userId, isDefault: makeDefault },
        { transaction }
      );

      logger.info(`Created savings fund id ${fund.id} for user ${this.userId}`);

      return adaptSavingsFundDTO(fund);
    });
  }

  async updateFund(
    id: string,
    input: SavingsFundWrite,
    options: { transaction?: Transaction } = {}
  ): Promise<SavingsFundDTO> {
    const [affected] = await SavingsFund.update(input, {
      where: { id, userId: this.userId },
      transaction: options.transaction,
    });
    if (affected === 0) {
      throw savingsFundNotFound();
    }

    logger.info(`Updated savings fund id ${id} for user ${this.userId}`);

    return this.getFundByPk(id, options);
  }

  async makeDefault(id: string): Promise<SavingsFundDTO> {
    return this.sequelize.transaction(async (transaction: Transaction) => {
      await this.lockUser(transaction);
      await this.clearDefault(transaction);
      const [affected] = await SavingsFund.update(
        { isDefault: true },
        { where: { id, userId: this.userId, archivedAt: null }, transaction }
      );
      if (affected === 0) {
        throw savingsFundNotFound();
      }
      return this.getFundByPk(id, { transaction });
    });
  }

  async setArchived(id: string, archived: boolean): Promise<SavingsFundDTO> {
    const [affected] = await SavingsFund.update(
      { archivedAt: archived ? new Date() : null },
      { where: { id, userId: this.userId, isDefault: false } }
    );
    if (affected === 0) {
      throw savingsFundNotFound();
    }

    logger.info(`${archived ? 'Archived' : 'Restored'} savings fund id ${id} for user ${this.userId}`);

    return this.getFundByPk(id);
  }

  async deleteFund(id: string): Promise<boolean> {
    const deleted = await SavingsFund.destroy({
      where: { id, userId: this.userId, isDefault: false },
    });
    if (deleted === 0) {
      throw savingsFundNotFound();
    }

    logger.info(`Deleted savings fund id ${id} for user ${this.userId}`);
    return true;
  }
}
