import { DataTypes, Model, Sequelize } from 'sequelize';
import { CardPaymentMode, CurrencyCode } from '../generated/graphql.js';

export class Card extends Model {
  public id!: string;
  public userId!: string;
  public bank!: string;
  public alias!: string;
  public isDebit!: boolean;
  public isDigital!: boolean;
  public currency!: CurrencyCode | null;
  public archivedAt!: Date | null;
  public paymentMode!: CardPaymentMode | null;
  public statementDay!: number | null;
  public paymentDueDay!: number | null;
  // DECIMAL columns are returned as strings, DATEONLY as 'yyyy-MM-dd'
  public creditLimit!: string | null;
  public openingBalance!: string | null;
  public balanceSince!: string | null;
}

export const initCardModel = (sequelize: Sequelize) => {
  Card.init(
    {
      id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true,
      },
      userId: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      // change with alias
      alias: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      bank: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      isDigital: {
        type: DataTypes.BOOLEAN,
      },
      isDebit: {
        type: DataTypes.BOOLEAN,
      },
      currency: {
        type: DataTypes.CHAR(3),
        allowNull: true,
      },
      archivedAt: {
        type: DataTypes.DATE,
        allowNull: true,
      },
      paymentMode: {
        type: DataTypes.STRING(16),
        allowNull: true,
      },
      statementDay: {
        type: DataTypes.INTEGER,
        allowNull: true,
      },
      paymentDueDay: {
        type: DataTypes.INTEGER,
        allowNull: true,
      },
      creditLimit: {
        type: DataTypes.DECIMAL(12, 2),
        allowNull: true,
      },
      openingBalance: {
        type: DataTypes.DECIMAL(12, 2),
        allowNull: true,
      },
      balanceSince: {
        type: DataTypes.DATEONLY,
        allowNull: true,
      },
    },
    { sequelize }
  );
};
