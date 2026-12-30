export type CategoryIdentity = {
  id: string;
  userId?: string | null;
  name: string;
  key?: string | null;
  icon?: string | null;
};

export const categoryFields = ({ id, userId, name, key, icon }: CategoryIdentity) => ({
  id,
  userId: userId ?? null,
  name,
  key: key ?? null,
  icon: icon ?? null,
  isSystem: key != null,
});
