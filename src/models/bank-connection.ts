import { DataTypes, Model, Sequelize } from 'sequelize';
import { LIVE_BANK_CONNECTION_STATUSES } from '../utils/bank-connection.js';

export type BankConnectionStatus = 'ACTIVE' | 'NEEDS_ATTENTION' | 'REVOKED' | 'PAYMENT_REQUIRED';

export class BankConnection extends Model {
  public id!: string;
  public userId!: string;
  public credentialCiphertext!: string;
  public credentialIv!: string;
  public credentialAuthTag!: string;
  public keyVersion!: number;
  public importStartDate!: string;
  public status!: BankConnectionStatus;
  public syncedThrough!: string | null;
  public historyDeliveredFrom!: string | null;
  public lastSyncedAt!: Date | null;
  public lastErrors!: string | null;
  public syncLeaseUntil!: Date | null;
  public syncContinuationUntil!: Date | null;
  public createdAt!: Date;
  public updatedAt!: Date;
}

export const initBankConnectionModel = (sequelize: Sequelize) => {
  BankConnection.init(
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
      credentialCiphertext: {
        type: DataTypes.TEXT,
        allowNull: false,
        field: 'credential_ciphertext',
      },
      credentialIv: {
        type: DataTypes.STRING(255),
        allowNull: false,
        field: 'credential_iv',
      },
      credentialAuthTag: {
        type: DataTypes.STRING(255),
        allowNull: false,
        field: 'credential_auth_tag',
      },
      keyVersion: {
        type: DataTypes.INTEGER,
        allowNull: false,
        field: 'key_version',
      },
      importStartDate: {
        type: DataTypes.DATEONLY,
        allowNull: false,
        field: 'import_start_date',
      },
      status: {
        type: DataTypes.STRING(32),
        allowNull: false,
      },
      syncedThrough: {
        type: DataTypes.DATEONLY,
        allowNull: true,
        field: 'synced_through',
      },
      historyDeliveredFrom: {
        type: DataTypes.DATEONLY,
        allowNull: true,
        field: 'history_delivered_from',
      },
      lastSyncedAt: {
        type: DataTypes.DATE,
        allowNull: true,
        field: 'last_synced_at',
      },
      lastErrors: {
        type: DataTypes.TEXT,
        allowNull: true,
        field: 'last_errors',
      },
      syncLeaseUntil: {
        type: DataTypes.DATE,
        allowNull: true,
        field: 'sync_lease_until',
      },
      syncContinuationUntil: {
        type: DataTypes.DATE,
        allowNull: true,
        field: 'sync_continuation_until',
      },
    },
    {
      sequelize,
      tableName: 'bank_connections',
      underscored: true,
      indexes: [
        { name: 'bank_connections_user_id_idx', fields: ['user_id'] },
        {
          name: 'bank_connections_one_live_idx',
          unique: true,
          fields: ['user_id'],
          where: { status: [...LIVE_BANK_CONNECTION_STATUSES] },
        },
      ],
    }
  );
};
