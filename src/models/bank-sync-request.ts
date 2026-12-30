import { DataTypes, Model, Sequelize } from 'sequelize';

export type BankSyncRequestKind = 'DAILY' | 'MANUAL' | 'BACKFILL';

export class BankSyncRequest extends Model {
  public id!: string;
  public userId!: string;
  public connectionId!: string;
  public kind!: BankSyncRequestKind;
  public requestedAt!: Date;
  public httpStatus!: number | null;
}

export const initBankSyncRequestModel = (sequelize: Sequelize) => {
  BankSyncRequest.init(
    {
      id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true,
      },
      userId: {
        type: DataTypes.STRING(255),
        allowNull: false,
        field: 'user_id',
      },
      connectionId: {
        type: DataTypes.UUID,
        allowNull: false,
        field: 'connection_id',
      },
      kind: {
        type: DataTypes.STRING(16),
        allowNull: false,
      },
      requestedAt: {
        type: DataTypes.DATE,
        allowNull: false,
        defaultValue: DataTypes.NOW,
        field: 'requested_at',
      },
      httpStatus: {
        type: DataTypes.INTEGER,
        allowNull: true,
        field: 'http_status',
      },
    },
    {
      sequelize,
      tableName: 'bank_sync_requests',
      underscored: true,
      timestamps: false,
      indexes: [
        { name: 'bank_sync_requests_user_id_requested_at_idx', fields: ['user_id', 'requested_at'] },
        { name: 'bank_sync_requests_connection_id_idx', fields: ['connection_id'] },
      ],
    }
  );
};
