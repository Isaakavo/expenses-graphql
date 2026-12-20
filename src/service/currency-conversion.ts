import { CurrencyCode } from '../generated/graphql.js';
import { logger } from '../logger.js';
import {
  AMOUNT_SCALE,
  convertAmount,
  parseDecimal,
  RATE_SCALE,
} from '../utils/decimal.js';
import { ExchangeRateService } from './exchange-rate-service.js';

export type ConvertibleAmount = {
  key: string;
  amount: string;
  currency: CurrencyCode;
  originalAmount: string | null;
  originalCurrency: CurrencyCode | null;
  date: string;
  target: CurrencyCode;
};

const needsRate = (item: ConvertibleAmount) =>
  item.currency !== item.target && item.originalCurrency !== item.target;

const rateKey = (item: ConvertibleAmount) =>
  `${item.currency}:${item.target}:${item.date}`;

export const convertAmounts = async (
  exchangeRates: ExchangeRateService,
  items: ConvertibleAmount[]
): Promise<Map<string, bigint | null>> => {
  const distinct = new Map(
    items.filter(needsRate).map((item) => [rateKey(item), item])
  );
  const rates = new Map(
    await Promise.all(
      [...distinct].map(async ([key, item]) => {
        try {
          const { rate } = await exchangeRates.getConversionRate(
            item.currency,
            item.target,
            item.date
          );
          return [key, parseDecimal(rate, RATE_SCALE)] as const;
        } catch (error) {
          logger.warn(`Conversion rate unavailable for ${key}: ${error.message}`);
          return [key, null] as const;
        }
      })
    )
  );

  const amountOf = (item: ConvertibleAmount): bigint | null => {
    if (item.currency === item.target) {
      return parseDecimal(item.amount, AMOUNT_SCALE);
    }
    if (item.originalCurrency === item.target) {
      return parseDecimal(item.originalAmount, AMOUNT_SCALE);
    }
    const rate = rates.get(rateKey(item));
    return rate == null
      ? null
      : convertAmount(parseDecimal(item.amount, AMOUNT_SCALE), rate);
  };

  return new Map(items.map((item) => [item.key, amountOf(item)]));
};
