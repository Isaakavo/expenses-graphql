import { DataTypes, Model, Sequelize } from 'sequelize';

export type SavingsMovementKind = 'DEPOSIT' | 'WITHDRAWAL' | 'INTEREST' | 'ADJUSTMENT' | 'TRANSFER';
export type SavingsDirection = 'IN' | 'OUT';

export class SavingsMovement extends Model {
  public id!: string;
  public userId!: string;
  public fundId!: string;
  public kind!: SavingsMovementKind;
  public direction!: SavingsDirection;
  public amount!: string;
  public occurredOn!: string;
  public comment!: string | null;
  public transferId!: string | null;
  public exchangeRate!: string | null;
  public auto!: boolean;
  public periodMonth!: string | null;
  public dismissedAt!: Date | null;
  public createdAt!: Date;
  public updatedAt!: Date;
}

export const initSavingsMovementModel = (sequelize: Sequelize) => {
  SavingsMovement.init(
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
      fundId: {
        type: DataTypes.UUID,
        allowNull: false,
        field: 'fund_id',
        references: { model: 'savings_funds', key: 'id' },
        onDelete: 'RESTRICT',
      },
      kind: {
        type: DataTypes.STRING(16),
        allowNull: false,
      },
      direction: {
        type: DataTypes.STRING(3),
        allowNull: false,
      },
      amount: {
        type: DataTypes.DECIMAL(12, 2),
        allowNull: false,
      },
      occurredOn: {
        type: DataTypes.DATEONLY,
        allowNull: false,
        field: 'occurred_on',
      },
      comment: {
        type: DataTypes.STRING(255),
        allowNull: true,
      },
      transferId: {
        type: DataTypes.UUID,
        allowNull: true,
        field: 'transfer_id',
      },
      exchangeRate: {
        type: DataTypes.DECIMAL(20, 10),
        allowNull: true,
        field: 'exchange_rate',
      },
      auto: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      periodMonth: {
        type: DataTypes.DATEONLY,
        allowNull: true,
        field: 'period_month',
      },
      dismissedAt: {
        type: DataTypes.DATE,
        allowNull: true,
        field: 'dismissed_at',
      },
    },
    {
      sequelize,
      tableName: 'savings_movements',
      underscored: true,
      indexes: [
        { name: 'savings_movements_fund_date_idx', fields: ['fund_id', 'occurred_on'] },
        {
          name: 'savings_movements_auto_month_idx',
          unique: true,
          fields: ['fund_id', 'period_month'],
          where: { auto: true },
        },
      ],
    }
  );
};
