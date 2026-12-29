import { useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';

import type { PlaceRef } from '../types/place';
import type { Trip } from '../types/trip';
import { colors, fonts } from '../theme';
import { applyKmlPlaceAssignments } from '../utils/applyKmlItineraryPlan';
import { autoPlanItinerary } from '../utils/autoPlanItinerary';
import { heuristicDwellMinutes } from '../utils/dwellEstimate';
import { formatDisplayDate } from '../utils/formatTime';
import { planningDayAnchors } from '../utils/itineraryGeoAssign';
import {
  isAssignedDayIndex,
  type PlaceDayAssignment,
} from '../utils/kmlItineraryPlan';
import { KML_IMPORT_MAX_PLACES, sortPlaceRefsForTrip } from '../utils/kmlPlaces';
import { formatMinutesHm } from '../utils/planningDayWindows';
import {
  applySuggestedStayAreasToTrip,
  formatStayDayRange,
  suggestedStayForDay,
  type SuggestLodgingAreasResult,
} from '../utils/suggestLodgingAreas';
import {
  defaultAssignmentFromExistingSchedule,
  findKmlPlaceExistingSchedule,
  formatExistingScheduleHint,
} from '../utils/kmlScheduledMatch';
import { useAdaptiveLayout } from '../hooks/useAdaptiveLayout';
import {
  colorForDayAssignment,
  MAP_PENDING_COLOR,
} from '../utils/mapDayColors';
import { anchorsFromPlaces, OsmPlacesMap } from './OsmPlacesMap';
import { Text } from './typography';
import {
  Card,
  Hint,
  PrimaryButton,
  Screen,
  SecondaryButton,
} from './ui';

export type ImportPlacesScreenProps = {
  trip: Trip;
  places: readonly PlaceRef[];
  listName?: string | null;
  onBack: () => void;
  onApplyTrip: (nextTrip: Trip) => Promise<void>;
};

type Phase = 'assign' | 'applying';

/**
 * Assign Google Maps shared-list places onto trip days / 備用地點 / discard.
 * Replaces the old KML file import UI with the same day-assignment workflow.
 */
export function ImportPlacesScreen({
  trip,
  places: incomingPlaces,
  listName,
  onBack,
  onApplyTrip,
}: ImportPlacesScreenProps) {
  const { dayMapHeight } = useAdaptiveLayout();

  const initial = useMemo(() => {
    const sorted = sortPlaceRefsForTrip(incomingPlaces, trip);
    const capped = sorted.slice(0, KML_IMPORT_MAX_PLACES);
    const assignments = capped.map((place) =>
      defaultAssignmentFromExistingSchedule(
        findKmlPlaceExistingSchedule(trip, {
          name: place.label,
          latitude: place.latitude,
          longitude: place.longitude,
          placeId: place.placeId,
        }),
      ),
    );
    return { places: capped, assignments };
  }, [incomingPlaces, trip]);

  const [phase, setPhase] = useState<Phase>('assign');
  const [placeRefs] = useState<PlaceRef[]>(() => [...initial.places]);
  const [assignments, setAssignments] = useState<PlaceDayAssignment[]>(
    () => [...initial.assignments],
  );
  const [mustIndexes, setMustIndexes] = useState<Set<number>>(() => new Set());
  const [selectedPlaceIndex, setSelectedPlaceIndex] = useState<number | null>(
    null,
  );
  const [error, setError] = useState<string | null>(null);
  const [lodgingSuggestion, setLodgingSuggestion] =
    useState<SuggestLodgingAreasResult | null>(null);

  const dayOptions = useMemo(
    () =>
      trip.days.map((day, dayIndex) => ({
        dayIndex,
        label: `Day ${dayIndex + 1}`,
        dateLabel: formatDisplayDate(day.date),
      })),
    [trip.days],
  );

  const existingSchedules = useMemo(
    () =>
      placeRefs.map((place) =>
        findKmlPlaceExistingSchedule(trip, {
          name: place.label,
          latitude: place.latitude,
          longitude: place.longitude,
          placeId: place.placeId,
        }),
      ),
    [placeRefs, trip],
  );

  const mapPlaces = useMemo(
    () =>
      placeRefs.map((place, placeIndex) => {
        const assignment = assignments[placeIndex] ?? null;
        const existing = existingSchedules[placeIndex];
        const dayIndex =
          assignment === 'pending' && existing?.dayIndexes[0] != null
            ? existing.dayIndexes[0]
            : assignment;
        return {
          placeIndex,
          name: place.label,
          latitude: place.latitude,
          longitude: place.longitude,
          dayIndex,
        };
      }),
    [assignments, existingSchedules, placeRefs],
  );

  const mapAnchors = useMemo(() => {
    const anchors = planningDayAnchors(trip);
    const entries: Array<{
      place: PlaceRef | null | undefined;
      label: string;
      kind: 'start' | 'lodging' | 'airport';
    }> = [];
    for (const anchor of anchors) {
      if (anchor.dayIndex === 0 && anchor.start) {
        entries.push({
          place: anchor.start,
          label: `出發 · ${anchor.start.label}`,
          kind: anchor.start.placeId.startsWith('airport:') ? 'airport' : 'start',
        });
      }
      if (anchor.end) {
        entries.push({
          place: anchor.end,
          label: anchor.end.placeId.startsWith('airport:')
            ? `航站 · ${anchor.end.label}`
            : `住宿 · ${anchor.end.label}`,
          kind: anchor.end.placeId.startsWith('airport:') ? 'airport' : 'lodging',
        });
      }
    }
    for (const stay of lodgingSuggestion?.stays ?? []) {
      entries.push({
        place: {
          placeId: `area:${stay.areaLabel}`,
          label: stay.areaLabel,
          latitude: stay.centroid.latitude,
          longitude: stay.centroid.longitude,
        },
        label: `建議住宿 · ${stay.areaLabel}`,
        kind: 'lodging',
      });
    }
    return anchorsFromPlaces(entries);
  }, [lodgingSuggestion, trip]);

  const assignedCount = assignments.filter((value) => isAssignedDayIndex(value)).length;
  const pendingCount = assignments.filter((value) => value === 'pending').length;
  const discardedCount = assignments.filter((value) => value === null).length;
  const keepCount = assignedCount + pendingCount;

  const previewPending = useMemo(
    () =>
      assignments
        .map((assignment, placeIndex) =>
          assignment === 'pending'
            ? {
                placeIndex,
                label: placeRefs[placeIndex]?.label ?? '',
              }
            : null,
        )
        .filter((item): item is { placeIndex: number; label: string } => item != null),
    [assignments, placeRefs],
  );

  const previewByDay = useMemo(() => {
    return dayOptions.map((day) => ({
      ...day,
      places: assignments
        .map((dayIndex, placeIndex) =>
          dayIndex === day.dayIndex
            ? { placeIndex, label: placeRefs[placeIndex]?.label ?? '' }
            : null,
        )
        .filter((item): item is { placeIndex: number; label: string } => item != null),
    }));
  }, [assignments, dayOptions, placeRefs]);

  const setPlaceAssignment = (placeIndex: number, value: PlaceDayAssignment) => {
    setAssignments((current) => {
      const next = [...current];
      next[placeIndex] = value;
      return next;
    });
  };

  const handleDiscardAll = () => {
    setLodgingSuggestion(null);
    setAssignments((current) => current.map(() => null));
  };

  const handlePendingAll = () => {
    setLodgingSuggestion(null);
    setAssignments((current) => current.map(() => 'pending'));
  };

  const handlePlanItinerary = () => {
    if (placeRefs.length === 0) return;
    const patterns = [...mustIndexes]
      .map((i) => placeRefs[i]?.label)
      .filter((label): label is string => Boolean(label));
    const result = autoPlanItinerary(trip, placeRefs, {
      mustPatterns: patterns,
      dayBudgetMinutes: 600,
      driveBufferRatio: 0.1,
      corridorMaxKm: 70,
    });
    setLodgingSuggestion({
      stays: result.stays,
      assignments: result.assignments,
      pendingPlaceIndexes: result.pendingPlaceIndexes,
      dayWindows: result.dayWindows,
    });
    setAssignments(result.assignments);
    setSelectedPlaceIndex(null);
    const staySummary = result.stays
      .map(
        (stay) =>
          `${formatStayDayRange(stay.nightDayIndexes)} 宿 ${stay.areaLabel}`,
      )
      .join('；');
    const firstWindow = result.dayWindows[0];
    const lastWindow = result.dayWindows[result.dayWindows.length - 1];
    const flightHints = [
      firstWindow?.constrainedBy === 'arrival' ||
      firstWindow?.constrainedBy === 'arrival-and-return'
        ? `Day 1 從 ${formatMinutesHm(firstWindow.startMinutes)} 起才排行程`
        : null,
      lastWindow?.constrainedBy === 'return' ||
      lastWindow?.constrainedBy === 'arrival-and-return'
        ? `最後一天須在 ${formatMinutesHm(lastWindow.endMinutes)} 前抵達機場`
        : null,
    ].filter(Boolean);
    Alert.alert(
      '已規劃行程',
      [
        staySummary || '尚未分出住宿區域',
        ...flightHints,
        `各日 ${result.assignments.filter((a) => typeof a === 'number').length} 個景點`,
        `備用地點 ${result.pendingPlaceIndexes.length} 個`,
        '先排每晚住宿一帶，再依住宿點安排當天景點。不會挑選飯店。可再手動調整後套用。',
      ]
        .filter(Boolean)
        .join('\n'),
    );
  };

  const toggleMust = (placeIndex: number) => {
    setMustIndexes((current) => {
      const next = new Set(current);
      if (next.has(placeIndex)) next.delete(placeIndex);
      else next.add(placeIndex);
      return next;
    });
  };

  const handleApply = () => {
    if (phase === 'applying') return;
    if (keepCount === 0) {
      Alert.alert(
        '尚未保留景點',
        '請至少將一個景點指定到某一天或「？備用地點」，或返回取消。',
      );
      return;
    }
    Alert.alert(
      '套用到行程',
      [
        assignedCount > 0 ? `加入各日 ${assignedCount} 個` : null,
        pendingCount > 0 ? `加入備用地點 ${pendingCount} 個` : null,
        discardedCount > 0 ? `捨棄 ${discardedCount} 個` : null,
        lodgingSuggestion && lodgingSuggestion.stays.length > 0
          ? '尚未設定飯店的日子會寫入建議住宿一帶'
          : null,
        '會加在既有景點之後，不會覆蓋已排行程。確定？',
      ]
        .filter(Boolean)
        .join('；'),
      [
        { text: '取消', style: 'cancel' },
        {
          text: '套用',
          onPress: () => {
            setPhase('applying');
            void (async () => {
              try {
                const dwellMinutesByIndex = new Map(
                  placeRefs.map((place, placeIndex) => [
                    placeIndex,
                    heuristicDwellMinutes(place.label),
                  ]),
                );
                const assignedTrip = applyKmlPlaceAssignments(
                  trip,
                  placeRefs,
                  assignments,
                  { dwellMinutesByIndex },
                );
                const nextTrip =
                  lodgingSuggestion && lodgingSuggestion.stays.length > 0
                    ? applySuggestedStayAreasToTrip(
                        assignedTrip,
                        lodgingSuggestion.stays,
                      )
                    : assignedTrip;
                await onApplyTrip(nextTrip);
                Alert.alert(
                  '已套用',
                  pendingCount > 0
                    ? '景點已加入；備用地點可在每日行程的時間軸上方插入當天，路段計算中。'
                    : '景點已加入各日，路段時間計算中。',
                  [{ text: '完成', onPress: onBack }],
                );
              } catch (err) {
                const message = err instanceof Error ? err.message : '無法套用';
                setError(message);
                setPhase('assign');
                Alert.alert('無法套用', message);
              }
            })();
          },
        },
      ],
    );
  };

  const truncated =
    incomingPlaces.length > placeRefs.length
      ? `（清單共 ${incomingPlaces.length} 個，已載入前 ${placeRefs.length} 個）`
      : '';

  return (
    <Screen title="匯入 Maps 清單" onBack={onBack}>
      <Card>
        <Text style={styles.title}>{trip.title || '未命名行程'}</Text>
        {listName ? (
          <Text style={styles.listName}>清單：{listName}</Text>
        ) : null}
        <Hint>
          從 Google Maps 分享的景點清單已載入 {placeRefs.length} 個地點
          {truncated}
          。在地圖上查看位置，再為每個景點指定 Day、「？」備用地點或「捨棄」。若與行程已有景點相近或同名，會標示已排在哪一天。套用會加在既有景點之後，不會覆蓋已排行程。
        </Hint>
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </Card>

      <Card>
        <Text style={styles.sectionTitle}>地圖（OpenStreetMap）</Text>
        <Hint>
          圓點＝清單景點（顏色＝指定日，橙＝備用地點，灰＝捨棄）；菱形＝住宿／機場錨點，建議住宿區域也會以菱形標出。點地圖或清單可互相對應選取。
        </Hint>
        <OsmPlacesMap
          places={mapPlaces}
          anchors={mapAnchors}
          selectedPlaceIndex={selectedPlaceIndex}
          onSelectPlaceIndex={setSelectedPlaceIndex}
          height={dayMapHeight}
          showRoute={false}
        />

        <View style={styles.legendRow}>
          {dayOptions.map((day) => (
            <View key={day.dayIndex} style={styles.legendItem}>
              <View
                style={[
                  styles.legendDot,
                  { backgroundColor: colorForDayAssignment(day.dayIndex) },
                ]}
              />
              <Text style={styles.legendLabel}>{day.label}</Text>
            </View>
          ))}
          <View style={styles.legendItem}>
            <View
              style={[
                styles.legendDot,
                { backgroundColor: colorForDayAssignment('pending') },
              ]}
            />
            <Text style={styles.legendLabel}>？</Text>
          </View>
          <View style={styles.legendItem}>
            <View
              style={[styles.legendDot, { backgroundColor: colorForDayAssignment(null) }]}
            />
            <Text style={styles.legendLabel}>捨棄</Text>
          </View>
        </View>
      </Card>

      <Card>
        <Text style={styles.sectionTitle}>
          指定景點（Day {assignedCount} · ？{pendingCount} · 捨棄 {discardedCount}）
        </Text>
        <View style={styles.bulkRow}>
          <SecondaryButton
            label="行程規劃"
            onPress={handlePlanItinerary}
            disabled={phase === 'applying'}
          />
          <SecondaryButton label="全部備用地點" onPress={handlePendingAll} />
          <SecondaryButton label="全部捨棄" onPress={handleDiscardAll} />
        </View>
        <Hint>
          「行程規劃」會一次完成：先依路線與旅遊天數排出每晚住宿一帶，再以住宿點安排每天景點。不會挑選飯店。已有來回航班時，第一天要等抵達並離開機場後才開始排，最後一天要在回程報到前結束。點景點旁
          ★ 標記必去（已選 {mustIndexes.size}）。塞不下的進備用地點，可再手動改。
        </Hint>
        {lodgingSuggestion && lodgingSuggestion.stays.length > 0 ? (
          <View style={styles.stayBlock}>
            <Text style={styles.stayTitle}>住宿區域建議（尚未選飯店）</Text>
            {lodgingSuggestion.stays.map((stay, index) => {
              const nightRange = formatStayDayRange(stay.nightDayIndexes);
              const visitRange = formatStayDayRange(stay.visitDayIndexes);
              const placeNames = stay.placeIndexes
                .map((placeIndex) => placeRefs[placeIndex]?.label)
                .filter((label): label is string => Boolean(label));
              return (
                <View key={`${stay.areaLabel}-${index}`} style={styles.stayItem}>
                  <Text style={styles.stayArea}>
                    {index + 1}. {nightRange || visitRange} 宿 {stay.areaLabel}
                    {stay.nightDayIndexes.length > 0
                      ? ` · ${stay.nightDayIndexes.length} 晚`
                      : ''}
                  </Text>
                  {visitRange && visitRange !== nightRange ? (
                    <Text style={styles.muted}>遊覽 {visitRange}</Text>
                  ) : null}
                  <Text style={styles.placeLine}>
                    {placeNames.length > 0 ? placeNames.join('、') : '（此段暫無分配景點）'}
                  </Text>
                </View>
              );
            })}
            {lodgingSuggestion.pendingPlaceIndexes.length > 0 ? (
              <Text style={styles.muted}>
                未排入：
                {lodgingSuggestion.pendingPlaceIndexes
                  .map((placeIndex) => placeRefs[placeIndex]?.label)
                  .filter(Boolean)
                  .join('、')}
              </Text>
            ) : null}
          </View>
        ) : null}
        {placeRefs.map((place, placeIndex) => {
          const selected = assignments[placeIndex];
          const focused = selectedPlaceIndex === placeIndex;
          const accent = colorForDayAssignment(selected);
          const existing = existingSchedules[placeIndex]!;
          const existingHint = formatExistingScheduleHint(existing);
          const scheduledColor =
            existing.dayIndexes[0] != null
              ? colorForDayAssignment(existing.dayIndexes[0])
              : existing.inPending
                ? colorForDayAssignment('pending')
                : null;
          const nameColor = scheduledColor ?? accent;
          return (
            <View
              key={`${place.placeId}-${placeIndex}`}
              style={[
                styles.placeCard,
                focused ? styles.placeCardFocused : null,
                focused ? { borderColor: accent } : null,
              ]}
            >
              <View style={styles.placeNameRow}>
                <Pressable
                  style={styles.placeNamePress}
                  onPress={() => setSelectedPlaceIndex(placeIndex)}
                >
                  <Text style={[styles.placeName, { color: nameColor }]}>
                    {placeIndex + 1}. {place.label}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={
                    mustIndexes.has(placeIndex) ? '取消必去' : '標記必去'
                  }
                  accessibilityState={{ selected: mustIndexes.has(placeIndex) }}
                  onPress={() => toggleMust(placeIndex)}
                  style={[
                    styles.mustChip,
                    mustIndexes.has(placeIndex) ? styles.mustChipActive : null,
                  ]}
                >
                  <Text
                    style={[
                      styles.mustChipLabel,
                      mustIndexes.has(placeIndex)
                        ? styles.mustChipLabelActive
                        : null,
                    ]}
                  >
                    ★
                  </Text>
                </Pressable>
              </View>
              {existingHint ? (
                <Text
                  style={[
                    styles.existingHint,
                    scheduledColor ? { color: scheduledColor } : null,
                  ]}
                >
                  {existingHint}
                </Text>
              ) : null}
              <View style={styles.chipRow}>
                {dayOptions.map((day) => {
                  const active = selected === day.dayIndex;
                  const dayColor = colorForDayAssignment(day.dayIndex);
                  return (
                    <Pressable
                      key={day.dayIndex}
                      accessibilityRole="button"
                      accessibilityState={{ selected: active }}
                      onPress={() => {
                        setPlaceAssignment(placeIndex, day.dayIndex);
                        setSelectedPlaceIndex(placeIndex);
                      }}
                      style={[
                        styles.chip,
                        active
                          ? { borderColor: dayColor, backgroundColor: colors.surface }
                          : null,
                      ]}
                    >
                      <Text
                        style={[
                          styles.chipLabel,
                          active ? { color: dayColor } : null,
                        ]}
                      >
                        {day.label}
                      </Text>
                    </Pressable>
                  );
                })}
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: selected === 'pending' }}
                  onPress={() => {
                    setPlaceAssignment(placeIndex, 'pending');
                    setSelectedPlaceIndex(placeIndex);
                  }}
                  style={[
                    styles.chip,
                    styles.chipPending,
                    selected === 'pending' ? styles.chipPendingActive : null,
                  ]}
                >
                  <Text
                    style={[
                      styles.chipLabel,
                      selected === 'pending' ? styles.chipPendingLabelActive : null,
                    ]}
                  >
                    ？
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  accessibilityState={{ selected: selected === null }}
                  onPress={() => {
                    setPlaceAssignment(placeIndex, null);
                    setSelectedPlaceIndex(placeIndex);
                  }}
                  style={[
                    styles.chip,
                    styles.chipDiscard,
                    selected === null ? styles.chipDiscardActive : null,
                  ]}
                >
                  <Text
                    style={[
                      styles.chipLabel,
                      selected === null ? styles.chipDiscardLabelActive : null,
                    ]}
                  >
                    捨棄
                  </Text>
                </Pressable>
              </View>
            </View>
          );
        })}
      </Card>

      <Card>
        <Text style={styles.sectionTitle}>預覽</Text>
        <View style={styles.dayBlock}>
          <Text style={[styles.dayTitle, { color: MAP_PENDING_COLOR }]}>
            ？ 備用地點（Day 1 之前）
          </Text>
          {previewPending.length === 0 ? (
            <Text style={styles.muted}>（無）</Text>
          ) : (
            previewPending.map((item, index) => (
              <Text key={item.placeIndex} style={styles.placeLine}>
                {index + 1}. {item.label}
              </Text>
            ))
          )}
        </View>
        {previewByDay.map((day) => {
          const stay = lodgingSuggestion
            ? suggestedStayForDay(lodgingSuggestion.stays, day.dayIndex)
            : null;
          const overnight = stay?.nightDayIndexes.includes(day.dayIndex);
          const window = lodgingSuggestion?.dayWindows[day.dayIndex];
          const windowHint =
            window && window.constrainedBy !== 'none'
              ? window.budgetMinutes < 60
                ? ' · 航班時間不足，當天以機場進出為主'
                : ` · ${formatMinutesHm(window.startMinutes)}–${formatMinutesHm(window.endMinutes)} 可排行程`
              : '';
          return (
            <View key={day.dayIndex} style={styles.dayBlock}>
              <Text style={styles.dayTitle}>
                {day.label} · {day.dateLabel}
                {stay
                  ? overnight
                    ? ` · 建議住宿 ${stay.areaLabel}`
                    : ` · ${stay.areaLabel}`
                  : ''}
                {windowHint}
              </Text>
              {day.places.length === 0 ? (
                <Text style={styles.muted}>（無）</Text>
              ) : (
                day.places.map((item, index) => (
                  <Text key={item.placeIndex} style={styles.placeLine}>
                    {index + 1}. {item.label}
                  </Text>
                ))
              )}
            </View>
          );
        })}
        <PrimaryButton
          label={phase === 'applying' ? '套用中…' : '套用到行程'}
          onPress={handleApply}
          disabled={phase === 'applying' || keepCount === 0}
        />
        {phase === 'applying' ? (
          <View style={styles.loadingRow}>
            <ActivityIndicator color={colors.blue} />
            <Text style={styles.muted}>寫入並計算路段…</Text>
          </View>
        ) : null}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: {
    fontSize: fonts.section,
    fontWeight: '700',
    color: colors.ink,
  },
  listName: {
    fontSize: fonts.body,
    fontWeight: '600',
    color: colors.blue,
    marginTop: 4,
  },
  sectionTitle: {
    fontSize: fonts.section,
    fontWeight: '700',
    color: colors.ink,
    marginBottom: 6,
  },
  placeCard: {
    marginTop: 12,
    gap: 8,
    paddingBottom: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    borderWidth: 0,
    borderRadius: 8,
    paddingHorizontal: 0,
  },
  placeCardFocused: {
    borderWidth: 1.5,
    paddingHorizontal: 8,
    paddingTop: 8,
    backgroundColor: colors.surface,
  },
  placeNameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  placeNamePress: {
    flex: 1,
  },
  placeName: {
    fontSize: fonts.body,
    fontWeight: '600',
    color: colors.ink,
  },
  mustChip: {
    minWidth: 36,
    paddingVertical: 4,
    paddingHorizontal: 8,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    alignItems: 'center',
  },
  mustChipActive: {
    borderColor: colors.blue,
    backgroundColor: colors.surface,
  },
  mustChipLabel: {
    fontSize: fonts.body,
    color: colors.muted,
    fontWeight: '700',
  },
  mustChipLabelActive: {
    color: colors.blue,
  },
  existingHint: {
    fontSize: fonts.caption,
    color: colors.blue,
    fontWeight: '600',
  },
  placeLine: {
    fontSize: fonts.body,
    color: colors.ink,
    lineHeight: 22,
  },
  legendRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    marginTop: 10,
  },
  legendItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  legendDot: {
    width: 10,
    height: 10,
    borderRadius: 5,
  },
  legendLabel: {
    fontSize: fonts.caption,
    color: colors.muted,
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: colors.card,
  },
  chipPending: {
    borderColor: colors.line,
    minWidth: 40,
    alignItems: 'center',
  },
  chipPendingActive: {
    borderColor: MAP_PENDING_COLOR,
    backgroundColor: '#FEF3C7',
  },
  chipDiscard: {
    borderColor: colors.line,
  },
  chipDiscardActive: {
    borderColor: colors.red,
    backgroundColor: '#FDECEC',
  },
  chipLabel: {
    fontSize: fonts.caption,
    fontWeight: '600',
    color: colors.muted,
  },
  chipPendingLabelActive: {
    color: MAP_PENDING_COLOR,
  },
  chipDiscardLabelActive: {
    color: colors.red,
  },
  bulkRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginBottom: 4,
  },
  muted: {
    fontSize: fonts.caption,
    color: colors.textMuted,
    marginTop: 4,
  },
  error: {
    marginTop: 8,
    fontSize: fonts.caption,
    color: colors.red,
  },
  loadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
  },
  stayBlock: {
    marginTop: 12,
    gap: 8,
  },
  stayTitle: {
    fontSize: fonts.body,
    fontWeight: '700',
    color: colors.ink,
  },
  stayItem: {
    gap: 4,
    paddingBottom: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  stayArea: {
    fontSize: fonts.body,
    fontWeight: '700',
    color: colors.blue,
  },
  dayBlock: {
    marginTop: 12,
    gap: 4,
  },
  dayTitle: {
    fontSize: fonts.body,
    fontWeight: '700',
    color: colors.blue,
  },
});
