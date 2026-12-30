import { QueryResolvers } from 'generated/graphql';
import { CategoryService } from '../../../service/category-service.js';
import { categoryFields } from '../../../utils/category-fields.js';

export const categoryList: QueryResolvers['categoryList'] = async (
  _,
  __,
  { user: { userId }, sequelizeClient }
) => {
  const categoryService = new CategoryService(userId, sequelizeClient);

  const categories = await categoryService.getCategoryList();  

  return categories.map((category) => ({
    ...categoryFields(category),
    subCategory: category?.subCategory?.map((sub) => ({
      ...categoryFields(sub),
      createdAt: sub.createdAt,
      updatedAt: sub.updatedAt,
    })),
    createdAt: category.createdAt,
    updatedAt: category.createdAt,
  }));
};
