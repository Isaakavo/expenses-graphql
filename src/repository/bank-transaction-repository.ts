import { Op, Transaction } from 'sequelize';
import { BankTransaction, BankTransactionStatus } from '../models/bank-transaction.js';
import { CONFIRMED_BANK_STATUSES } from '../utils/bank-confirm.js';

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
      | 'cardId'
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
      | 'matchCardPaymentId'
      | 'matchIncomeId'
      | 'dismissedMatches'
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
    | 'matchCardPaymentId'
    | 'matchIncomeId'
    | 'dismissedMatches'
    | 'confirmedAmountCents'
    | 'cardId'
  >
>;

export class BankTransactionRepository {
  constructor(private userId: string) {}

  async find(
    id: string,
    options: { transaction?: Transaction; lock?: boolean } = {}
  ): Promise<BankTransaction | null> {
    return BankTransaction.findOne({
      where: { id, userId: this.userId },
      transaction: options.transaction,
      lock: options.lock ? Transaction.LOCK.UPDATE : undefined,
    });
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

  async listForAccounts(
    accountIds: string[],
    statuses?: BankTransactionStatus[],
    transaction?: Transaction
  ): Promise<BankTransaction[]> {
    if (accountIds.length === 0) {
      return [];
    }
    return BankTransaction.findAll({
      where: {
        userId: this.userId,
        accountId: { [Op.in]: accountIds },
        ...(statuses && { status: { [Op.in]: statuses } }),
      },
      order: [
        ['postedOn', 'DESC NULLS LAST'],
        ['createdAt', 'DESC'],
      ],
      transaction,
    });
  }

  async listByPairId(
    pairId: string,
    options: { transaction?: Transaction; lock?: boolean } = {}
  ): Promise<BankTransaction[]> {
    return BankTransaction.findAll({
      where: { userId: this.userId, pairId },
      order: options.lock
        ? [['id', 'ASC']]
        : [
          ['postedOn', 'ASC'],
          ['createdAt', 'ASC'],
        ],
      transaction: options.transaction,
      lock: options.lock ? Transaction.LOCK.UPDATE : undefined,
    });
  }

  async listLiveLinks(transaction?: Transaction): Promise<BankTransaction[]> {
    return BankTransaction.findAll({
      where: {
        userId: this.userId,
        status: { [Op.ne]: 'IGNORED' },
        [Op.or]: [
          { expenseId: { [Op.ne]: null } },
          { cardPaymentId: { [Op.ne]: null } },
          { incomeId: { [Op.ne]: null } },
        ],
      },
      transaction,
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

  async listPendingReviewInWindow(
    accountId: string,
    startOn: string,
    endOnExclusive: string
  ): Promise<BankTransaction[]> {
    return BankTransaction.findAll({
      where: {
        userId: this.userId,
        accountId,
        pending: true,
        status: 'TO_REVIEW',
        postedOn: { [Op.gte]: startOn, [Op.lt]: endOnExclusive },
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

  async update(
    id: string,
    fields: BankTransactionUpdate,
    transaction?: Transaction
  ): Promise<BankTransaction | null> {
    const row = await BankTransaction.findOne({
      where: { id, userId: this.userId },
      transaction,
    });
    return row && row.update(fields, { transaction });
  }

  async findLiveByCardPaymentId(cardPaymentId: string): Promise<BankTransaction | null> {
    return BankTransaction.findOne({
      where: {
        userId: this.userId,
        cardPaymentId,
        status: { [Op.ne]: 'IGNORED' },
      },
    });
  }

  async listLiveCardPaymentIds(): Promise<string[]> {
    const rows = await BankTransaction.findAll({
      where: {
        userId: this.userId,
        status: { [Op.ne]: 'IGNORED' },
        cardPaymentId: { [Op.ne]: null },
      },
    });
    return rows.map((row) => row.cardPaymentId as string);
  }

  async ignoreLiveLinks(
    link: { expenseId?: string; cardPaymentId?: string; incomeId?: string },
    options: { transaction?: Transaction } = {}
  ): Promise<number> {
    if (link.expenseId == null && link.cardPaymentId == null && link.incomeId == null) {
      return 0;
    }
    const [updated] = await BankTransaction.update(
      {
        status: 'IGNORED',
        expenseId: null,
        cardPaymentId: null,
        incomeId: null,
        confirmedAmountCents: null,
        pairId: null,
        matchExpenseId: null,
        matchCardPaymentId: null,
        matchIncomeId: null,
      },
      {
        where: {
          userId: this.userId,
          status: { [Op.in]: CONFIRMED_BANK_STATUSES },
          ...(link.expenseId && { expenseId: link.expenseId }),
          ...(link.cardPaymentId && { cardPaymentId: link.cardPaymentId }),
          ...(link.incomeId && { incomeId: link.incomeId }),
        },
        transaction: options.transaction,
      }
    );
    return updated;
  }

  async delete(id: string): Promise<number> {
    return BankTransaction.destroy({ where: { id, userId: this.userId } });
  }

  async ignoreReviewBefore(
    accountIds: string[],
    before: string,
    transaction?: Transaction
  ): Promise<number> {
    if (accountIds.length === 0) {
      return 0;
    }
    const [updated] = await BankTransaction.update(
      { status: 'IGNORED' },
      {
        where: {
          userId: this.userId,
          accountId: { [Op.in]: accountIds },
          status: 'TO_REVIEW',
          postedOn: { [Op.lt]: before },
        },
        transaction,
      }
    );
    return updated;
  }

  async deleteForAccounts(
    accountIds: string[],
    statuses?: BankTransactionStatus[],
    transaction?: Transaction
  ): Promise<number> {
    if (accountIds.length === 0) {
      return 0;
    }
    return BankTransaction.destroy({
      where: {
        userId: this.userId,
        accountId: { [Op.in]: accountIds },
        ...(statuses && { status: { [Op.in]: statuses } }),
      },
      transaction,
    });
  }

  async countForAccount(accountId: string, transaction?: Transaction): Promise<number> {
    return BankTransaction.count({ where: { userId: this.userId, accountId }, transaction });
  }

  async copyCardIdIfMissing(
    accountId: string,
    cardId: string,
    transaction?: Transaction
  ): Promise<number> {
    const [updated] = await BankTransaction.update(
      { cardId },
      {
        where: { userId: this.userId, accountId, cardId: null },
        transaction,
      }
    );
    return updated;
  }
}
