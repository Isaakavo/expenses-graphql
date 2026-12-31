import { DataTypes, Model, Op, Sequelize } from 'sequelize';

export type BankTransactionStatus =
  | 'TO_REVIEW'
  | 'LINKED'
  | 'IMPORTED'
  | 'IGNORED'
  | 'REMOVED'
  | 'NEEDS_DATE';

export type BankSuggestedKind =
  | 'EXPENSE'
  | 'CARD_PAYMENT'
  | 'INCOME'
  | 'REFUND'
  | 'SAVINGS_TRANSFER'
  | 'OTHER_INFLOW';

export type DismissedMatchKind = 'expense' | 'card_payment' | 'income';

export type DismissedMatch = {
  kind: DismissedMatchKind;
  id: string;
};

export class BankTransaction extends Model {
  public id!: string;
  public userId!: string;
  public accountId!: string | null;
  public cardId!: string | null;
  public providerTransactionId!: string;
  // BIGINT columns are returned as strings, DATEONLY as 'yyyy-MM-dd'
  public amountCents!: string;
  public currency!: string;
  public description!: string;
  public normalizedDescription!: string;
  public postedOn!: string | null;
  public pending!: boolean;
  public status!: BankTransactionStatus;
  public suggestedKind!: BankSuggestedKind | null;
  public suggestedCategoryId!: string | null;
  public suggestedSubcategoryId!: string | null;
  public pairId!: string | null;
  public expenseId!: string | null;
  public cardPaymentId!: string | null;
  public incomeId!: string | null;
  public matchExpenseId!: string | null;
  public matchCardPaymentId!: string | null;
  public matchIncomeId!: string | null;
  public dismissedMatches!: DismissedMatch[];
  public confirmedAmountCents!: string | null;
  public createdAt!: Date;
  public updatedAt!: Date;
}

export const initBankTransactionModel = (sequelize: Sequelize) => {
  BankTransaction.init(
    {
      id: {
        type: DataTypes.UUID,
        defaultValue: DataTypes.UUIDV4,
        primaryKey: true,
      },
      userId: {
        type: DataTypes.STRING(255),
        allowNull: false,
        field: 'user_id',
      },
      accountId: {
        type: DataTypes.UUID,
        allowNull: true,
        field: 'account_id',
        references: { model: 'bank_accounts', key: 'id' },
        onDelete: 'SET NULL',
      },
      cardId: {
        type: DataTypes.UUID,
        allowNull: true,
        field: 'card_id',
        references: { model: 'Cards', key: 'id' },
        onDelete: 'SET NULL',
      },
      providerTransactionId: {
        type: DataTypes.STRING(255),
        allowNull: false,
        field: 'provider_transaction_id',
      },
      amountCents: {
        type: DataTypes.BIGINT,
        allowNull: false,
        field: 'amount_cents',
      },
      currency: {
        type: DataTypes.CHAR(3),
        allowNull: false,
      },
      description: {
        type: DataTypes.TEXT,
        allowNull: false,
      },
      normalizedDescription: {
        type: DataTypes.TEXT,
        allowNull: false,
        field: 'normalized_description',
      },
      postedOn: {
        type: DataTypes.DATEONLY,
        allowNull: true,
        field: 'posted_on',
      },
      pending: {
        type: DataTypes.BOOLEAN,
        allowNull: false,
        defaultValue: false,
      },
      status: {
        type: DataTypes.STRING(16),
        allowNull: false,
      },
      suggestedKind: {
        type: DataTypes.STRING(32),
        allowNull: true,
        field: 'suggested_kind',
      },
      suggestedCategoryId: {
        type: DataTypes.UUID,
        allowNull: true,
        field: 'suggested_category_id',
        references: { model: 'categories', key: 'id' },
        onDelete: 'SET NULL',
      },
      suggestedSubcategoryId: {
        type: DataTypes.UUID,
        allowNull: true,
        field: 'suggested_subcategory_id',
        references: { model: 'sub_categories', key: 'id' },
        onDelete: 'SET NULL',
      },
      pairId: {
        type: DataTypes.UUID,
        allowNull: true,
        field: 'pair_id',
      },
      expenseId: {
        type: DataTypes.UUID,
        allowNull: true,
        field: 'expense_id',
      },
      cardPaymentId: {
        type: DataTypes.UUID,
        allowNull: true,
        field: 'card_payment_id',
      },
      incomeId: {
        type: DataTypes.UUID,
        allowNull: true,
        field: 'income_id',
      },
      matchExpenseId: {
        type: DataTypes.UUID,
        allowNull: true,
        field: 'match_expense_id',
        references: { model: 'expenses', key: 'id' },
        onDelete: 'SET NULL',
      },
      matchCardPaymentId: {
        type: DataTypes.UUID,
        allowNull: true,
        field: 'match_card_payment_id',
        references: { model: 'card_payments', key: 'id' },
        onDelete: 'SET NULL',
      },
      matchIncomeId: {
        type: DataTypes.UUID,
        allowNull: true,
        field: 'match_income_id',
        references: { model: 'incomes', key: 'id' },
        onDelete: 'SET NULL',
      },
      dismissedMatches: {
        type: DataTypes.JSONB,
        allowNull: false,
        defaultValue: [],
        field: 'dismissed_matches',
      },
      confirmedAmountCents: {
        type: DataTypes.BIGINT,
        allowNull: true,
        field: 'confirmed_amount_cents',
      },
    },
    {
      sequelize,
      tableName: 'bank_transactions',
      underscored: true,
      indexes: [
        {
          name: 'bank_transactions_account_provider_transaction_id_key',
          unique: true,
          fields: ['account_id', 'provider_transaction_id'],
          where: { account_id: { [Op.ne]: null } },
        },
        { name: 'bank_transactions_user_id_status_idx', fields: ['user_id', 'status'] },
        { name: 'bank_transactions_account_id_idx', fields: ['account_id'] },
        { name: 'bank_transactions_card_id_idx', fields: ['card_id'] },
        { name: 'bank_transactions_pair_id_idx', fields: ['pair_id'] },
        {
          name: 'bank_transactions_expense_id_active_idx',
          unique: true,
          fields: ['expense_id'],
          where: { expense_id: { [Op.ne]: null }, status: { [Op.ne]: 'IGNORED' } },
        },
        {
          name: 'bank_transactions_card_payment_id_active_idx',
          unique: true,
          fields: ['card_payment_id', Sequelize.literal('(amount_cents > 0)')],
          where: { card_payment_id: { [Op.ne]: null }, status: { [Op.ne]: 'IGNORED' } },
        },
        {
          name: 'bank_transactions_income_id_active_idx',
          unique: true,
          fields: ['income_id'],
          where: { income_id: { [Op.ne]: null }, status: { [Op.ne]: 'IGNORED' } },
        },
      ],
    }
  );
};
