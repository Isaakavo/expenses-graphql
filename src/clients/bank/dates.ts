import { formatInTimeZone, fromZonedTime } from 'date-fns-tz';
import { shiftDays } from '../../utils/business-days.js';
import { CivilDate } from './types.js';

export const BANK_TIME_ZONE = 'America/Los_Angeles';
export const SYNC_OVERLAP_DAYS = 5;

export const bankCivilDate = (unixSeconds: number): CivilDate =>
  formatInTimeZone(new Date(unixSeconds * 1000), BANK_TIME_ZONE, 'yyyy-MM-dd');

export const bankToday = (now: Date = new Date()): CivilDate =>
  formatInTimeZone(now, BANK_TIME_ZONE, 'yyyy-MM-dd');

export const bankTomorrow = (now: Date = new Date()): CivilDate =>
  shiftDays(bankToday(now), 1);

export const bankDayStart = (now: Date = new Date()): Date =>
  new Date(unixAtBankMidnight(bankToday(now)) * 1000);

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
  const overlapped = shiftDays(syncedThrough, -SYNC_OVERLAP_DAYS);
  return overlapped > importStartDate ? overlapped : importStartDate;
};
