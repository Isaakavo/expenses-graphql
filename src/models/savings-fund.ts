import { DataTypes, Model, Sequelize } from 'sequelize';
import { CurrencyCode } from '../generated/graphql.js';

export class SavingsFund extends Model {
  public id!: string;
  public userId!: string;
  public name!: string;
  public currency!: CurrencyCode;
  public isDefault!: boolean;
  public archivedAt!: Date | null;
  public openingBalance!: string | null;
  public openingDate!: string | null;
  public annualRate!: string | null;
  public interestSince!: string | null;
  public createdAt!: Date;
  public updatedAt!: Date;
}

export const initSavingsFundModel = (sequelize: Sequelize) => {
  SavingsFund.init(
    {
      id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true,
      },
      userId: {
        type: DataTypes.UUID,
        allowNull: false,
        field: 'user_id',
      },
      name: {
        type: DataTypes.STRING(100),
        allowNull: false,
      },
      currency: {
        type: DataTypes.CHAR(3),
        allowNull: false,
      },
      isDefault: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
        field: 'is_default',
      },
      archivedAt: {
        type: DataTypes.DATE,
        allowNull: true,
        field: 'archived_at',
      },
      openingBalance: {
        type: DataTypes.DECIMAL(12, 2),
        allowNull: true,
        field: 'opening_balance',
      },
      openingDate: {
        type: DataTypes.DATEONLY,
        allowNull: true,
        field: 'opening_date',
      },
      annualRate: {
        type: DataTypes.DECIMAL(7, 6),
        allowNull: true,
        field: 'annual_rate',
      },
      interestSince: {
        type: DataTypes.DATEONLY,
        allowNull: true,
        field: 'interest_since',
      },
    },
    {
      sequelize,
      tableName: 'savings_funds',
      underscored: true,
      indexes: [{ name: 'savings_funds_user_id_idx', fields: ['user_id'] }],
    }
  );
};
