import { QueryResolvers } from '../../../generated/graphql.js';
import { CategoryService } from '../../../service/category-service.js';

export const categorySuggestion: QueryResolvers['categorySuggestion'] = async (
  _,
  { concept },
  { user: { userId }, sequelizeClient }
) => {
  const suggestion = await new CategoryService(userId, sequelizeClient).getCategorySuggestion(concept);
  if (!suggestion) return null;
  const { category, subCategory } = suggestion;
  return {
    category: { id: category.id, userId: category.userId, name: category.name },
    subCategory: { id: subCategory.id, userId: subCategory.userId, name: subCategory.name },
  };
};
