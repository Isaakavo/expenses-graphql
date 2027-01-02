import { Sequelize } from 'sequelize';
import { CardPaymentMode } from '../../../../src/generated/graphql.js';
import { BankAccount } from '../../../../src/models/bank-account.js';
import { BankConnection } from '../../../../src/models/bank-connection.js';
import { BankTransaction } from '../../../../src/models/bank-transaction.js';
import { Card } from '../../../../src/models/card.js';
import { Category } from '../../../../src/models/category.js';
import { Period } from '../../../../src/models/periods.js';
import { SubCategory } from '../../../../src/models/sub-category.js';
import { useSqliteModels } from '../../repository/sqlite-test-db.js';
import { buildContext, execute, userId } from '../graphql-test-server.js';

vi.mock('../../../../src/logger.js', () => ({ logger: { info: vi.fn(), error: vi.fn() } }));

describe('bank create mutations', () => {
  const db = useSqliteModels();
  const run = <TData = Record<string, unknown>>(query: string) =>
    execute<TData>(query, {}, buildContext({ sequelizeClient: db() as Sequelize }));

  it('creates an expense, a card payment, income and a refund from the inbox', async () => {
    const debit = await Card.create({ userId, bank: 'BofA', isDebit: true });
    const credit = await Card.create({
      userId,
      bank: 'Chase',
      isDebit: false,
      paymentMode: CardPaymentMode.FORTNIGHTLY,
      openingBalance: '0.00',
      balanceSince: '2026-12-01',
    });
    const connection = await BankConnection.create({
      userId,
      credentialCiphertext: 'cipher',
      credentialIv: 'iv',
      credentialAuthTag: 'tag',
      keyVersion: 1,
      importStartDate: '2026-12-01',
      status: 'ACTIVE',
    });
    const checking = await BankAccount.create({
      userId,
      connectionId: connection.id,
      providerAccountId: 'chk-1',
      name: 'Checking',
      currency: 'USD',
      cardId: debit.id,
      importEnabled: true,
    });
    const cardAccount = await BankAccount.create({
      userId,
      connectionId: connection.id,
      providerAccountId: 'cc-1',
      name: 'Freedom',
      currency: 'USD',
      cardId: credit.id,
      importEnabled: true,
    });
    const period = await Period.create({
      userId,
      type: 'FORTNIGHTLY',
      startDate: new Date('2026-12-01T00:00:00Z'),
      endDate: new Date('2026-12-14T00:00:00Z'),
    });
    const category = await Category.create({ name: 'Food' });
    const subcategory = await SubCategory.create({ name: 'Out', categoryId: category.id });
    const expenseRow = await BankTransaction.create({
      userId,
      accountId: checking.id,
      cardId: debit.id,
      providerTransactionId: 'exp-1',
      amountCents: '-1250',
      currency: 'USD',
      description: 'Coffee Shop',
      normalizedDescription: 'coffee shop',
      postedOn: '2026-12-10',
      status: 'TO_REVIEW',
    });

    const created = await run<{ createExpense: { id: string } }>(
      `mutation {
        createExpense(input: {
          concept: "Coffee Shop"
          total: 12.5
          payBefore: "2026-12-10"
          periodId: "${period.id}"
          categoryId: "${category.id}"
          subCategoryId: "${subcategory.id}"
          bankTransactionId: "${expenseRow.id}"
        }) { id }
      }`
    );
    expect(created.errors).toBeUndefined();
    expect(created.data?.createExpense.id).toBeTruthy();

    const payRow = await BankTransaction.create({
      userId,
      accountId: cardAccount.id,
      cardId: credit.id,
      providerTransactionId: 'pay-1',
      amountCents: '1800',
      currency: 'USD',
      description: 'Payment thank you',
      normalizedDescription: 'payment thank you',
      postedOn: '2026-12-12',
      status: 'TO_REVIEW',
    });
    const paid = await run<{ recordCardPayment: { fromBank: boolean } }>(
      `mutation {
        recordCardPayment(input: {
          cardId: "${credit.id}"
          amount: 18
          paidOn: "2026-12-12"
          periodId: "${period.id}"
          bankTransactionId: "${payRow.id}"
        }) { fromBank }
      }`
    );
    expect(paid.errors).toBeUndefined();
    expect(paid.data?.recordCardPayment.fromBank).toBe(true);
    const balances = await run<{ cardBalances: { cards: { lastPayment: { fromBank: boolean } | null }[] } }>(
      'query { cardBalances(today: "2026-12-20") { cards { lastPayment { fromBank } } } }'
    );
    expect(balances.data?.cardBalances.cards[0]?.lastPayment?.fromBank).toBe(true);

    const incomeRow = await BankTransaction.create({
      userId,
      accountId: checking.id,
      cardId: debit.id,
      providerTransactionId: 'inc-1',
      amountCents: '400000',
      currency: 'USD',
      description: 'ACME PAYROLL',
      normalizedDescription: 'acme payroll',
      postedOn: '2026-11-20',
      status: 'TO_REVIEW',
    });
    const income = await run<{ confirmBankIncome: { status: string } }>(
      `mutation { confirmBankIncome(bankTransactionId: "${incomeRow.id}", mode: CREATE) { status } }`
    );
    expect(income.errors).toBeUndefined();
    expect(income.data?.confirmBankIncome.status).toBe('IMPORTED');

    const store = await run<{ createExpense: { id: string } }>(
      `mutation {
        createExpense(input: {
          concept: "Store"
          total: 20
          payBefore: "2026-12-08"
          periodId: "${period.id}"
          categoryId: "${category.id}"
          subCategoryId: "${subcategory.id}"
          cardId: "${credit.id}"
        }) { id }
      }`
    );
    const refundRow = await BankTransaction.create({
      userId,
      accountId: cardAccount.id,
      cardId: credit.id,
      providerTransactionId: 'ref-1',
      amountCents: '500',
      currency: 'USD',
      description: 'Store refund',
      normalizedDescription: 'store refund',
      postedOn: '2026-12-10',
      status: 'TO_REVIEW',
    });
    const dismissLive = async (): Promise<void> => {
      const inbox = await run<{ bankInbox: { id: string; matchExpenseId: string | null }[] }>(
        'query { bankInbox { id matchExpenseId } }'
      );
      if (inbox.data?.bankInbox.find((item) => item.id === refundRow.id)?.matchExpenseId) {
        await run(`mutation { dismissBankMatch(bankTransactionId: "${refundRow.id}") { id } }`);
        await dismissLive();
      }
    };
    await dismissLive();
    const refund = await run<{ confirmBankRefund: { status: string } }>(
      `mutation {
        confirmBankRefund(bankTransactionId: "${refundRow.id}", expenseId: "${store.data?.createExpense.id}") {
          status
        }
      }`
    );
    expect(refund.errors).toBeUndefined();
    expect(refund.data?.confirmBankRefund.status).toBe('IMPORTED');
  });

  it('shows the UPDATED badge on bankInbox after a posted amount change', async () => {
    const debit = await Card.create({ userId, bank: 'BofA', isDebit: true });
    const connection = await BankConnection.create({
      userId,
      credentialCiphertext: 'cipher',
      credentialIv: 'iv',
      credentialAuthTag: 'tag',
      keyVersion: 1,
      importStartDate: '2026-12-01',
      status: 'ACTIVE',
    });
    const checking = await BankAccount.create({
      userId,
      connectionId: connection.id,
      providerAccountId: 'chk-1',
      name: 'Checking',
      currency: 'USD',
      cardId: debit.id,
      importEnabled: true,
    });
    const period = await Period.create({
      userId,
      type: 'FORTNIGHTLY',
      startDate: new Date('2026-12-01T00:00:00Z'),
      endDate: new Date('2026-12-14T00:00:00Z'),
    });
    const category = await Category.create({ name: 'Food' });
    const subcategory = await SubCategory.create({ name: 'Out', categoryId: category.id });
    const expenseRow = await BankTransaction.create({
      userId,
      accountId: checking.id,
      cardId: debit.id,
      providerTransactionId: 'exp-upd',
      amountCents: '-1250',
      currency: 'USD',
      description: 'Coffee Shop',
      normalizedDescription: 'coffee shop',
      postedOn: '2026-12-10',
      status: 'TO_REVIEW',
    });
    const created = await run<{ createExpense: { id: string } }>(
      `mutation {
        createExpense(input: {
          concept: "Coffee Shop"
          total: 12.5
          payBefore: "2026-12-10"
          periodId: "${period.id}"
          categoryId: "${category.id}"
          subCategoryId: "${subcategory.id}"
          bankTransactionId: "${expenseRow.id}"
        }) { id }
      }`
    );
    expect(created.errors).toBeUndefined();
    await expenseRow.update({
      amountCents: '-1300',
      pending: false,
      confirmedAmountCents: '-1250',
      status: 'IMPORTED',
    });
    const inbox = await run<{ bankInbox: { id: string; badge: string | null }[] }>(
      'query { bankInbox(status: IMPORTED) { id badge } }'
    );
    expect(inbox.errors).toBeUndefined();
    expect(inbox.data?.bankInbox).toEqual([{ id: expenseRow.id, badge: 'UPDATED' }]);
  });

  it('rejects a split expense that carries a bank transaction', async () => {
    const result = await run(
      `mutation {
        createSplitExpense(
          input: {
            concept: "Dinner"
            total: 20
            payBefore: "2026-12-10"
            periodId: "period-1"
            categoryId: "cat-1"
            subCategoryId: "sub-1"
            bankTransactionId: "txn-1"
          }
          reimbursable: { goalId: "goal-1", amount: 5 }
        ) { id }
      }`
    );
    expect(result.errors?.[0]).toMatchObject({
      extensions: { code: 'VALIDATION_ERROR', argumentName: 'bankTransactionId' },
    });
  });
});
