import { Op } from 'sequelize';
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
      'syncedThrough' | 'historyDeliveredFrom' | 'lastSyncedAt' | 'lastErrors' | 'syncLeaseUntil'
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

  async update(id: string, fields: BankConnectionUpdate): Promise<BankConnection | null> {
    const connection = await BankConnection.findOne({ where: { id, userId: this.userId } });
    return connection && connection.update(fields);
  }

  async delete(id: string): Promise<number> {
    return BankConnection.destroy({ where: { id, userId: this.userId } });
  }
}
