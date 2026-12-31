import { Transaction } from 'sequelize';
import { BankAccount } from '../models/bank-account.js';

export type BankAccountCreate = Pick<
  BankAccount,
  'connectionId' | 'providerAccountId' | 'name' | 'currency'
> &
  Partial<Pick<BankAccount, 'cardId' | 'balanceCents' | 'balanceAt' | 'importEnabled'>>;

export type BankAccountUpdate = Partial<
  Pick<BankAccount, 'name' | 'currency' | 'cardId' | 'balanceCents' | 'balanceAt' | 'importEnabled'>
>;

export class BankAccountRepository {
  constructor(private userId: string) {}

  async listForConnection(connectionId: string, transaction?: Transaction): Promise<BankAccount[]> {
    return BankAccount.findAll({
      where: { userId: this.userId, connectionId },
      order: [
        ['name', 'ASC'],
        ['id', 'ASC'],
      ],
      transaction,
    });
  }

  async find(id: string): Promise<BankAccount | null> {
    return BankAccount.findOne({ where: { id, userId: this.userId } });
  }

  async findByProviderAccountId(
    connectionId: string,
    providerAccountId: string
  ): Promise<BankAccount | null> {
    return BankAccount.findOne({
      where: { userId: this.userId, connectionId, providerAccountId },
    });
  }

  async findByCardId(connectionId: string, cardId: string): Promise<BankAccount | null> {
    return BankAccount.findOne({
      where: { userId: this.userId, connectionId, cardId },
    });
  }

  async create(fields: BankAccountCreate, transaction?: Transaction): Promise<BankAccount> {
    return BankAccount.create({ ...fields, userId: this.userId }, { transaction });
  }

  async update(
    id: string,
    fields: BankAccountUpdate,
    transaction?: Transaction
  ): Promise<BankAccount | null> {
    const account = await BankAccount.findOne({
      where: { id, userId: this.userId },
      transaction,
    });
    return account && account.update(fields, { transaction });
  }

  async delete(id: string, transaction?: Transaction): Promise<number> {
    return BankAccount.destroy({ where: { id, userId: this.userId }, transaction });
  }

  async deleteForConnection(connectionId: string): Promise<number> {
    return BankAccount.destroy({ where: { userId: this.userId, connectionId } });
  }
}
