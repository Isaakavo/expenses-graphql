import { Op } from 'sequelize';
import { BankConnection, BankConnectionStatus } from '../models/bank-connection.js';

const LIVE_STATUSES: BankConnectionStatus[] = ['ACTIVE', 'NEEDS_ATTENTION', 'PAYMENT_REQUIRED'];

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
      where: { userId: this.userId, status: { [Op.in]: LIVE_STATUSES } },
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
