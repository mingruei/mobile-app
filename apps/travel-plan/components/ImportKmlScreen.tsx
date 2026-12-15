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
import { formatDisplayDate } from '../utils/formatTime';
import { autoPlanItinerary } from '../utils/autoPlanItinerary';
import {
  assignPlacesToDaysByTimeBudget,
  planningDayAnchors,
} from '../utils/itineraryGeoAssign';
import {
  isAssignedDayIndex,
  type PlaceDayAssignment,
} from '../utils/kmlItineraryPlan';
import { heuristicDwellMinutes } from '../utils/dwellEstimate';
import { MAP_PENDING_COLOR } from '../utils/mapDayColors';
import {
  KML_IMPORT_MAX_PLACES,
  KmlParseError,
  kmlPlacesToPlaceRefs,
  parseKmlPlaces,
  sortKmlPlacesForTrip,
  type KmlPlace,
} from '../utils/kmlPlaces';
import {
  defaultAssignmentFromExistingSchedule,
  findKmlPlaceExistingSchedule,
  formatExistingScheduleHint,
} from '../utils/kmlScheduledMatch';
import { useAdaptiveLayout } from '../hooks/useAdaptiveLayout';
import { colorForDayAssignment } from '../utils/mapDayColors';
import { waitForNativePicker } from '../utils/waitForNativePicker';
import { anchorsFromPlaces, OsmPlacesMap } from './OsmPlacesMap';
import { Text } from './typography';
import {
  Card,
  Hint,
  PrimaryButton,
  Screen,
  SecondaryButton,
} from './ui';

type ImportKmlScreenProps = {
  trip: Trip;
  onBack: () => void;
  onApplyTrip: (nextTrip: Trip) => Promise<void>;
};

type Phase = 'pick' | 'assign' | 'applying';

async function readPickedKmlText(): Promise<string | null> {
  const DocumentPicker = await import('expo-document-picker');
  await waitForNativePicker();
  const result = await DocumentPicker.getDocumentAsync({
    type: [
      'application/vnd.google-earth.kml+xml',
      'application/xml',
      'text/xml',
      'text/plain',
      '*/*',
    ],
    copyToCacheDirectory: true,
    multiple: false,
  });
  if (result.canceled || !result.assets?.[0]) {
    return null;
  }
  const asset = result.assets[0];
  const { File } = await import('expo-file-system');
  const file = new File(asset.uri);
  if (!file.exists) {
    throw new KmlParseError('找不到選取的檔案');
  }
  return file.text();
}

