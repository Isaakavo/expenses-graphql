import { addDays, differenceInCalendarDays, format, parseISO } from 'date-fns';
import { BankDateWindow, CivilDate } from '../bank/types.js';

export const SYNC_CHUNK_DAYS = 85;

export type UnixWindow = {
  startDate: number;
  endDate: number;
};

export const accountWindows = (startUnix: number, endUnix: number): UnixWindow[] => {
  if (endUnix <= startUnix) {
    return [];
  }
  const chunkSeconds = SYNC_CHUNK_DAYS * 24 * 60 * 60;
  const span = endUnix - startUnix;
  const count = Math.ceil(span / chunkSeconds);
  return [...Array(count).keys()].map((index) => {
    const startDate = startUnix + index * chunkSeconds;
    const endDate = Math.min(startDate + chunkSeconds, endUnix);
    return { startDate, endDate };
  });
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
    const windowStart = addDays(parseISO(startOn), index * SYNC_CHUNK_DAYS);
    const windowEnd = addDays(windowStart, SYNC_CHUNK_DAYS);
    const rangeEnd = parseISO(endOnExclusive);
    const end = windowEnd < rangeEnd ? windowEnd : rangeEnd;
    return {
      startOn: format(windowStart, 'yyyy-MM-dd'),
      endOnExclusive: format(end, 'yyyy-MM-dd'),
    };
  });
};
