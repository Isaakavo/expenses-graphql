export type CategoryDTO = {
  id: string;
  userId: string | null;
  name: string;
  key: string | null;
  icon: string | null;
  subCategories: SubCategoryDTO[];
  createdAt: Date;
  updatedAt: Date;
};

export type SubCategoryDTO = {
  id: string;
  userId: string | null;
  categoryId: string;
  name: string;
  key: string | null;
  icon: string | null;
  createdAt: Date;
  updatedAt: Date;
};

export type CategorySettingDTO = {
  id: string;
  userId: string;
  category: CategoryDTO;
  categoryId: string;
  percentage: number;
}