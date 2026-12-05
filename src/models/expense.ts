import { DataTypes, ForeignKey, Model, Sequelize } from 'sequelize';
import { Card } from './card.js';
import { SubCategory } from './sub-category.js';
import { Category } from './category.js';
import { Period } from './periods.js';
import { CurrencyCode } from '../generated/graphql.js';

export type GoalRole = 'CONTRIBUTION' | 'SPENDING';

export type ExpenseWithCategory = Expense & {
  card: Card;
  sub_category: SubCategory & {
    category: Category;
  };
};

export class Expense extends Model {
  public id!: string;
  public userId!: string;
  public cardId!: ForeignKey<string>;
  public periodId!: ForeignKey<string>;
  public subCategoryId!: ForeignKey<string>;
  public goalId!: ForeignKey<string> | null;
  public goalRole!: GoalRole | null;
  public savingsFundId!: ForeignKey<string> | null;
  public recurrenceId!: ForeignKey<string> | null;
  public recurrenceIndex!: number | null;
  public concept!: string;
  public total!: number;
  public currency!: CurrencyCode;
  // DECIMAL columns are returned as strings, DATEONLY as 'yyyy-MM-dd'
  public originalTotal!: string | null;
  public originalCurrency!: CurrencyCode | null;
  public exchangeRate!: string | null;
  public rateDate!: string | null;
  public rateSource!: string | null;
  public fixedRate!: boolean;
  public comments!: string;
  public payBefore!: Date;
  public createdAt!: Date;
  public updatedAt!: Date;

  static associate() {
    this.belongsTo(Card, { foreignKey: 'cardId', as: 'card' });
    this.belongsTo(SubCategory, {
      foreignKey: 'subCategoryId',
      as: 'sub_category',
    });
    this.belongsTo(Period, { foreignKey: 'periodId', as: 'period' });
  }
}

export function initExpenseModel(sequelize: Sequelize) {
  Expense.init(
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
      subCategoryId: {
        type: DataTypes.UUID,
        allowNull: false,
        field: 'sub_category_id',
        references: {
          model: 'sub_categories',
          key: 'id',
        },
        onDelete: 'SET NULL',
      },
      periodId: {
        type: DataTypes.UUID,
        allowNull: false,
        field: 'period_id',
        references: {
          model: 'periods',
          key: 'id',
        },
        onDelete: 'SET NULL',
      },
      goalId: {
        type: DataTypes.UUID,
        allowNull: true,
        field: 'goal_id',
        references: {
          model: 'goals',
          key: 'id',
        },
        onDelete: 'RESTRICT',
      },
      goalRole: {
        type: DataTypes.ENUM('CONTRIBUTION', 'SPENDING'),
        allowNull: true,
        field: 'goal_role',
      },
      savingsFundId: {
        type: DataTypes.UUID,
        allowNull: true,
        field: 'savings_fund_id',
        references: {
          model: 'savings_funds',
          key: 'id',
        },
        onDelete: 'RESTRICT',
      },
      recurrenceId: {
        type: DataTypes.UUID,
        allowNull: true,
        field: 'recurrence_id',
        references: {
          model: 'expense_recurrences',
          key: 'id',
        },
        onDelete: 'RESTRICT',
      },
      recurrenceIndex: {
        type: DataTypes.INTEGER,
        allowNull: true,
        field: 'recurrence_index',
      },
      concept: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      total: {
        type: DataTypes.DECIMAL(12, 2),
        allowNull: false,
      },
      currency: {
        type: DataTypes.CHAR(3),
        allowNull: false,
        defaultValue: CurrencyCode.USD,
      },
      originalTotal: {
        type: DataTypes.DECIMAL(12, 2),
        allowNull: true,
        field: 'original_total',
      },
      originalCurrency: {
        type: DataTypes.CHAR(3),
        allowNull: true,
        field: 'original_currency',
      },
      exchangeRate: {
        type: DataTypes.DECIMAL(18, 10),
        allowNull: true,
        field: 'exchange_rate',
      },
      rateDate: {
        type: DataTypes.DATEONLY,
        allowNull: true,
        field: 'rate_date',
      },
      rateSource: {
        type: DataTypes.STRING(20),
        allowNull: true,
        field: 'rate_source',
      },
      fixedRate: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
        field: 'fixed_rate',
      },
      comments: {
        type: DataTypes.STRING,
        allowNull: true,
        field: 'comments',
      },
      payBefore: {
        type: DataTypes.DATE,
        allowNull: false,
        field: 'pay_before',
      },
      createdAt: {
        type: DataTypes.DATE,
        allowNull: false,
        field: 'created_at',
      },
      updatedAt: {
        type: DataTypes.DATE,
        field: 'updated_at',
      },
    },
    { sequelize, underscored: true }
  );
}
