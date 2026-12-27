import {
  adaptInvestment,
  adaptInvestmentDTO,
  adaptInvestmentFeeDTO,
} from '../../../src/adapters/investment-adapter.js';
import { InvestmentFeeRecord } from '../../../src/models/investment-fee-record.js';
import { InvestmentRecord } from '../../../src/models/investment-record.js';

const purchasedOn = new Date('2026-10-05T00:00:00.000Z');

describe('adaptInvestment', () => {
  it('formats money as currency and the purchase date in UTC', () => {
    expect(
      adaptInvestment({
        id: 'inv-1',
        userId: 'user-1',
        amount: 5000,
        udiAmount: 590.3,
        udiValue: 8.47,
        monthlyBonus: 2.5,
        udiCommission: 1.2,
        conversion: 21.18,
        feeConversion: 10.16,
        purchasedOn,
      })
    ).toEqual({
      id: 'inv-1',
      userId: 'user-1',
      amount: '$5,000.00',
      udiAmount: 590.3,
      udiValue: '$8.47',
      monthlyPremium: 2.5,
      fee: 1.2,
      conversion: '$21.18',
      feeConversion: '$10.16',
      purchasedOn: '05 Oct 2026',
    });
  });
});

describe('adaptInvestmentDTO', () => {
  it('keeps the purchase fields of the record', () => {
    const record = {
      id: 'inv-1',
      userId: 'user-1',
      amount: 5000,
      udiAmount: 590.3,
      udiValue: 8.47,
      purchasedOn,
      createdAt: purchasedOn,
    } as unknown as InvestmentRecord;

    expect(adaptInvestmentDTO(record)).toEqual({
      id: 'inv-1',
      userId: 'user-1',
      amount: 5000,
      udiAmount: 590.3,
      udiValue: 8.47,
      purchasedOn,
    });
  });
});

describe('adaptInvestmentFeeDTO', () => {
  it('keeps the fee fields of the record', () => {
    const fee = {
      id: 'fee-1',
      userId: 'user-1',
      monthlyBonus: 2.5,
      udiCommission: 1.2,
      yearlyBonus: 30,
      monthlyTotalBonus: 3.7,
      dateAdded: purchasedOn,
      updatedAt: purchasedOn,
    } as unknown as InvestmentFeeRecord;

    expect(adaptInvestmentFeeDTO(fee)).toEqual({
      id: 'fee-1',
      userId: 'user-1',
      monthlyBonus: 2.5,
      udiCommission: 1.2,
      yearlyBonus: 30,
      monthlyTotalBonus: 3.7,
      dateAdded: purchasedOn,
    });
  });
});
