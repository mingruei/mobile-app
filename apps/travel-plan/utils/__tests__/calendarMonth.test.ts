import {
  buildMonthCells,
  formatMonthTitle,
  isDateInRange,
  shiftMonth,
} from '../calendarMonth';

describe('calendarMonth', () => {
  it('builds a 6x7 grid anchored on the month', () => {
    const cells = buildMonthCells('2026-11-15');
    expect(cells).toHaveLength(42);
    expect(cells.filter((cell) => cell.inMonth).length).toBe(30);
    expect(cells.some((cell) => cell.date === '2026-11-01')).toBe(true);
    expect(cells.some((cell) => cell.date === '2026-11-30')).toBe(true);
  });

  it('shifts months and formats titles', () => {
    expect(shiftMonth('2026-11-15', 1).startsWith('2026-12')).toBe(true);
    expect(shiftMonth('2026-01-10', -1).startsWith('2025-12')).toBe(true);
    expect(formatMonthTitle('2026-11-01')).toBe('2026年11月');
  });

  it('detects inclusive ranges even when inverted', () => {
    expect(isDateInRange('2026-11-21', '2026-11-20', '2026-11-22')).toBe(true);
    expect(isDateInRange('2026-11-21', '2026-11-22', '2026-11-20')).toBe(true);
    expect(isDateInRange('2026-11-19', '2026-11-20', '2026-11-22')).toBe(false);
  });
});
