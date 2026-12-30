import { Op } from 'sequelize';
import { BankTransaction, BankTransactionStatus } from '../models/bank-transaction.js';

export type BankTransactionCreate = Pick<
  BankTransaction,
  | 'accountId'
  | 'providerTransactionId'
  | 'amountCents'
  | 'currency'
  | 'description'
  | 'normalizedDescription'
  | 'status'
> &
  Partial<
    Pick<
      BankTransaction,
      | 'postedOn'
      | 'pending'
      | 'suggestedKind'
      | 'suggestedCategoryId'
      | 'suggestedSubcategoryId'
      | 'pairId'
      | 'expenseId'
      | 'cardPaymentId'
      | 'incomeId'
      | 'matchExpenseId'
      | 'confirmedAmountCents'
    >
  >;

export type BankTransactionUpdate = Partial<
  Pick<
    BankTransaction,
    | 'providerTransactionId'
    | 'amountCents'
    | 'currency'
    | 'description'
    | 'normalizedDescription'
    | 'postedOn'
    | 'pending'
    | 'status'
    | 'suggestedKind'
    | 'suggestedCategoryId'
    | 'suggestedSubcategoryId'
    | 'pairId'
    | 'expenseId'
    | 'cardPaymentId'
    | 'incomeId'
    | 'matchExpenseId'
    | 'confirmedAmountCents'
  >
>;

export class BankTransactionRepository {
  constructor(private userId: string) {}

  async find(id: string): Promise<BankTransaction | null> {
    return BankTransaction.findOne({ where: { id, userId: this.userId } });
  }

  async findByProviderTransactionId(
    accountId: string,
    providerTransactionId: string
  ): Promise<BankTransaction | null> {
    return BankTransaction.findOne({
      where: { userId: this.userId, accountId, providerTransactionId },
    });
  }

  async list(status?: BankTransactionStatus): Promise<BankTransaction[]> {
    return BankTransaction.findAll({
      where: { userId: this.userId, ...(status && { status }) },
      order: [
        ['postedOn', 'DESC NULLS LAST'],
        ['createdAt', 'DESC'],
      ],
    });
  }

  async listForAccount(accountId: string): Promise<BankTransaction[]> {
    return BankTransaction.findAll({
      where: { userId: this.userId, accountId },
      order: [
        ['postedOn', 'DESC NULLS LAST'],
        ['createdAt', 'DESC'],
      ],
    });
  }

  async listPendingReview(accountId: string, since: string): Promise<BankTransaction[]> {
    return BankTransaction.findAll({
      where: {
        userId: this.userId,
        accountId,
        pending: true,
        postedOn: { [Op.gte]: since },
      },
      order: [
        ['postedOn', 'ASC'],
        ['createdAt', 'ASC'],
      ],
    });
  }

  async create(fields: BankTransactionCreate): Promise<BankTransaction> {
    return BankTransaction.create({ ...fields, userId: this.userId });
  }

  async update(id: string, fields: BankTransactionUpdate): Promise<BankTransaction | null> {
    const transaction = await BankTransaction.findOne({ where: { id, userId: this.userId } });
    return transaction && transaction.update(fields);
  }

  async delete(id: string): Promise<number> {
    return BankTransaction.destroy({ where: { id, userId: this.userId } });
  }
}
