import { addDays, format, getDay, parseISO } from 'date-fns';

const isoDate = (date: Date) => format(date, 'yyyy-MM-dd');

export const shiftDays = (date: string, days: number) => isoDate(addDays(parseISO(date), days));

const isBusinessDay = (date: string) => ![0, 6].includes(getDay(parseISO(date)));

export const lastBusinessDayOnOrBefore = (date: string): string =>
  isBusinessDay(date) ? date : lastBusinessDayOnOrBefore(shiftDays(date, -1));
