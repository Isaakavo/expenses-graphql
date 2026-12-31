import { Op } from 'sequelize';
import { BankSyncRequest, BankSyncRequestKind } from '../models/bank-sync-request.js';

export type BankSyncRequestCreate = Pick<BankSyncRequest, 'connectionId' | 'kind'> &
  Partial<Pick<BankSyncRequest, 'requestedAt' | 'httpStatus'>>;

export class BankSyncRequestRepository {
  constructor(private userId: string) {}

  async create(fields: BankSyncRequestCreate): Promise<BankSyncRequest> {
    return BankSyncRequest.create({ ...fields, userId: this.userId });
  }

  async listSince(since: Date): Promise<BankSyncRequest[]> {
    return BankSyncRequest.findAll({
      where: { userId: this.userId, requestedAt: { [Op.gte]: since } },
      order: [['requestedAt', 'ASC']],
    });
  }

  async countSince(since: Date): Promise<number> {
    return BankSyncRequest.count({
      where: { userId: this.userId, requestedAt: { [Op.gte]: since } },
    });
  }

  async countKindSince(kind: BankSyncRequestKind, since: Date): Promise<number> {
    return BankSyncRequest.count({
      where: { userId: this.userId, kind, requestedAt: { [Op.gte]: since } },
    });
  }

  async lastOfKind(kind: BankSyncRequestKind): Promise<BankSyncRequest | null> {
    return BankSyncRequest.findOne({
      where: { userId: this.userId, kind },
      order: [['requestedAt', 'DESC']],
    });
  }

  async updateHttpStatus(id: string, httpStatus: number | null): Promise<BankSyncRequest | null> {
    const request = await BankSyncRequest.findOne({ where: { id, userId: this.userId } });
    return request && request.update({ httpStatus });
  }
}