export function ImportKmlScreen({ trip, onBack, onApplyTrip }: ImportKmlScreenProps) {
  const { dayMapHeight } = useAdaptiveLayout();
  const [phase, setPhase] = useState<Phase>('pick');
  const [kmlPlaces, setKmlPlaces] = useState<KmlPlace[]>([]);
  const [placeRefs, setPlaceRefs] = useState<PlaceRef[]>([]);
  /** number = dayIndex；null = 捨棄；'pending' = 備用地點 */
  const [assignments, setAssignments] = useState<PlaceDayAssignment[]>([]);
  /** Place indexes marked must-visit for smart auto-plan. */
  const [mustIndexes, setMustIndexes] = useState<Set<number>>(() => new Set());
  const [selectedPlaceIndex, setSelectedPlaceIndex] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);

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
    () => kmlPlaces.map((place) => findKmlPlaceExistingSchedule(trip, place)),
    [kmlPlaces, trip],
  );

  const mapPlaces = useMemo(
    () =>
      kmlPlaces.map((place, placeIndex) => {
        const assignment = assignments[placeIndex] ?? null;
        const existing = existingSchedules[placeIndex];
        // While still pending, color by already-scheduled day so map matches the list.
        const dayIndex =
          assignment === 'pending' && existing?.dayIndexes[0] != null
            ? existing.dayIndexes[0]
            : assignment;
        return {
          placeIndex,
          name: place.name,
          latitude: place.latitude,
          longitude: place.longitude,
          dayIndex,
        };
      }),
    [assignments, existingSchedules, kmlPlaces],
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
          label:
            anchor.end.placeId.startsWith('airport:')
              ? `航站 · ${anchor.end.label}`
              : `住宿 · ${anchor.end.label}`,
          kind: anchor.end.placeId.startsWith('airport:') ? 'airport' : 'lodging',
        });
      }
    }
    return anchorsFromPlaces(entries);
  }, [trip]);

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
                label: placeRefs[placeIndex]?.label ?? kmlPlaces[placeIndex]?.name ?? '',
              }
            : null,
        )
        .filter((item): item is { placeIndex: number; label: string } => item != null),
    [assignments, kmlPlaces, placeRefs],
  );

  const previewByDay = useMemo(() => {
    return dayOptions.map((day) => ({
      ...day,
      places: assignments
        .map((dayIndex, placeIndex) =>
          dayIndex === day.dayIndex
            ? { placeIndex, label: placeRefs[placeIndex]?.label ?? kmlPlaces[placeIndex]?.name }
            : null,
        )
        .filter((item): item is { placeIndex: number; label: string } => item != null),
    }));
  }, [assignments, dayOptions, kmlPlaces, placeRefs]);

  const setPlaceAssignment = (placeIndex: number, value: PlaceDayAssignment) => {
    setAssignments((current) => {
      const next = [...current];
      next[placeIndex] = value;
      return next;
    });
  };

  const handlePick = () => {
    if (phase === 'applying') return;
    setError(null);
    void (async () => {
      try {
        const text = await readPickedKmlText();
        if (text == null) return;
        const parsed = sortKmlPlacesForTrip(parseKmlPlaces(text), trip);
        if (parsed.length > KML_IMPORT_MAX_PLACES) {
          Alert.alert(
            '地點太多',
            `此 KML 有 ${parsed.length} 個地點，上限 ${KML_IMPORT_MAX_PLACES}。請先精簡清單再匯入。`,
          );
          return;
        }
        if (trip.days.length === 0) {
          Alert.alert('沒有日期', '請先在行程設定旅程日期／天數。');
          return;
        }
        setKmlPlaces(parsed);
        setPlaceRefs(kmlPlacesToPlaceRefs(parsed));
        // Already on a day → pre-select that day; otherwise 備用地點（？）.
        setAssignments(
          parsed.map((place) =>
            defaultAssignmentFromExistingSchedule(
              findKmlPlaceExistingSchedule(trip, place),
            ),
          ),
        );
        setMustIndexes(new Set());
        setSelectedPlaceIndex(null);
        setPhase('assign');
      } catch (err) {
        const message =
          err instanceof KmlParseError
            ? err.message
            : err instanceof Error
              ? err.message
              : '無法讀取 KML';
        setError(message);
        Alert.alert('無法匯入', message);
      }
    })();
  };

  const handleDiscardAll = () => {
    setAssignments((current) => current.map(() => null));
  };

  const handlePendingAll = () => {
    setAssignments((current) => current.map(() => 'pending'));
  };

  const handleAutoTimePack = () => {
    if (placeRefs.length === 0) return;
    const result = assignPlacesToDaysByTimeBudget(trip, placeRefs, {
      dayBudgetMinutes: 600,
      driveEstimate: { speedKmh: 40, bufferRatio: 0.1 },
      mustVisitIndexes: mustIndexes,
    });
    setAssignments(result.assignments);
    setSelectedPlaceIndex(null);
    Alert.alert(
      '已依時間預算分派',
      `各日 ${result.assignments.filter((a) => typeof a === 'number').length} 個；備用地點 ${result.pendingPlaceIndexes.length} 個（超過當日負載或離走廊太遠）。可再手動調整後套用。`,
    );
  };

  const handleSmartAutoPlan = () => {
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
    setAssignments(result.assignments);
    setSelectedPlaceIndex(null);
    Alert.alert(
      '已智慧排程',
      [
        `群集 ${result.cluster.regions.length} 區`,
        `必去 ${result.must.matched.length} 個`,
        `各日 ${result.assignments.filter((a) => typeof a === 'number').length} 個`,
        `備用地點 ${result.pendingPlaceIndexes.length} 個（離群／離走廊／超預算）`,
      ].join('；') + '。可再手動調整後套用。',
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
                const nextTrip = applyKmlPlaceAssignments(
                  trip,
                  placeRefs,
                  assignments,
                  { dwellMinutesByIndex },
                );
                await onApplyTrip(nextTrip);
                Alert.alert(
                  '已套用',
                  pendingCount > 0
                    ? '景點已加入；備用地點列在每日行程 Day 1 之前，路段計算中。'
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

  return (
    <Screen title="匯入 KML" onBack={onBack}>
      <Card>
        <Text style={styles.title}>{trip.title || '未命名行程'}</Text>
        <Hint>
          選取含座標的 KML 後，可在地圖上看位置，再為每個景點指定 Day、「？」備用地點或「捨棄」。若與行程已有景點相近或同名，會標示已排在哪一天。套用會加在既有景點之後，不會覆蓋已排行程。
        </Hint>
        <SecondaryButton
          label={phase === 'pick' ? '選擇 KML 檔' : '重新選擇 KML'}
          onPress={handlePick}
          disabled={phase === 'applying'}
        />
        {error ? <Text style={styles.error}>{error}</Text> : null}
      </Card>

      {phase === 'assign' || phase === 'applying' ? (
        <>
          <Card>
            <Text style={styles.sectionTitle}>地圖（OpenStreetMap）</Text>
            <Hint>
              圓點＝清單景點（顏色＝指定日，橙＝備用地點，灰＝捨棄）；菱形＝住宿／機場錨點。點地圖或清單可互相對應選取。
            </Hint>
            <OsmPlacesMap
              places={mapPlaces}
              anchors={mapAnchors}
              selectedPlaceIndex={selectedPlaceIndex}
              onSelectPlaceIndex={setSelectedPlaceIndex}
              height={dayMapHeight}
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
                label="智慧排程"
                onPress={handleSmartAutoPlan}
                disabled={phase === 'applying'}
              />
              <SecondaryButton
                label="依時間自動分派"
                onPress={handleAutoTimePack}
                disabled={phase === 'applying'}
              />
              <SecondaryButton label="全部備用地點" onPress={handlePendingAll} />
              <SecondaryButton label="全部捨棄" onPress={handleDiscardAll} />
            </View>
            <Hint>
              「智慧排程」＝區域群集＋走廊過濾＋必去優先＋時間預算。「依時間自動分派」只做走廊＋時間。點景點旁
              ★ 標記必去（已選 {mustIndexes.size}）。塞不下的進備用地點，可再手動改。
            </Hint>
            {kmlPlaces.map((place, placeIndex) => {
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
                  key={`${place.name}-${placeIndex}`}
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
                        {placeIndex + 1}. {place.name}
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
                          mustIndexes.has(placeIndex) ? styles.mustChipLabelActive : null,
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
            {previewByDay.map((day) => (
              <View key={day.dayIndex} style={styles.dayBlock}>
                <Text style={styles.dayTitle}>
                  {day.label} · {day.dateLabel}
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
            ))}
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
        </>
      ) : null}
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: {
    fontSize: fonts.section,
    fontWeight: '700',
    color: colors.ink,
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
  chipActive: {
    borderColor: colors.blue,
    backgroundColor: colors.surface,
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
  chipLabelActive: {
    color: colors.blue,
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
