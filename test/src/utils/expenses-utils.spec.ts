import { Op } from 'sequelize';
import { excludeGoalSpending, findIncomeByIdWithExpenses } from '../../../src/utils/expenses-utils.js';
import { Income } from '../../../src/models/income.js';
import { GoalRole } from '../../../src/generated/graphql.js';

afterEach(() => vi.restoreAllMocks());

describe('excludeGoalSpending', () => {
  it('keeps rows without a goal role as well as non-spending roles', () => {
    expect(excludeGoalSpending).toEqual({
      goalRole: { [Op.or]: { [Op.is]: null, [Op.ne]: GoalRole.SPENDING } },
    });
  });
});

describe('findIncomeByIdWithExpenses', () => {
  it('finds the incomes matching the given filter', async () => {
    const incomes = [{ id: 'income-1' }] as Income[];
    const findAll = vi.spyOn(Income, 'findAll').mockResolvedValue(incomes);

    await expect(findIncomeByIdWithExpenses({ userId: 'user-1' })).resolves.toBe(incomes);
    expect(findAll).toHaveBeenCalledWith({ where: { userId: 'user-1' } });
  });

  it('finds every income when no filter is given', async () => {
    const findAll = vi.spyOn(Income, 'findAll').mockResolvedValue([]);

    await findIncomeByIdWithExpenses();

    expect(findAll).toHaveBeenCalledWith({ where: {} });
  });
});
