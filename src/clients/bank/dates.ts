import { addDays, format, parseISO } from 'date-fns';
import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';
import { CivilDate } from './types.js';

export const BANK_TIME_ZONE = 'America/Los_Angeles';
export const SYNC_OVERLAP_DAYS = 5;

export const bankCivilDate = (unixSeconds: number): CivilDate =>
  formatInTimeZone(new Date(unixSeconds * 1000), BANK_TIME_ZONE, 'yyyy-MM-dd');

export const unixAtBankMidnight = (isoDate: CivilDate): number =>
  Math.floor(fromZonedTime(`${isoDate}T00:00:00`, BANK_TIME_ZONE).getTime() / 1000);

export const transactionCivilDate = (transaction: {
  posted: number;
  transactedAt?: number;
}): CivilDate | null => {
  if (transaction.transactedAt != null && transaction.transactedAt > 0) {
    return bankCivilDate(transaction.transactedAt);
  }
  if (transaction.posted > 0) {
    return bankCivilDate(transaction.posted);
  }
  return null;
};

export const syncRangeStart = (
  importStartDate: CivilDate,
  syncedThrough: CivilDate | null
): CivilDate => {
  if (syncedThrough == null) {
    return importStartDate;
  }
  const overlapped = format(
    addDays(parseISO(syncedThrough), -SYNC_OVERLAP_DAYS),
    'yyyy-MM-dd'
  );
  return overlapped > importStartDate ? overlapped : importStartDate;
};
