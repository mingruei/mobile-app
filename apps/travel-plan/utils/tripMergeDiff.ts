import type { PlaceRef } from '../types/place';
import type {
  CarRental,
  DayStop,
  FlightInfo,
  PendingPlaceItem,
  ShoppingListItem,
  TransferToAirport,
  Trip,
  TripDay,
} from '../types/trip';
import { canonicalizeJson } from './tripShareChecksum';
import { formatDisplayDate } from './formatTime';
import { transferModeLabel } from './transferMode';
import { itineraryTravelModeLabel } from './legTravelMode';
import { syncDaysToDateRange } from './tripDates';

export type TripMergeSide = 'local' | 'remote';

export type TripMergeDiffItem = {
  id: string;
  section: string;
  label: string;
  localSummary: string;
  remoteSummary: string;
};

function stableString(value: unknown): string {
  return JSON.stringify(canonicalizeJson(value));
}

function sameValue(a: unknown, b: unknown): boolean {
  return stableString(a) === stableString(b);
}

function placeLabel(place: PlaceRef | null | undefined): string {
  return place?.label?.trim() || '（無）';
}

function summarizeTransfer(value: TransferToAirport): string {
  const parts = [
    transferModeLabel(value.mode),
    value.pickup?.label,
    value.dropoff?.label,
    value.notes?.trim(),
  ].filter(Boolean);
  return parts.join(' · ') || '（空白）';
}

function summarizeFlight(value: FlightInfo): string {
  const parts = [
    value.flightNumber.trim() || null,
    value.departureAirportCode && value.arrivalAirportCode
      ? `${value.departureAirportCode}→${value.arrivalAirportCode}`
      : null,
    value.departureAt ? value.departureAt.slice(0, 16).replace('T', ' ') : null,
  ].filter(Boolean);
  return parts.join(' · ') || '（空白）';
}

function summarizeRental(value: CarRental): string {
  const parts = [
    itineraryTravelModeLabel(value.itineraryTravelMode),
    value.company.trim() || null,
    value.branch.trim() || null,
    value.pickupPlace?.label,
  ].filter(Boolean);
  return parts.join(' · ') || '（空白）';
}

function stopIdentityLabel(stop: DayStop): string {
  if (stop.kind === 'time_block') {
    const title = stop.title.trim() || '時段';
    const area = stop.areaLabel.trim();
    return area ? `${title}（${area}）` : title;
  }
  return stop.place?.label?.trim() || stop.title.trim() || '景點';
}

/** Fields compared for day stops (must stay aligned with pushDiff payload). */
function stopComparePayload(stop: DayStop) {
  return {
    kind: stop.kind,
    place: stop.place,
    title: stop.title,
    areaLabel: stop.areaLabel,
    dwellMinutes: stop.dwellMinutes,
    notes: stop.notes,
    arrivalOverride: stop.arrivalOverride,
    departureOverride: stop.departureOverride,
  };
}

function formatStopDetail(stop: DayStop, index: number): string {
  const parts = [`${index + 1}. ${stopIdentityLabel(stop)}`, `${stop.dwellMinutes} 分`];
  if (stop.kind === 'time_block') parts.push('時段');
  if (stop.notes.trim()) {
    const notes = stop.notes.trim();
    parts.push(`備註：${notes.length > 40 ? `${notes.slice(0, 40)}…` : notes}`);
  }
  if (stop.arrivalOverride) parts.push('有抵達時間');
  if (stop.departureOverride) parts.push('有離開時間');
  return parts.join(' · ');
}

function formatStopList(stops: readonly DayStop[]): string {
  if (stops.length === 0) return '無景點';
  return stops.map((stop, index) => formatStopDetail(stop, index)).join('\n');
}

/**
 * Side-by-side stop summaries that stay readable: when only a few positions
 * differ, show those lines; otherwise show the full numbered list.
 */
