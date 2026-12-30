import { differenceInCalendarDays, parseISO } from 'date-fns';
import { shiftDays } from '../../utils/business-days.js';
import { BankDateWindow, CivilDate } from '../bank/types.js';

export const SYNC_CHUNK_DAYS = 85;

export type UnixWindow = {
  startDate: number;
  endDate: number;
};

export const civilWindows = (
  startOn: CivilDate,
  endOnExclusive: CivilDate
): BankDateWindow[] => {
  if (endOnExclusive <= startOn) {
    return [];
  }
  const spanDays = differenceInCalendarDays(parseISO(endOnExclusive), parseISO(startOn));
  const count = Math.ceil(spanDays / SYNC_CHUNK_DAYS);
  return [...Array(count).keys()].map((index) => {
    const windowStart = shiftDays(startOn, index * SYNC_CHUNK_DAYS);
    const windowEnd = shiftDays(windowStart, SYNC_CHUNK_DAYS);
    return {
      startOn: windowStart,
      endOnExclusive: windowEnd < endOnExclusive ? windowEnd : endOnExclusive,
    };
  });
};
