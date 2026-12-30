import { DataTypes, Model, Op, Sequelize } from 'sequelize';

export class UserCategoryPreference extends Model {
  public id!: string;
  public userId!: string;
  public categoryId!: string | null;
  public subCategoryId!: string | null;
  public customName!: string | null;
  public icon!: string | null;
  public hiddenAt!: Date | null;
  public createdAt!: Date;
  public updatedAt!: Date;
}

export const initUserCategoryPreferenceModel = (sequelize: Sequelize) => {
  UserCategoryPreference.init(
    {
      id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true,
      },
      userId: {
        type: DataTypes.UUID,
        allowNull: false,
      },
      categoryId: {
        type: DataTypes.UUID,
        allowNull: true,
        references: { model: 'categories', key: 'id' },
        onDelete: 'CASCADE',
      },
      subCategoryId: {
        type: DataTypes.UUID,
        allowNull: true,
        references: { model: 'sub_categories', key: 'id' },
        onDelete: 'CASCADE',
      },
      customName: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      icon: {
        type: DataTypes.STRING,
        allowNull: true,
      },
      hiddenAt: {
        type: DataTypes.DATE,
        allowNull: true,
      },
    },
    {
      sequelize,
      tableName: 'user_category_preferences',
      underscored: true,
      validate: {
        oneTarget(this: UserCategoryPreference) {
          if ((this.categoryId == null) === (this.subCategoryId == null)) {
            throw new Error('A preference targets exactly one category or sub-category');
          }
        },
      },
      indexes: [
        {
          name: 'user_category_preferences_category_unique',
          unique: true,
          fields: ['user_id', 'category_id'],
          where: { category_id: { [Op.ne]: null } },
        },
        {
          name: 'user_category_preferences_sub_category_unique',
          unique: true,
          fields: ['user_id', 'sub_category_id'],
          where: { sub_category_id: { [Op.ne]: null } },
        },
      ],
    }
  );
};
