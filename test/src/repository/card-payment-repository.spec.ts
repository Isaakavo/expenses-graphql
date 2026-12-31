import { Card } from '../../../src/models/card.js';
import { CardPayment } from '../../../src/models/card-payment.js';
import { CardPaymentRepository } from '../../../src/repository/card-payment-repository.js';
import { useSqliteModels } from './sqlite-test-db.js';

const owner = new CardPaymentRepository('user-a');
const stranger = new CardPaymentRepository('user-b');

describe('CardPaymentRepository', () => {
  useSqliteModels();

  it('finds and lists payments only for the owner', async () => {
    const card = await Card.create({ userId: 'user-a', bank: 'Chase', isDebit: false });
    const payment = await CardPayment.create({
      userId: 'user-a',
      cardId: card.id,
      amount: '25.00',
      paidOn: '2026-12-10',
    });

    await expect(owner.find(payment.id)).resolves.toMatchObject({ id: payment.id });
    await expect(stranger.find(payment.id)).resolves.toBeNull();
    await expect(owner.list()).resolves.toEqual([expect.objectContaining({ id: payment.id })]);
    await expect(stranger.list()).resolves.toEqual([]);
  });
});
