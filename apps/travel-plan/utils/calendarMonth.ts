import { parseDateOnlyString, toDateOnlyString } from './formatTime';

export type CalendarCell = {
  date: string;
  day: number;
  inMonth: boolean;
};

/** Build a Sun–Sat week grid for the month containing `anchorDate` (YYYY-MM-DD). */
export function buildMonthCells(anchorDate: string): CalendarCell[] {
  const anchor = parseDateOnlyString(anchorDate) ?? new Date();
  const year = anchor.getFullYear();
  const month = anchor.getMonth();
  const first = new Date(year, month, 1);
  const start = new Date(first);
  start.setDate(first.getDate() - first.getDay()); // back to Sunday

  const cells: CalendarCell[] = [];
  const cursor = new Date(start);
  for (let index = 0; index < 42; index += 1) {
    const date = toDateOnlyString(cursor);
    cells.push({
      date,
      day: cursor.getDate(),
      inMonth: cursor.getMonth() === month,
    });
    cursor.setDate(cursor.getDate() + 1);
  }
  return cells;
}

export function shiftMonth(anchorDate: string, deltaMonths: number): string {
  const anchor = parseDateOnlyString(anchorDate) ?? new Date();
  const next = new Date(anchor.getFullYear(), anchor.getMonth() + deltaMonths, 1);
  return toDateOnlyString(next);
}

export function formatMonthTitle(anchorDate: string): string {
  const anchor = parseDateOnlyString(anchorDate) ?? new Date();
  return `${anchor.getFullYear()}年${anchor.getMonth() + 1}月`;
}

export function isDateInRange(date: string, start: string | null, end: string | null): boolean {
  if (!start || !end) return false;
  const from = start <= end ? start : end;
  const to = start <= end ? end : start;
  return date >= from && date <= to;
}