function summarizeStopsPair(
  localStops: readonly DayStop[],
  remoteStops: readonly DayStop[],
): { localSummary: string; remoteSummary: string } {
  const max = Math.max(localStops.length, remoteStops.length);
  if (max === 0) {
    return { localSummary: '無景點', remoteSummary: '無景點' };
  }

  const differing: number[] = [];
  for (let index = 0; index < max; index += 1) {
    const localStop = localStops[index];
    const remoteStop = remoteStops[index];
    if (!localStop && !remoteStop) continue;
    if (!localStop || !remoteStop) {
      differing.push(index);
      continue;
    }
    if (!sameValue(stopComparePayload(localStop), stopComparePayload(remoteStop))) {
      differing.push(index);
    }
  }

  const showOnlyDiffs =
    differing.length > 0 && differing.length <= 4 && differing.length < max;

  if (showOnlyDiffs) {
    const localLines = differing.map((index) => {
      const stop = localStops[index];
      return stop ? formatStopDetail(stop, index) : `${index + 1}. （無此站）`;
    });
    const remoteLines = differing.map((index) => {
      const stop = remoteStops[index];
      return stop ? formatStopDetail(stop, index) : `${index + 1}. （無此站）`;
    });
    return {
      localSummary: `共 ${localStops.length} 站，不同處：\n${localLines.join('\n')}`,
      remoteSummary: `共 ${remoteStops.length} 站，不同處：\n${remoteLines.join('\n')}`,
    };
  }

  return {
    localSummary: formatStopList(localStops),
    remoteSummary: formatStopList(remoteStops),
  };
}

/** Compact one-line overview (whole-day cards only). */
function summarizeStops(stops: readonly DayStop[]): string {
  if (stops.length === 0) return '無景點';
  return `${stops.length} 站：${stops.map((stop) => stopIdentityLabel(stop)).join('、')}`;
}

function formatPendingDetail(item: PendingPlaceItem, index: number): string {
  const parts = [`${index + 1}. ${item.place.label}`, `${item.dwellMinutes} 分`];
  if (item.notes.trim()) parts.push(`備註：${item.notes.trim()}`);
  return parts.join(' · ');
}

function summarizePendingPair(
  localItems: readonly PendingPlaceItem[],
  remoteItems: readonly PendingPlaceItem[],
): { localSummary: string; remoteSummary: string } {
  if (localItems.length === 0 && remoteItems.length === 0) {
    return { localSummary: '無', remoteSummary: '無' };
  }
  return {
    localSummary:
      localItems.length === 0
        ? '無'
        : localItems.map((item, index) => formatPendingDetail(item, index)).join('\n'),
    remoteSummary:
      remoteItems.length === 0
        ? '無'
        : remoteItems.map((item, index) => formatPendingDetail(item, index)).join('\n'),
  };
}

function formatShoppingDetail(item: ShoppingListItem, index: number): string {
  const parts = [
    `${index + 1}. ${item.name.trim() || '未命名'}`,
    item.done ? '已買' : '未買',
  ];
  if (item.estimatedAmount != null) parts.push(`估 ${item.estimatedAmount}`);
  if (item.actualAmount != null) parts.push(`實 ${item.actualAmount}`);
  if (item.place?.label) parts.push(item.place.label);
  return parts.join(' · ');
}

function summarizeShoppingPair(
  localItems: readonly ShoppingListItem[],
  remoteItems: readonly ShoppingListItem[],
): { localSummary: string; remoteSummary: string } {
  if (localItems.length === 0 && remoteItems.length === 0) {
    return { localSummary: '無', remoteSummary: '無' };
  }
  return {
    localSummary:
      localItems.length === 0
        ? '無'
        : localItems.map((item, index) => formatShoppingDetail(item, index)).join('\n'),
    remoteSummary:
      remoteItems.length === 0
        ? '無'
        : remoteItems.map((item, index) => formatShoppingDetail(item, index)).join('\n'),
  };
}

function summarizeDayMeta(day: TripDay): string {
  return [
    formatDisplayDate(day.date),
    day.startTime ? `出發 ${day.startTime}` : null,
    day.avoidTolls ? '排除收費' : null,
  ]
    .filter(Boolean)
    .join(' · ');
}

