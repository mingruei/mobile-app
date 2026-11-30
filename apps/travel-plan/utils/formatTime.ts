export function pad2(value: number): string {
  return value.toString().padStart(2, '0');
}

export function formatHm(date: Date): string {
  return `${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function formatDuration(totalSeconds: number): string {
  const seconds = Math.max(0, Math.round(totalSeconds));
  const hours = Math.floor(seconds / 3600);
  const minutes = Math.floor((seconds % 3600) / 60);
  if (hours <= 0) {
    return `${minutes} 分`;
  }
  if (minutes <= 0) {
    return `${hours} 時`;
  }
  return `${hours} 時 ${minutes} 分`;
}

export function formatDwell(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes));
  const hours = Math.floor(safe / 60);
  const mins = safe % 60;
  if (hours <= 0) {
    return `${mins} 分`;
  }
  if (mins <= 0) {
    return `${hours} 時`;
  }
  return `${hours} 時 ${mins} 分`;
}

export function parseIsoDate(value: string | null | undefined): Date | null {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

/** Combine YYYY-MM-DD with HH:mm into local Date, or null. */
export function combineDateAndTime(date: string, timeHm: string | null): Date | null {
  if (!timeHm || !/^\d{2}:\d{2}$/.test(timeHm)) {
    return null;
  }
  const [hourText, minuteText] = timeHm.split(':');
  const hour = Number(hourText);
  const minute = Number(minuteText);
  if (!Number.isInteger(hour) || !Number.isInteger(minute)) {
    return null;
  }
  const base = new Date(`${date}T00:00:00`);
  if (Number.isNaN(base.getTime())) {
    return null;
  }
  base.setHours(hour, minute, 0, 0);
  return base;
}

export function toDatetimeLocalValue(iso: string | null): string {
  const date = parseIsoDate(iso);
  if (!date) return '';
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}T${pad2(date.getHours())}:${pad2(date.getMinutes())}`;
}

export function fromDatetimeLocalValue(value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const date = new Date(trimmed);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

export function toIsoFromDate(date: Date): string {
  return date.toISOString();
}

export function toDateOnlyString(date: Date): string {
  return `${date.getFullYear()}-${pad2(date.getMonth() + 1)}-${pad2(date.getDate())}`;
}

export function parseDateOnlyString(value: string | null | undefined): Date | null {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return null;
  }
  const date = new Date(`${value}T00:00:00`);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function parseTimeHm(value: string | null | undefined): Date | null {
  if (!value || !/^\d{2}:\d{2}$/.test(value)) {
    return null;
  }
  const [hourText, minuteText] = value.split(':');
  const date = new Date();
  date.setHours(Number(hourText), Number(minuteText), 0, 0);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDisplayDateTime(iso: string | null | undefined): string {
  const date = parseIsoDate(iso);
  if (!date) return '點選設定日期時間';
  return date.toLocaleString('zh-TW', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
}

/**
 * GMT offset label for an IANA zone at a given instant, e.g. `GMT+8` / `GMT+9`.
 * Avoids Hermes/Intl quirks where `timeZoneName: 'shortOffset'` sometimes returns bare `UTC`.
 */
export function formatUtcOffsetLabel(date: Date, timeZone: string): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
  }).formatToParts(date);

  const read = (type: Intl.DateTimeFormatPartTypes): number => {
    const value = parts.find((part) => part.type === type)?.value;
    return Number(value);
  };

  let hour = read('hour');
  // Some engines emit "24" for midnight.
  if (hour === 24) hour = 0;

  const asUtcMs = Date.UTC(
    read('year'),
    read('month') - 1,
    read('day'),
    hour,
    read('minute'),
    read('second'),
  );
  const offsetMinutes = Math.round((asUtcMs - date.getTime()) / 60_000);
  const sign = offsetMinutes >= 0 ? '+' : '-';
  const absolute = Math.abs(offsetMinutes);
  const hours = Math.floor(absolute / 60);
  const minutes = absolute % 60;
  if (minutes === 0) {
    return `GMT${sign}${hours}`;
  }
  return `GMT${sign}${hours}:${pad2(minutes)}`;
}

/**
 * Format an absolute instant in a specific IANA time zone, with a short zone marker.
 * Example: `2026/11/21 20:30（GMT+9）`
 */
export function formatDisplayDateTimeInZone(
  iso: string | null | undefined,
  timeZone: string | null | undefined,
  zoneLabel?: string | null,
): string {
  const date = parseIsoDate(iso);
  if (!date) return '點選設定日期時間';
  const zone = timeZone?.trim();
  if (!zone) {
    return formatDisplayDateTime(iso);
  }

  try {
    const formatted = new Intl.DateTimeFormat('zh-TW', {
      timeZone: zone,
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    }).format(date);

    const offset = formatUtcOffsetLabel(date, zone);
    const label = (zoneLabel || '').trim();
    if (label) {
      return `${formatted}（${label}・${offset}）`;
    }
    return `${formatted}（${offset}）`;
  } catch {
    return formatDisplayDateTime(iso);
  }
}

const WEEKDAY_EN_SHORT = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;

/** YYYY/MM/DD (Sun) — English weekday abbreviation for day itinerary labels. */
export function formatDisplayDate(dateOnly: string | null | undefined): string {
  const date = parseDateOnlyString(dateOnly);
  if (!date) return '點選設定日期';
  const datePart = date.toLocaleDateString('zh-TW', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  });
  return `${datePart} (${WEEKDAY_EN_SHORT[date.getDay()]})`;
}

export function formatDisplayTime(timeHm: string | null | undefined): string {
  if (!timeHm || !/^\d{2}:\d{2}$/.test(timeHm)) {
    return '點選設定時間';
  }
  return timeHm;
}
