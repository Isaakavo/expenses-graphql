import { DataTypes, Model, Sequelize } from 'sequelize';

export class CardPayment extends Model {
  public id!: string;
  public userId!: string;
  public cardId!: string;
  // DECIMAL columns are returned as strings, DATEONLY as 'yyyy-MM-dd'
  public amount!: string;
  public paidOn!: string;
  public comment!: string | null;
  public periodId!: string | null;
  public createdAt!: Date;
  public updatedAt!: Date;
}

export const initCardPaymentModel = (sequelize: Sequelize) => {
  CardPayment.init(
    {
      id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true,
      },
      userId: {
        type: DataTypes.STRING,
        allowNull: false,
        field: 'user_id',
      },
      cardId: {
        type: DataTypes.UUID,
        allowNull: false,
        field: 'card_id',
      },
      amount: {
        type: DataTypes.DECIMAL(12, 2),
        allowNull: false,
      },
      paidOn: {
        type: DataTypes.DATEONLY,
        allowNull: false,
        field: 'paid_on',
      },
      comment: {
        type: DataTypes.STRING(255),
        allowNull: true,
      },
      periodId: {
        type: DataTypes.UUID,
        allowNull: true,
        field: 'period_id',
      },
    },
    {
      sequelize,
      tableName: 'card_payments',
      underscored: true,
      indexes: [{ name: 'card_payments_card_id_paid_on_idx', fields: ['card_id', 'paid_on'] }],
    }
  );
};