/** First day wins when a trip somehow stores the same calendar date twice. */
function daysByDate(days: readonly TripDay[]): Map<string, TripDay> {
  const byDate = new Map<string, TripDay>();
  for (const day of days) {
    if (!byDate.has(day.date)) {
      byDate.set(day.date, day);
    }
  }
  return byDate;
}

function unionSortedDates(
  localDays: readonly TripDay[],
  remoteDays: readonly TripDay[],
): string[] {
  return [...new Set([...localDays.map((day) => day.date), ...remoteDays.map((day) => day.date)])].sort();
}

function dayMergeId(date: string, part: 'whole' | 'meta' | 'lodging' | 'stops'): string {
  return `day:${date}:${part}`;
}

function pushDiff(
  out: TripMergeDiffItem[],
  item: TripMergeDiffItem,
  localValue: unknown,
  remoteValue: unknown,
) {
  if (sameValue(localValue, remoteValue)) return;
  // Guard: never present identical blurbs for a real content diff.
  if (item.localSummary === item.remoteSummary) {
    out.push({
      ...item,
      localSummary: `${item.localSummary}\n（細節與雲端不同）`,
      remoteSummary: `${item.remoteSummary}\n（細節與本機不同）`,
    });
    return;
  }
  out.push(item);
}

/**
 * Build ordered human-readable diffs between local and remote share payloads.
 * Skips checklist / journeyActive / syncMeta (device-local).
 */
