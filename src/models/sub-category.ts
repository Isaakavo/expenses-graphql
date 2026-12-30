import { Category } from './category.js';
import { DataTypes, Model, Sequelize } from 'sequelize';

export class SubCategory extends Model {
  public id!: string;
  public userId!: string | null;
  public name!: string;
  public key!: string | null;
  public icon!: string | null;
  public archivedAt!: Date | null;
  public categoryId!: string;
  public createdAt!: Date;
  public updatedAt!: Date;

  static associate() {
    this.belongsTo(Category, { foreignKey: 'categoryId', as: 'category' });
  }
}

export const initSubCategoryModel = (sequelize: Sequelize) => {
  SubCategory.init(
    {
      id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true,
      },
      userId: {
        type: DataTypes.UUID,
        allowNull: true,
        field: 'user_id',
      },
      name: {
        type: DataTypes.STRING,
        allowNull: false,
      },
      key: {
        type: DataTypes.STRING,
        allowNull: true,
        unique: true,
      },
      icon: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      archivedAt: {
        type: DataTypes.DATE,
        allowNull: true,
        field: 'archived_at',
      },
      categoryId: {
        type: DataTypes.UUID,
        allowNull: false,
        field: 'category_id',
        references: {
          model: 'categories',
          key: 'id',
        },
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
    {
      sequelize,
      underscored: true,
      indexes: [{ name: 'sub_categories_parent_name_unique', unique: true, fields: ['category_id', 'name'] }],
    }
  );
};
