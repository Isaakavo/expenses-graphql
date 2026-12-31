import { DataTypes, Model, Sequelize } from 'sequelize';

export class BankAccount extends Model {
  public id!: string;
  public userId!: string;
  public connectionId!: string;
  public providerAccountId!: string;
  public name!: string;
  public currency!: string;
  public cardId!: string | null;
  // BIGINT columns are returned as strings
  public balanceCents!: string | null;
  public balanceAt!: Date | null;
  public importEnabled!: boolean;
  public createdAt!: Date;
  public updatedAt!: Date;
}

export const initBankAccountModel = (sequelize: Sequelize) => {
  BankAccount.init(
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
      providerAccountId: {
        type: DataTypes.STRING(255),
        allowNull: false,
        field: 'provider_account_id',
      },
      name: {
        type: DataTypes.STRING(255),
        allowNull: false,
      },
      currency: {
        type: DataTypes.CHAR(3),
        allowNull: false,
      },
      cardId: {
        type: DataTypes.UUID,
        allowNull: true,
        field: 'card_id',
      },
      balanceCents: {
        type: DataTypes.BIGINT,
        allowNull: true,
        field: 'balance_cents',
      },
      balanceAt: {
        type: DataTypes.DATE,
        allowNull: true,
        field: 'balance_at',
      },
      importEnabled: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: true,
        field: 'import_enabled',
      },
    },
    {
      sequelize,
      tableName: 'bank_accounts',
      underscored: true,
      indexes: [
        {
          name: 'bank_accounts_connection_provider_account_id_key',
          unique: true,
          fields: ['connection_id', 'provider_account_id'],
        },
        { name: 'bank_accounts_user_id_idx', fields: ['user_id'] },
        { name: 'bank_accounts_card_id_idx', fields: ['card_id'] },
      ],
    }
  );
};