export function buildTripMergeDiffs(local: Trip, remote: Trip): TripMergeDiffItem[] {
  const diffs: TripMergeDiffItem[] = [];

  pushDiff(
    diffs,
    {
      id: 'title',
      section: '基本',
      label: '行程名稱',
      localSummary: local.title.trim() || '（未命名）',
      remoteSummary: remote.title.trim() || '（未命名）',
    },
    local.title,
    remote.title,
  );

  pushDiff(
    diffs,
    {
      id: 'dates',
      section: '基本',
      label: '旅程日期',
      localSummary: `${local.startDate || '？'} ～ ${local.endDate || '？'}`,
      remoteSummary: `${remote.startDate || '？'} ～ ${remote.endDate || '？'}`,
    },
    { startDate: local.startDate, endDate: local.endDate },
    { startDate: remote.startDate, endDate: remote.endDate },
  );

  pushDiff(
    diffs,
    {
      id: 'transferToAirport',
      section: '機場交通',
      label: '前往機場',
      localSummary: summarizeTransfer(local.transferToAirport),
      remoteSummary: summarizeTransfer(remote.transferToAirport),
    },
    local.transferToAirport,
    remote.transferToAirport,
  );

  pushDiff(
    diffs,
    {
      id: 'flight',
      section: '航班',
      label: '去程航班',
      localSummary: summarizeFlight(local.flight),
      remoteSummary: summarizeFlight(remote.flight),
    },
    local.flight,
    remote.flight,
  );

  pushDiff(
    diffs,
    {
      id: 'carRental',
      section: '當地交通',
      label: '租車／大眾交通',
      localSummary: summarizeRental(local.carRental),
      remoteSummary: summarizeRental(remote.carRental),
    },
    local.carRental,
    remote.carRental,
  );

  pushDiff(
    diffs,
    {
      id: 'returnFlight',
      section: '航班',
      label: '回程航班',
      localSummary: summarizeFlight(local.returnFlight),
      remoteSummary: summarizeFlight(remote.returnFlight),
    },
    local.returnFlight,
    remote.returnFlight,
  );

  pushDiff(
    diffs,
    {
      id: 'transferFromAirport',
      section: '機場交通',
      label: '離開機場',
      localSummary: summarizeTransfer(local.transferFromAirport),
      remoteSummary: summarizeTransfer(remote.transferFromAirport),
    },
    local.transferFromAirport,
    remote.transferFromAirport,
  );

  {
    const pending = summarizePendingPair(
      local.pendingPlaces ?? [],
      remote.pendingPlaces ?? [],
    );
    pushDiff(
      diffs,
      {
        id: 'pendingPlaces',
        section: '每日行程',
        label: '備用地點',
        localSummary: pending.localSummary,
        remoteSummary: pending.remoteSummary,
      },
      local.pendingPlaces ?? [],
      remote.pendingPlaces ?? [],
    );
  }

  {
    const shopping = summarizeShoppingPair(
      local.shoppingList ?? [],
      remote.shoppingList ?? [],
    );
    pushDiff(
      diffs,
      {
        id: 'shoppingList',
        section: '購物清單',
        label: '購物清單',
        localSummary: shopping.localSummary,
        remoteSummary: shopping.remoteSummary,
      },
      local.shoppingList ?? [],
      remote.shoppingList ?? [],
    );
  }

  const localDays = local.days ?? [];
  const remoteDays = remote.days ?? [];
  const localByDate = daysByDate(localDays);
  const remoteByDate = daysByDate(remoteDays);

  for (const date of unionSortedDates(localDays, remoteDays)) {
    const localDay = localByDate.get(date);
    const remoteDay = remoteByDate.get(date);
    const dayLabel = formatDisplayDate(date);
    const section = '每日行程';

    if (!localDay && remoteDay) {
      diffs.push({
        id: dayMergeId(date, 'whole'),
        section,
        label: `${dayLabel}（僅雲端有）`,
        localSummary: '（無此日）',
        remoteSummary: [
          summarizeDayMeta(remoteDay),
          placeLabel(remoteDay.lodgingPlace),
          summarizeStops(remoteDay.stops),
        ].join(' · '),
      });
      continue;
    }
    if (localDay && !remoteDay) {
      diffs.push({
        id: dayMergeId(date, 'whole'),
        section,
        label: `${dayLabel}（僅本機有）`,
        localSummary: [
          summarizeDayMeta(localDay),
          placeLabel(localDay.lodgingPlace),
          summarizeStops(localDay.stops),
        ].join(' · '),
        remoteSummary: '（無此日）',
      });
      continue;
    }
    if (!localDay || !remoteDay) continue;

    pushDiff(
      diffs,
      {
        id: dayMergeId(date, 'meta'),
        section,
        label: `${dayLabel} 日期／出發`,
        localSummary: summarizeDayMeta(localDay),
        remoteSummary: summarizeDayMeta(remoteDay),
      },
      {
        date: localDay.date,
        startTime: localDay.startTime,
        avoidTolls: localDay.avoidTolls,
      },
      {
        date: remoteDay.date,
        startTime: remoteDay.startTime,
        avoidTolls: remoteDay.avoidTolls,
      },
    );

    pushDiff(
      diffs,
      {
        id: dayMergeId(date, 'lodging'),
        section,
        label: `${dayLabel} 住宿`,
        localSummary: placeLabel(localDay.lodgingPlace),
        remoteSummary: placeLabel(remoteDay.lodgingPlace),
      },
      localDay.lodgingPlace,
      remoteDay.lodgingPlace,
    );

    {
      const stops = summarizeStopsPair(localDay.stops, remoteDay.stops);
      pushDiff(
        diffs,
        {
          id: dayMergeId(date, 'stops'),
          section,
          label: `${dayLabel} 景點`,
          localSummary: stops.localSummary,
          remoteSummary: stops.remoteSummary,
        },
        localDay.stops.map((stop) => stopComparePayload(stop)),
        remoteDay.stops.map((stop) => stopComparePayload(stop)),
      );
    }
  }

  return diffs;
}

function pickDaySlice(
  localDay: TripDay | undefined,
  remoteDay: TripDay | undefined,
  side: TripMergeSide,
): TripDay | undefined {
  return side === 'local' ? localDay : remoteDay;
}

/**
 * Apply per-diff choices. Unspecified ids default to `defaultSide`.
 * Always keeps local checklist, journeyActive; stamps remoteId from local.
 */
