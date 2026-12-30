import { addDays, format, parseISO } from 'date-fns';

export type PeriodDays = { id: string; from: string; to: string };

export const PERIOD_DAYS = 14;

// Both ends of a period count, so it ends one day short of its length
export const FORTNIGHTLY_NUMBER_OF_DAYS = PERIOD_DAYS - 1;

export const periodEnd = (start: Date) => addDays(start, FORTNIGHTLY_NUMBER_OF_DAYS);

export const lastPayDayOf = ({ to }: PeriodDays) => format(addDays(parseISO(to), PERIOD_DAYS), 'yyyy-MM-dd');
