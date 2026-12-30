import { DataTypes, Model, Sequelize } from 'sequelize';
import { CategorySettings } from './category-settings.js';
import { IncomeCategoryAllocation } from './income-category-allocation.js';
import { SubCategory } from './sub-category.js';

export class Category extends Model {
  public id!: string;
  public userId!: string | null;
  public name!: string;
  public key!: string | null;
  public icon!: string | null;
  public archivedAt!: Date | null;
  public subCategory!: SubCategory[];
  public createdAt!: Date;
  public updatedAt!: Date;

  static associate() {
    this.hasMany(CategorySettings);
    this.hasMany(IncomeCategoryAllocation);
    this.hasMany(SubCategory, { as: 'subCategory', foreignKey: 'category_id' });
  }
}

export const initCategoryModel = (sequelize: Sequelize) => {
  Category.init(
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
      indexes: [{ name: 'categories_owner_name_unique', unique: true, fields: ['user_id', 'name'] }],
    }
  );
};