export function applyTripMergeChoices(
  local: Trip,
  remote: Trip,
  choices: Readonly<Record<string, TripMergeSide>>,
  defaultSide: TripMergeSide = 'local',
): Trip {
  const pick = (id: string): TripMergeSide => choices[id] ?? defaultSide;

  const title = pick('title') === 'remote' ? remote.title : local.title;
  const startDate =
    pick('dates') === 'remote' ? remote.startDate : local.startDate;
  const endDate = pick('dates') === 'remote' ? remote.endDate : local.endDate;

  const localByDate = daysByDate(local.days);
  const remoteByDate = daysByDate(remote.days);
  const days: TripDay[] = [];
  for (const date of unionSortedDates(local.days, remote.days)) {
    const localDay = localByDate.get(date);
    const remoteDay = remoteByDate.get(date);
    const whole = choices[dayMergeId(date, 'whole')];
    if (whole) {
      const chosen = pickDaySlice(localDay, remoteDay, whole);
      if (chosen) days.push(chosen);
      continue;
    }
    if (!localDay && !remoteDay) continue;
    if (!localDay && remoteDay) {
      if (pick(dayMergeId(date, 'whole')) === 'remote') {
        days.push(remoteDay);
      }
      continue;
    }
    if (localDay && !remoteDay) {
      if (pick(dayMergeId(date, 'whole')) === 'local') {
        days.push(localDay);
      }
      continue;
    }
    if (!localDay || !remoteDay) continue;

    const metaSide = pick(dayMergeId(date, 'meta'));
    const lodgingSide = pick(dayMergeId(date, 'lodging'));
    const stopsSide = pick(dayMergeId(date, 'stops'));
    const metaSrc = metaSide === 'remote' ? remoteDay : localDay;
    const lodgingSrc = lodgingSide === 'remote' ? remoteDay : localDay;
    const stopsSrc = stopsSide === 'remote' ? remoteDay : localDay;

    days.push({
      ...localDay,
      id: localDay.id || remoteDay.id,
      date,
      startTime: metaSrc.startTime,
      avoidTolls: metaSrc.avoidTolls,
      lodgingPlace: lodgingSrc.lodgingPlace,
      stops: stopsSrc.stops,
      legs: stopsSrc.legs,
      legTravelModes: stopsSrc.legTravelModes,
    });
  }

  const retainedDates = days.map((day) => day.date).sort();
  const rangeStart =
    retainedDates.length > 0 && retainedDates[0]! < startDate
      ? retainedDates[0]!
      : startDate;
  const rangeEnd =
    retainedDates.length > 0 && retainedDates[retainedDates.length - 1]! > endDate
      ? retainedDates[retainedDates.length - 1]!
      : endDate;
  const syncedDays = syncDaysToDateRange(days, rangeStart, rangeEnd);

  const checksum = local.syncMeta?.remoteId || remote.syncMeta?.remoteId;

  return {
    ...local,
    title,
    startDate: rangeStart,
    endDate: rangeEnd,
    transferToAirport:
      pick('transferToAirport') === 'remote'
        ? remote.transferToAirport
        : local.transferToAirport,
    flight: pick('flight') === 'remote' ? remote.flight : local.flight,
    carRental:
      pick('carRental') === 'remote' ? remote.carRental : local.carRental,
    returnFlight:
      pick('returnFlight') === 'remote' ? remote.returnFlight : local.returnFlight,
    transferFromAirport:
      pick('transferFromAirport') === 'remote'
        ? remote.transferFromAirport
        : local.transferFromAirport,
    pendingPlaces:
      pick('pendingPlaces') === 'remote'
        ? remote.pendingPlaces ?? []
        : local.pendingPlaces ?? [],
    shoppingList:
      pick('shoppingList') === 'remote'
        ? remote.shoppingList ?? []
        : local.shoppingList ?? [],
    days: syncedDays,
    // Keep device-local fields from local.
    preTripChecklist: local.preTripChecklist,
    journeyActive: local.journeyActive,
    syncMeta: {
      updatedAt: new Date().toISOString(),
      remoteId: checksum ?? local.syncMeta.remoteId,
    },
    updatedAt: new Date().toISOString(),
  };
}

export function defaultMergeChoices(
  diffs: readonly TripMergeDiffItem[],
  preferred: TripMergeSide,
): Record<string, TripMergeSide> {
  const choices: Record<string, TripMergeSide> = {};
  for (const diff of diffs) {
    choices[diff.id] = preferred;
  }
  return choices;
}
