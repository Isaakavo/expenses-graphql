import { Op, Transaction } from 'sequelize';
import { BankConnection } from '../models/bank-connection.js';
import { LIVE_BANK_CONNECTION_STATUSES } from '../utils/bank-connection.js';

export type BankConnectionCreate = Pick<
  BankConnection,
  | 'credentialCiphertext'
  | 'credentialIv'
  | 'credentialAuthTag'
  | 'keyVersion'
  | 'importStartDate'
  | 'status'
> &
  Partial<
    Pick<
      BankConnection,
      | 'syncedThrough'
      | 'historyDeliveredFrom'
      | 'lastSyncedAt'
      | 'lastErrors'
      | 'syncLeaseUntil'
      | 'syncContinuationUntil'
    >
  >;

export type BankConnectionUpdate = Partial<
  Pick<
    BankConnection,
    | 'credentialCiphertext'
    | 'credentialIv'
    | 'credentialAuthTag'
    | 'keyVersion'
    | 'importStartDate'
    | 'status'
    | 'syncedThrough'
    | 'historyDeliveredFrom'
    | 'lastSyncedAt'
    | 'lastErrors'
    | 'syncLeaseUntil'
    | 'syncContinuationUntil'
  >
>;

export class BankConnectionRepository {
  constructor(private userId: string) {}

  async findLive(): Promise<BankConnection | null> {
    return BankConnection.findOne({
      where: { userId: this.userId, status: { [Op.in]: [...LIVE_BANK_CONNECTION_STATUSES] } },
    });
  }

  async findCurrent(): Promise<BankConnection | null> {
    const live = await this.findLive();
    if (live) {
      return live;
    }
    return BankConnection.findOne({
      where: { userId: this.userId },
      order: [
        ['updatedAt', 'DESC'],
        ['createdAt', 'DESC'],
      ],
    });
  }

  async find(id: string): Promise<BankConnection | null> {
    return BankConnection.findOne({ where: { id, userId: this.userId } });
  }

  async create(fields: BankConnectionCreate): Promise<BankConnection> {
    return BankConnection.create({ ...fields, userId: this.userId });
  }

  async update(
    id: string,
    fields: BankConnectionUpdate,
    transaction?: Transaction
  ): Promise<BankConnection | null> {
    const connection = await BankConnection.findOne({
      where: { id, userId: this.userId },
      transaction,
    });
    return connection && connection.update(fields, { transaction });
  }

  async tryAcquireLease(id: string, until: Date, now: Date): Promise<boolean> {
    const [updated] = await BankConnection.update(
      { syncLeaseUntil: until },
      {
        where: {
          id,
          userId: this.userId,
          [Op.or]: [{ syncLeaseUntil: null }, { syncLeaseUntil: { [Op.lt]: now } }],
        },
      }
    );
    return updated === 1;
  }

  async renewLease(id: string, until: Date): Promise<boolean> {
    const [updated] = await BankConnection.update(
      { syncLeaseUntil: until },
      { where: { id, userId: this.userId } }
    );
    return updated === 1;
  }

  async clearLease(id: string): Promise<void> {
    await BankConnection.update(
      { syncLeaseUntil: null },
      { where: { id, userId: this.userId } }
    );
  }

  async delete(id: string, transaction?: Transaction): Promise<number> {
    return BankConnection.destroy({ where: { id, userId: this.userId }, transaction });
  }
}
