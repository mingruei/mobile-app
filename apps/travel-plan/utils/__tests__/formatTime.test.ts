import {
  combineDateAndTime,
  formatDisplayDate,
  formatDisplayTime,
  formatDuration,
  formatDwell,
  fromDatetimeLocalValue,
  parseDateOnlyString,
  toDateOnlyString,
  toDatetimeLocalValue,
} from '../formatTime';

describe('formatTime', () => {
  it('formats durations', () => {
    expect(formatDuration(90)).toBe('1 分');
    expect(formatDuration(3600)).toBe('1 時');
    expect(formatDuration(3660)).toBe('1 時 1 分');
    expect(formatDwell(90)).toBe('1 時 30 分');
  });

  it('combines date and time', () => {
    const date = combineDateAndTime('2026-11-20', '09:30');
    expect(date).not.toBeNull();
    expect(date?.getHours()).toBe(9);
    expect(date?.getMinutes()).toBe(30);
    expect(combineDateAndTime('2026-11-20', 'bad')).toBeNull();
  });

  it('converts datetime-local values', () => {
    const iso = fromDatetimeLocalValue('2026-11-20T06:30');
    expect(iso).not.toBeNull();
    expect(toDatetimeLocalValue(iso)).toContain('2026-11-20T');
    expect(fromDatetimeLocalValue('')).toBeNull();
  });

  it('formats calendar display helpers', () => {
    const date = parseDateOnlyString('2026-11-20');
    expect(date).not.toBeNull();
    expect(toDateOnlyString(date!)).toBe('2026-11-20');
    expect(formatDisplayDate('2026-11-20')).toContain('2026');
    expect(formatDisplayDate('2026-11-20')).toContain('(Fri)');
    expect(formatDisplayDate('2026-11-22')).toContain('(Sun)');
    expect(formatDisplayTime('06:30')).toBe('06:30');
    expect(formatDisplayTime(null)).toContain('點選');
  });
});
