import { QueryResolvers } from '../../../generated/graphql.js';
import { CategoryService } from '../../../service/category-service.js';
import { categoryFields } from '../../../utils/category-fields.js';

export const categorySuggestion: QueryResolvers['categorySuggestion'] = async (
  _,
  { concept },
  { user: { userId }, sequelizeClient }
) => {
  const suggestion = await new CategoryService(userId, sequelizeClient).getCategorySuggestion(concept);
  if (!suggestion) return null;
  const { category, subCategory } = suggestion;
  return {
    category: categoryFields(category),
    subCategory: categoryFields(subCategory),
  };
};
