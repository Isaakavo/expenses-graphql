import { CategoryRepository } from '../repository/category-repository.js';
import { ExpenseRepository } from '../repository/expense-repository.js';
import { CategoryDTO, SubCategoryDTO } from '../dto';
import { Sequelize } from 'sequelize';

export type CategorySuggestionDTO = {
  category: CategoryDTO;
  subCategory: SubCategoryDTO;
};

export class CategoryService {
  userId: string;
  sequelize: Sequelize;
  private categoryRepository: CategoryRepository;
  private expenseRepository: ExpenseRepository;

  constructor(userId: string, sequelize: Sequelize) {
    this.userId = userId;
    this.sequelize = sequelize;
    this.categoryRepository = new CategoryRepository(userId, sequelize);
    this.expenseRepository = new ExpenseRepository(userId, sequelize);
  }

  async getCategoryList() {
    return this.categoryRepository.getCategoryList();
  }

  async getCategorySuggestion(concept: string): Promise<CategorySuggestionDTO | null> {
    const expense = await this.expenseRepository.getLatestExpenseWithConcept(concept);
    const subCategory = expense?.category.subCategories?.[0];
    return subCategory ? { category: expense.category, subCategory } : null;
  }
}
