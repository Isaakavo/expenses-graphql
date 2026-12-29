import { adaptExchangeRate } from '../../../adapters/exchange-rate-adapter.js';
import { QueryResolvers } from '../../../generated/graphql.js';
import { exchangeRateService } from '../../../service/exchange-rate-service.js';
import { isoDay } from '../../../utils/iso-date.js';

export const exchangeRates: QueryResolvers['exchangeRates'] = async (
  _,
  { base, quote, startDate, endDate }
) =>
  (
    await exchangeRateService.getRates(base, quote, isoDay(startDate), isoDay(endDate))
  ).map(adaptExchangeRate);
