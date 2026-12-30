import { addDays, format, parseISO } from 'date-fns';
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';

export const BANK_TIME_ZONE = 'America/Los_Angeles';
export const SYNC_CHUNK_DAYS = 85;
export const SYNC_OVERLAP_DAYS = 5;

export type UnixWindow = {
  startDate: number;
  endDate: number;
};

export const bankCivilDate = (unixSeconds: number): string =>
  formatInTimeZone(new Date(unixSeconds * 1000), BANK_TIME_ZONE, 'yyyy-MM-dd');

export const unixAtBankMidnight = (isoDate: string): number =>
  Math.floor(fromZonedTime(`${isoDate}T00:00:00`, BANK_TIME_ZONE).getTime() / 1000);

export const transactionCivilDate = (transaction: {
  posted: number;
  transactedAt?: number;
}): string | null => {
  if (transaction.transactedAt != null && transaction.transactedAt > 0) {
    return bankCivilDate(transaction.transactedAt);
  }
  if (transaction.posted > 0) {
    return bankCivilDate(transaction.posted);
  }
  return null;
};

export const syncRangeStart = (
  importStartDate: string,
  syncedThrough: string | null
): string => {
  if (syncedThrough == null) {
    return importStartDate;
  }
  const overlapped = format(
    addDays(parseISO(syncedThrough), -SYNC_OVERLAP_DAYS),
    'yyyy-MM-dd'
  );
  return overlapped > importStartDate ? overlapped : importStartDate;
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
