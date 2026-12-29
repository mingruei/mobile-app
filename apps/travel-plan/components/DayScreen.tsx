import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
} from 'react';
import {
  ActivityIndicator,
  Alert,
  Keyboard,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';

import type { PlaceRef } from '../types/place';
import type { LegTravelMode, Trip, TripDay } from '../types/trip';
import { colors, fonts } from '../theme';
import { useAdaptiveLayout } from '../hooks/useAdaptiveLayout';
import {
  buildDayOsmAnchors,
  buildDayOsmPlaces,
  buildDayOsmRoute,
  stopMapNumber,
} from '../utils/dayOsmMap';
import { formatDisplayDate, formatHm } from '../utils/formatTime';
import { LEG_TRAVEL_MODES, legTravelModeLabel } from '../utils/legTravelMode';
import { colorForDayAssignment, MAP_ANCHOR_COLOR } from '../utils/mapDayColors';
import { openGoogleMapsLeg } from '../utils/maps';
import { hasRoundTripFlights } from '../utils/planningDayWindows';
import { isReturnDepartureDay } from '../utils/returnAirport';
import {
  formatShoppingItemInline,
  shoppingItemsForPlace,
  shoppingPlaceRefForStop,
} from '../utils/shoppingList';
import {
  formatDayLoadHint,
  summarizeDayLoad,
} from '../utils/dayLoadSummary';
import {
  buildDayTimeline,
  formatStopDepartureLabel,
  formatStopTimeLabel,
} from '../utils/timeline';
import { DateTimeField } from './DateTimeField';
import { MapRefBadge } from './MapRefBadge';
import { OsmPlacesMap } from './OsmPlacesMap';
import { PendingPlacesSection } from './PendingPlacesSection';
import { PlaceSearchField } from './PlaceSearchField';
import {
  StopReorderPositionPicker,
  StopReorderToggle,
} from './StopReorderButtons';
import { StopSwipeToDelete } from './StopSwipeToDelete';
import { StopTransferDayModal } from './StopTransferDayModal';
import { Text } from './typography';
import type { StopTransferMode } from '../utils/transferStopBetweenDays';
import {
  Card,
  FieldInput,
  FieldLabel,
  Hint,
  LabeledSwitch,
  NumberPadField,
  PrimaryButton,
  Screen,
  SecondaryButton,
} from './ui';

type DayScreenProps = {
  trip: Trip;
  day: TripDay;
  dayIndex: number;
  legsLoading: boolean;
  legErrors: readonly string[];
  onBack: () => void;
  onSetMeta: (patch: Partial<Pick<TripDay, 'date' | 'startTime'>>) => void;
  onAddStop: (
    place: PlaceRef,
    dwellMinutes: number,
    options?: { position?: 'start' | 'end' },
  ) => void;
  onAddTimeBlock: (options: {
    title: string;
    dwellMinutes: number;
    areaLabel?: string;
  }) => void;
  onRemoveStop: (stopId: string) => void;
  onTransferStop: (stopId: string, toDayId: string, mode: StopTransferMode) => void;
  onTransferStopToPending: (stopId: string, mode: StopTransferMode) => void;
  onClearStops: () => void;
  onReorderStops: (orderedStopIds: string[]) => void;
  onSetDwell: (stopId: string, dwellMinutes: number) => void;
  onSetNotes: (stopId: string, notes: string) => void;
  onSetTitle: (stopId: string, title: string) => void;
  onSetAreaLabel: (stopId: string, areaLabel: string) => void;
  onSetDeparture: (stopId: string, timeHm: string | null) => void;
  onSetLodging: (place: PlaceRef | null) => void;
  onSetAvoidTolls: (avoidTolls: boolean) => void;
  onSetLegTravelMode: (legIndex: number, travelMode: LegTravelMode) => void;
  onRefreshLegs: (force?: boolean) => void;
  onRemovePendingPlace: (pendingId: string) => void;
  onMovePendingPlaceToDay: (
    pendingId: string,
    dayId: string,
    insertIndex?: number,
  ) => void;
};

function moveId(ids: readonly string[], from: number, to: number): string[] {
  if (from === to || from < 0 || to < 0 || from >= ids.length || to >= ids.length) {
    return [...ids];
  }
  const next = [...ids];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item!);
  return next;
}

export function DayScreen({
  trip,
  day,
  dayIndex,
  legsLoading,
  legErrors,
  onBack,
  onSetMeta,
  onAddStop,
  onAddTimeBlock,
  onRemoveStop,
  onTransferStop,
  onTransferStopToPending,
  onClearStops,
  onReorderStops,
  onSetDwell,
  onSetNotes,
  onSetTitle,
  onSetAreaLabel,
  onSetDeparture,
  onSetLodging,
  onSetAvoidTolls,
  onSetLegTravelMode,
  onRefreshLegs,
  onRemovePendingPlace,
  onMovePendingPlaceToDay,
}: DayScreenProps) {
  const [addMode, setAddMode] = useState<'place' | 'time_block'>('place');
  const [newPlace, setNewPlace] = useState<PlaceRef | null>(null);
  const [blockTitle, setBlockTitle] = useState('');
  const [blockArea, setBlockArea] = useState('');
  const [dwellText, setDwellText] = useState('60');
  const [addPlaceFieldKey, setAddPlaceFieldKey] = useState(0);
  const stopIdsKey = day.stops.map((stop) => stop.id).join('|');
  const [openSwipeStopId, setOpenSwipeStopId] = useState<string | null>(null);
  const [transferPrompt, setTransferPrompt] = useState<{
    stopId: string;
    mode: StopTransferMode;
    label: string;
    allowPending: boolean;
  } | null>(null);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const pendingScrollStopIdRef = useRef<string | null>(null);
  /** Draft stop fields not yet flushed via onEndEditing (e.g. 完成／返回). */
  const pendingStopEditsRef = useRef<
    Record<
      string,
      {
        notes?: string;
        title?: string;
        areaLabel?: string;
        dwellText?: string;
      }
    >
  >({});
  /** Y of the timeline Card wrapper inside ScrollView content. */
  const timelineSectionYRef = useRef(0);
  /** Y of timelineFrame relative to the Card content box. */
  const timelineFrameYRef = useRef(0);
  /** Y of each stop card relative to timelineStack. */
  const stopYInStackRef = useRef<Record<string, number>>({});
  // Card: border 1 + padding 14; timelineFrame: border 1 + paddingVertical 8
  const TIMELINE_INSET = 15 + 9;
  const SCROLL_TOP_PADDING = 24;

  useEffect(() => {
    setOpenSwipeStopId(null);
    setTransferPrompt(null);
  }, [stopIdsKey]);

  const timeline = useMemo(() => buildDayTimeline(trip, day.id), [trip, day.id]);
  const dayLoad = useMemo(
    () => summarizeDayLoad(trip, dayIndex),
    [trip, dayIndex],
  );
  const previousLodging = dayIndex > 0 ? trip.days[dayIndex - 1]?.lodgingPlace ?? null : null;
  const canContinuePreviousLodging =
    dayIndex > 0 && dayIndex < trip.days.length - 1 && previousLodging != null;
  const isAlreadyContinuing =
    canContinuePreviousLodging && day.lodgingPlace?.placeId === previousLodging?.placeId;
  const isAirportDepartureDay = isReturnDepartureDay(trip, dayIndex);
  const canReorder = day.stops.length > 1;
  const [selectedMapPlaceIndex, setSelectedMapPlaceIndex] = useState<number | null>(null);
  const [reorderStopId, setReorderStopId] = useState<string | null>(null);
  const { dayMapHeight } = useAdaptiveLayout();
  const dayColor = colorForDayAssignment(dayIndex);
  const mapPlaces = useMemo(() => buildDayOsmPlaces(day, dayIndex), [day, dayIndex]);
  const mapAnchors = useMemo(() => buildDayOsmAnchors(trip, dayIndex), [dayIndex, trip]);
  const mapRoutes = useMemo(() => {
    const route = buildDayOsmRoute(trip, dayIndex);
    return route ? [route] : [];
  }, [dayIndex, trip]);
  const showDayMap = mapPlaces.length > 0 || mapAnchors.length > 0;

  useEffect(() => {
    setReorderStopId(null);
  }, [stopIdsKey]);

  const contentYForStop = (stopId: string): number | null => {
    const stopY = stopYInStackRef.current[stopId];
    if (stopY == null || !Number.isFinite(stopY)) return null;
    return (
      timelineSectionYRef.current +
      TIMELINE_INSET +
      timelineFrameYRef.current +
      stopY
    );
  };

  const scrollStopIntoView = (stopId: string) => {
    const scroll = scrollRef.current;
    const contentY = contentYForStop(stopId);
    if (!scroll || contentY == null) return;
    scroll.scrollTo({
      y: Math.max(0, contentY - SCROLL_TOP_PADDING),
      animated: true,
    });
  };

  useEffect(() => {
    const stopId = pendingScrollStopIdRef.current;
    if (!stopId) return;
    const timer = setTimeout(() => {
      if (pendingScrollStopIdRef.current !== stopId) return;
      pendingScrollStopIdRef.current = null;
      scrollStopIntoView(stopId);
      const nextIndex = day.stops.findIndex((stop) => stop.id === stopId);
      if (nextIndex >= 0) setSelectedMapPlaceIndex(nextIndex);
    }, 120);
    return () => clearTimeout(timer);
  }, [stopIdsKey, day.stops]);

  const handleMoveStopToIndex = (stopId: string, toIndex: number) => {
    const ids = day.stops.map((stop) => stop.id);
    const from = ids.indexOf(stopId);
    if (from < 0 || toIndex < 0 || toIndex >= ids.length || from === toIndex) return;
    pendingScrollStopIdRef.current = stopId;
    onReorderStops(moveId(ids, from, toIndex));
    setReorderStopId(null);
  };

  const handleAdd = () => {
    const dwellMinutes = Math.max(0, Number.parseInt(dwellText, 10) || 60);
    if (addMode === 'time_block') {
      const title = blockTitle.trim();
      if (!title) return;
      onAddTimeBlock({
        title,
        dwellMinutes,
        areaLabel: blockArea.trim() || undefined,
      });
      setBlockTitle('');
      setBlockArea('');
      setDwellText('60');
      Keyboard.dismiss();
      return;
    }
    if (!newPlace) return;
    onAddStop(newPlace, dwellMinutes);
    setNewPlace(null);
    setDwellText('60');
    setAddPlaceFieldKey((key) => key + 1);
    Keyboard.dismiss();
  };

  const patchPendingStopEdit = (
    stopId: string,
    patch: {
      notes?: string;
      title?: string;
      areaLabel?: string;
      dwellText?: string;
    },
  ) => {
    const current = pendingStopEditsRef.current[stopId] ?? {};
    pendingStopEditsRef.current[stopId] = { ...current, ...patch };
  };

  const clearPendingStopField = (
    stopId: string,
    field: 'notes' | 'title' | 'areaLabel' | 'dwellText',
  ) => {
    const current = pendingStopEditsRef.current[stopId];
    if (!current || !(field in current)) return;
    const next = { ...current };
    delete next[field];
    if (Object.keys(next).length === 0) {
      delete pendingStopEditsRef.current[stopId];
    } else {
      pendingStopEditsRef.current[stopId] = next;
    }
  };

  const flushPendingStopEdits = () => {
    const pending = pendingStopEditsRef.current;
    pendingStopEditsRef.current = {};
    for (const [stopId, draft] of Object.entries(pending)) {
      if (draft.title != null) onSetTitle(stopId, draft.title);
      if (draft.areaLabel != null) onSetAreaLabel(stopId, draft.areaLabel);
      if (draft.notes != null) onSetNotes(stopId, draft.notes);
      if (draft.dwellText != null) {
        const value = Number.parseInt(draft.dwellText, 10);
        if (Number.isFinite(value)) onSetDwell(stopId, value);
      }
    }
  };

  const leaveDayScreen = (refreshLegs: boolean) => {
    Keyboard.dismiss();
    flushPendingStopEdits();
    if (refreshLegs) onRefreshLegs(true);
    onBack();
  };

  const handleDone = () => {
    leaveDayScreen(true);
  };

  return (
    <Screen
      title={`Day ${dayIndex + 1} · ${formatDisplayDate(day.date)}`}
      onBack={() => leaveDayScreen(false)}
      scrollRef={scrollRef}
      right={
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="完成並重新取得路段時間"
          onPress={handleDone}
          style={styles.doneButton}
        >
          <Text style={styles.doneButtonLabel}>完成</Text>
        </Pressable>
      }
    >
      <Card>
        <DateTimeField
          label={
            dayIndex === 0 && trip.carRental.itineraryTravelMode === 'drive'
              ? '當日開始時間（可留空，預設取車時間）'
              : '當日開始時間（可留空）'
          }
          mode="time"
          value={day.startTime}
          onChange={(startTime) => onSetMeta({ startTime })}
        />
        <Hint>
          {dayIndex === 0 && hasRoundTripFlights(trip) && trip.flight.arrivalAt
            ? '未填開始時間時，以來回航班的抵達時間加上離開機場所需時間為起點；若取車更晚則用取車時間。'
            : dayIndex === 0 && trip.carRental.itineraryTravelMode === 'drive'
              ? '未填開始時間時，使用租車取車時間作為起點。'
              : isReturnDepartureDay(trip, dayIndex) &&
                  hasRoundTripFlights(trip) &&
                  (trip.returnFlight.checkInAt || trip.returnFlight.departureAt)
                ? '最後一天會依回程報到／起飛時間預留前往機場的空檔。未填開始時間時，預設當日 09:00。'
                : '未填開始時間時，預設當日 09:00。'}
        </Hint>
        <LabeledSwitch
          label="排除收費道路"
          value={day.avoidTolls}
          onValueChange={onSetAvoidTolls}
        />
        <Hint>開啟後，當日路段時間與開啟地圖導航會儘量避開收費道路。</Hint>
      </Card>

      <Card>
        <Text style={styles.blockTitle}>當日住宿</Text>
        {isAirportDepartureDay ? (
          <Hint>
            已設定回程航班：最後一天以航站報到結束（
            {trip.returnFlight.departureAirportLabel ||
              trip.returnFlight.departureAirportCode ||
              '回程出發機場'}
            ），無需住宿。
          </Hint>
        ) : (
          <>
            <PlaceSearchField
              label="住宿地點"
              placeholder="搜尋飯店或民宿"
              value={day.lodgingPlace}
              onChange={onSetLodging}
            />
            {canContinuePreviousLodging && previousLodging ? (
              isAlreadyContinuing ? (
                <Hint>已續住前一天：{previousLodging.label}</Hint>
              ) : (
                <SecondaryButton
                  label={`續住前一天：${previousLodging.label}`}
                  onPress={() => onSetLodging(previousLodging)}
                />
              )
            ) : null}
            <Hint>
              {dayIndex === trip.days.length - 1
                ? '最後一天通常無需過夜；有需要再自行填寫住宿。'
                : '住宿為固定項目，獨立於景點站點，會排在當日行程最後。'}
            </Hint>
          </>
        )}
      </Card>

      {(trip.pendingPlaces ?? []).length > 0 ? (
        <Card>
          <PendingPlacesSection
            pendingPlaces={trip.pendingPlaces ?? []}
            days={trip.days}
            currentDayId={day.id}
            onRemove={onRemovePendingPlace}
            onMoveToDay={onMovePendingPlaceToDay}
          />
        </Card>
      ) : null}

      <Card>
        <Text style={styles.blockTitle}>新增站點</Text>
        <View style={styles.addModeRow}>
          {(
            [
              { id: 'place' as const, label: '景點' },
              { id: 'time_block' as const, label: '時段' },
            ] as const
          ).map((mode) => {
            const selected = addMode === mode.id;
            return (
              <Pressable
                key={mode.id}
                accessibilityRole="button"
                accessibilityState={{ selected }}
                onPress={() => setAddMode(mode.id)}
                style={[styles.addModeChip, selected ? styles.addModeChipSelected : null]}
              >
                <Text
                  style={[
                    styles.addModeChipLabel,
                    selected ? styles.addModeChipLabelSelected : null,
                  ]}
                >
                  {mode.label}
                </Text>
              </Pressable>
            );
          })}
        </View>
        {addMode === 'place' ? (
          <PlaceSearchField
            key={addPlaceFieldKey}
            label="地點"
            placeholder="搜尋景點"
            value={newPlace}
            onChange={setNewPlace}
          />
        ) : (
          <>
            <FieldLabel>時段名稱</FieldLabel>
            <FieldInput
              value={blockTitle}
              onChangeText={setBlockTitle}
              placeholder="例如：午餐、購物"
            />
            <FieldLabel>區域（選填）</FieldLabel>
            <FieldInput
              value={blockArea}
              onChangeText={setBlockArea}
              placeholder="例如：狸小路周邊（地點未定）"
            />
            <Hint>區域時段會佔用時間軸，但不加入地圖路段；適合用餐、購物等彈性安排。</Hint>
          </>
        )}
        <FieldLabel>停留分鐘</FieldLabel>
        <NumberPadField
          value={dwellText}
          onChangeText={setDwellText}
          placeholder="60"
        />
        <PrimaryButton
          label={addMode === 'time_block' ? '加入時段' : '加入行程'}
          onPress={handleAdd}
          disabled={addMode === 'place' ? !newPlace : !blockTitle.trim()}
        />
        <Hint>
          景點可點「序」選編號直接換位；向左滑可移動、複製或刪除，也可移到其他日期或「？ 備用地點」。住宿請在「當日住宿」設定。
        </Hint>
        {dayIndex === 0 &&
        trip.carRental.itineraryTravelMode === 'drive' &&
        trip.carRental.pickupPlace ? (
          <Hint>
            {`Day 1 出發點為取車地（${trip.carRental.pickupPlace.label}），僅計算出發時間、無停留。`}
          </Hint>
        ) : null}
      </Card>

      <View
        collapsable={false}
        onLayout={(event) => {
          timelineSectionYRef.current = event.nativeEvent.layout.y;
        }}
      >
      <Card>
        <View style={styles.timelineHeader}>
          <Text style={[styles.blockTitle, styles.timelineHeaderTitle]}>時間軸</Text>
          {day.stops.length > 0 ? (
            <SecondaryButton
              label="清除景點重來"
              onPress={() => {
                Alert.alert(
                  '清除當日景點？',
                  '會刪除今日所有景點與路段時間；已設定的住宿會保留。',
                  [
                    { text: '取消', style: 'cancel' },
                    {
                      text: '清除景點',
                      style: 'destructive',
                      onPress: onClearStops,
                    },
                  ],
                );
              }}
            />
          ) : null}
        </View>
        <Hint>
          {formatDayLoadHint(dayLoad)}
        </Hint>
        {showDayMap ? (
          <>
            <Hint>圓點編號＝景點；箭頭依行程順序連接（出發→景點→住宿／航站）。編號與下方時間軸對照。</Hint>
            <OsmPlacesMap
              places={mapPlaces}
              anchors={mapAnchors}
              routes={mapRoutes}
              selectedPlaceIndex={selectedMapPlaceIndex}
              onSelectPlaceIndex={setSelectedMapPlaceIndex}
              height={dayMapHeight}
              routeDayIndex={dayIndex}
            />
          </>
        ) : null}
        <View
          style={styles.timelineFrame}
          collapsable={false}
          onLayout={(event) => {
            timelineFrameYRef.current = event.nativeEvent.layout.y;
          }}
        >
        {timeline.length === 0 ? (
          <Hint>
            {dayIndex > 0
              ? '前一天設好住宿後，會以此為出發點；也可加入景點或當日住宿。'
              : trip.carRental.itineraryTravelMode === 'drive' && trip.carRental.pickupPlace
                ? '已有取車地作為出發點；加入景點或住宿後會接續時間軸。'
                : trip.carRental.itineraryTravelMode === 'drive'
                  ? '請先在租車填取車地，或加入景點／住宿後顯示時間軸。'
                  : '大眾交通行程：加入景點／住宿後即會顯示時間軸。'}
          </Hint>
        ) : (
          <View style={styles.timelineStack}>
          {timeline.map((row) => {
            if (row.kind === 'stop') {
              if (row.isDayStart) {
                return (
                  <View key={`stop-${row.stopId}`} style={styles.stopRow}>
                    <Text style={styles.time}>{formatStopTimeLabel(row)}</Text>
                    <View style={styles.stopBody}>
                      <View style={styles.lodgingHeader}>
                        <MapRefBadge label="出" color={MAP_ANCHOR_COLOR} />
                        <Text style={[styles.stopLabel, styles.lodgingLabel]}>
                          {row.label}（出發）
                        </Text>
                        {row.place ? (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="將出發地加入景點（安排 check out 前行程）"
                            onPress={() => onAddStop(row.place!, 30, { position: 'start' })}
                            style={styles.addStopButton}
                          >
                            <Text style={styles.addStopLabel}>＋</Text>
                          </Pressable>
                        ) : null}
                      </View>
                      <Text style={styles.meta}>
                        {dayIndex === 0 ? '取車出發 · 無停留' : '前一天住宿 · 無停留'}
                        {' · 點 ＋ 可加入景點（先安排 check out 前行程）'}
                      </Text>
                    </View>
                  </View>
                );
              }

              if (row.isAirport) {
                const checkInHint = row.suggestedCheckInAt
                  ? `應報到 ${formatHm(row.suggestedCheckInAt)}`
                  : null;
                return (
                  <View key={`stop-${row.stopId}`} style={styles.stopRow}>
                    <Text style={styles.time}>{formatStopTimeLabel(row)}</Text>
                    <View style={styles.stopBody}>
                      <View style={styles.stopHeader}>
                        <MapRefBadge label="航" color={MAP_ANCHOR_COLOR} />
                        <Text style={[styles.stopLabel, styles.stopLabelFlex]}>
                          {row.label}（航站）
                        </Text>
                      </View>
                      <Text style={styles.meta}>
                        預計到達
                        {checkInHint ? ` · ${checkInHint}` : ''}
                      </Text>
                    </View>
                  </View>
                );
              }

              if (row.isLodging) {
                const lodgingShopping = shoppingItemsForPlace(
                  trip.shoppingList ?? [],
                  day.lodgingPlace,
                );
                return (
                  <View key={`stop-${row.stopId}`} style={styles.stopRow}>
                    <Text style={styles.time}>{formatStopTimeLabel(row)}</Text>
                    <View style={styles.stopBody}>
                      <View style={styles.lodgingHeader}>
                        <MapRefBadge label="宿" color={MAP_ANCHOR_COLOR} />
                        <Text style={[styles.stopLabel, styles.lodgingLabel]}>
                          {row.label}（住宿）
                        </Text>
                        {day.lodgingPlace ? (
                          <Pressable
                            accessibilityRole="button"
                            accessibilityLabel="將飯店加入景點（入住後可再安排行程）"
                            onPress={() => onAddStop(day.lodgingPlace!, 30)}
                            style={styles.addStopButton}
                          >
                            <Text style={styles.addStopLabel}>＋</Text>
                          </Pressable>
                        ) : null}
                      </View>
                      <Text style={styles.meta}>
                        {row.dwellLabel} · 點 ＋ 可加入景點（先 check in 後再安排其它行程）
                      </Text>
                      {lodgingShopping.map((item) => (
                        <Text
                          key={item.id}
                          style={[
                            styles.shoppingLine,
                            item.done ? styles.shoppingLineDone : null,
                          ]}
                        >
                          購物：{formatShoppingItemInline(item)}
                        </Text>
                      ))}
                    </View>
                  </View>
                );
              }

              const arrivalLabel = formatStopTimeLabel(row);
              const departureLabel = formatStopDepartureLabel(row);
              const stopRecord = day.stops.find((stop) => stop.id === row.stopId);
              const stopDwell = stopRecord?.dwellMinutes ?? 60;
              const stopNotes = stopRecord?.notes ?? '';
              const stopTitle = stopRecord?.title ?? '';
              const stopArea = stopRecord?.areaLabel ?? '';
              const isTimeBlock = row.isTimeBlock;
              const stopShopping = shoppingItemsForPlace(
                trip.shoppingList ?? [],
                shoppingPlaceRefForStop(stopRecord),
              );
              const mapNumber = isTimeBlock ? null : stopMapNumber(day, row.stopId);
              const stopIndex = day.stops.findIndex((stop) => stop.id === row.stopId);
              const allowPendingTransfer = !isTimeBlock && stopRecord?.place != null;

              return (
                <View
                  key={`stop-${row.stopId}`}
                  collapsable={false}
                  style={[styles.stopCard, isTimeBlock ? styles.timeBlockCard : null]}
                  onLayout={(event) => {
                    stopYInStackRef.current[row.stopId] = event.nativeEvent.layout.y;
                  }}
                >
                  <StopSwipeToDelete
                    stopId={row.stopId}
                    isOpen={openSwipeStopId === row.stopId}
                    onOpen={setOpenSwipeStopId}
                    onClose={(stopId) =>
                      setOpenSwipeStopId((current) =>
                        current === stopId ? null : current,
                      )
                    }
                    onDelete={(stopId) => {
                      setOpenSwipeStopId(null);
                      onRemoveStop(stopId);
                    }}
                    onMove={(stopId) => {
                      setOpenSwipeStopId(null);
                      setTransferPrompt({
                        stopId,
                        mode: 'move',
                        label: row.label,
                        allowPending: allowPendingTransfer,
                      });
                    }}
                    onCopy={(stopId) => {
                      setOpenSwipeStopId(null);
                      setTransferPrompt({
                        stopId,
                        mode: 'copy',
                        label: row.label,
                        allowPending: allowPendingTransfer,
                      });
                    }}
                  >
                    <View style={styles.stopRow}>
                      <View style={styles.timeCol}>
                        <Text style={styles.time}>{arrivalLabel}</Text>
                        {departureLabel ? (
                          <Text style={styles.timeDepart}>{departureLabel}</Text>
                        ) : null}
                      </View>
                      <View style={styles.stopBody}>
                        <View style={styles.stopHeader}>
                          {mapNumber != null ? (
                            <MapRefBadge label={String(mapNumber)} color={dayColor} />
                          ) : null}
                          {isTimeBlock ? (
                            <MapRefBadge label="時" color={colors.textMuted} />
                          ) : null}
                          <Text style={[styles.stopLabel, styles.stopLabelFlex]}>
                            {row.label}
                          </Text>
                          {canReorder && stopIndex >= 0 ? (
                            <StopReorderToggle
                              currentIndex={stopIndex}
                              stopCount={day.stops.length}
                              accentColor={dayColor}
                              expanded={reorderStopId === row.stopId}
                              onExpandedChange={(expanded) =>
                                setReorderStopId(expanded ? row.stopId : null)
                              }
                            />
                          ) : null}
                        </View>
                        {canReorder &&
                        stopIndex >= 0 &&
                        reorderStopId === row.stopId ? (
                          <StopReorderPositionPicker
                            currentIndex={stopIndex}
                            stopCount={day.stops.length}
                            accentColor={dayColor}
                            onMoveToIndex={(toIndex) =>
                              handleMoveStopToIndex(row.stopId, toIndex)
                            }
                            onClose={() => setReorderStopId(null)}
                          />
                        ) : null}
                        <Text style={styles.meta}>
                          {isTimeBlock ? '區域時段 · 無固定地點 · ' : ''}
                          抵達 {arrivalLabel}
                          {departureLabel ? ` · 離開 ${departureLabel}` : ''}
                          {` · 停留 ${row.dwellLabel}`}
                          {' · 左滑：移動／複製／刪除'}
                        </Text>
                        {isTimeBlock ? (
                          <>
                            <FieldLabel>時段名稱</FieldLabel>
                            <FieldInput
                              key={`title-${row.stopId}`}
                              defaultValue={stopTitle}
                              placeholder="例如：午餐、購物"
                              onChangeText={(text) =>
                                patchPendingStopEdit(row.stopId, { title: text })
                              }
                              onEndEditing={(event) => {
                                onSetTitle(row.stopId, event.nativeEvent.text);
                                clearPendingStopField(row.stopId, 'title');
                              }}
                            />
                            <FieldLabel>區域（選填）</FieldLabel>
                            <FieldInput
                              key={`area-${row.stopId}`}
                              defaultValue={stopArea}
                              placeholder="例如：狸小路周邊"
                              onChangeText={(text) =>
                                patchPendingStopEdit(row.stopId, { areaLabel: text })
                              }
                              onEndEditing={(event) => {
                                onSetAreaLabel(row.stopId, event.nativeEvent.text);
                                clearPendingStopField(row.stopId, 'areaLabel');
                              }}
                            />
                          </>
                        ) : null}
                        <FieldLabel>停留分鐘</FieldLabel>
                        <NumberPadField
                          key={`dwell-${row.stopId}`}
                          defaultValue={String(stopDwell)}
                          onChangeText={(text) =>
                            patchPendingStopEdit(row.stopId, { dwellText: text })
                          }
                          onEndEditing={(event) => {
                            const value = Number.parseInt(event.nativeEvent.text, 10);
                            if (Number.isFinite(value)) {
                              onSetDwell(row.stopId, value);
                            }
                            clearPendingStopField(row.stopId, 'dwellText');
                          }}
                        />
                        {stopShopping.length > 0 ? (
                          <View style={styles.shoppingBlock}>
                            {stopShopping.map((item) => (
                              <Text
                                key={item.id}
                                style={[
                                  styles.shoppingLine,
                                  item.done ? styles.shoppingLineDone : null,
                                ]}
                              >
                                購物：{formatShoppingItemInline(item)}
                              </Text>
                            ))}
                          </View>
                        ) : null}
                        <FieldLabel>備註</FieldLabel>
                        <FieldInput
                          key={`notes-${row.stopId}`}
                          defaultValue={stopNotes}
                          placeholder="重點、注意事項…"
                          multiline
                          numberOfLines={3}
                          textAlignVertical="top"
                          style={styles.notesInput}
                          onChangeText={(text) =>
                            patchPendingStopEdit(row.stopId, { notes: text })
                          }
                          onEndEditing={(event) => {
                            onSetNotes(row.stopId, event.nativeEvent.text);
                            clearPendingStopField(row.stopId, 'notes');
                          }}
                        />
                        <DateTimeField
                          label="離開時間"
                          mode="time"
                          clearable
                          value={departureLabel}
                          onChange={(timeHm) => onSetDeparture(row.stopId, timeHm)}
                        />
                        <Hint>調整離開時間後，後面景點的抵達／離開會跟著移動。</Hint>
                      </View>
                    </View>
                  </StopSwipeToDelete>
                </View>
              );
            }

            if (row.isLodgingBridge || row.isTimeBlockGap) {
              return (
                <View
                  key={`leg-${row.legIndex}-${row.fromStopId}-${row.toStopId}`}
                  style={styles.legRow}
                >
                  <Text style={styles.legPipe}>｜</Text>
                  <Text style={styles.legMuted}>{row.durationLabel}</Text>
                </View>
              );
            }

            const originLabel = row.origin?.label ?? '？';
            const destinationLabel = row.destination?.label ?? '？';

            return (
              <View
                key={`leg-${row.legIndex}-${row.fromStopId}-${row.toStopId}`}
                style={styles.legBlock}
              >
                <View style={styles.modeRow}>
                  {LEG_TRAVEL_MODES.map((mode) => {
                    const selected = row.travelMode === mode.id;
                    return (
                      <Pressable
                        key={mode.id}
                        accessibilityRole="button"
                        accessibilityState={{ selected }}
                        onPress={() => onSetLegTravelMode(row.legIndex, mode.id)}
                        style={[styles.modeChip, selected ? styles.modeChipSelected : null]}
                      >
                        <Text
                          style={[styles.modeChipLabel, selected ? styles.modeChipLabelSelected : null]}
                        >
                          {mode.label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                <Pressable
                  accessibilityRole="button"
                  accessibilityLabel={`開啟地圖：${originLabel}到${destinationLabel}`}
                  onPress={() => {
                    if (!row.origin || !row.destination) return;
                    void openGoogleMapsLeg(row.origin, row.destination, row.travelMode, {
                      avoidTolls: day.avoidTolls,
                    });
                  }}
                  style={styles.legRow}
                >
                  <Text style={styles.legPipe}>｜</Text>
                  <Text style={styles.legLabel}>
                    {row.durationLabel
                      ? `${legTravelModeLabel(row.travelMode)} ${originLabel} → ${destinationLabel} · 預計 ${row.durationLabel}（開啟地圖）`
                      : `${legTravelModeLabel(row.travelMode)} ${originLabel} → ${destinationLabel} · 預計 —（先重新取得路段時間）`}
                  </Text>
                </Pressable>
              </View>
            );
          })}
          </View>
        )}
        </View>

        <View style={styles.refreshRow}>
          {legsLoading ? <ActivityIndicator color={colors.blue} /> : null}
          <SecondaryButton
            label={legsLoading ? '計算中…' : '重新取得路段時間'}
            onPress={() => onRefreshLegs(true)}
          />
        </View>
        {legErrors.map((error) => (
          <Text key={error} style={styles.error}>
            {error}
          </Text>
        ))}
      </Card>
      </View>

      <StopTransferDayModal
        visible={transferPrompt != null}
        mode={transferPrompt?.mode ?? 'move'}
        stopLabel={transferPrompt?.label ?? ''}
        days={trip.days}
        currentDayId={day.id}
        onClose={() => setTransferPrompt(null)}
        onSelectPending={
          transferPrompt?.allowPending
            ? () => {
                if (!transferPrompt) return;
                const { stopId, mode } = transferPrompt;
                setTransferPrompt(null);
                onTransferStopToPending(stopId, mode);
              }
            : undefined
        }
        hintOverride={
          transferPrompt && !transferPrompt.allowPending
            ? transferPrompt.mode === 'move'
              ? '選擇要移到哪一天（區域時段無法移到「？ 備用地點」）。'
              : '選擇要複製到哪一天（區域時段無法複製到「？ 備用地點」）。'
            : undefined
        }
        onSelectDay={(toDayId) => {
          if (!transferPrompt) return;
          const { stopId, mode } = transferPrompt;
          setTransferPrompt(null);
          onTransferStop(stopId, toDayId, mode);
        }}
      />
    </Screen>
  );
}

const styles = StyleSheet.create({
  doneButton: {
    minWidth: 56,
    paddingVertical: 8,
    paddingHorizontal: 8,
    alignItems: 'flex-end',
  },
  doneButtonLabel: {
    color: colors.blue,
    fontSize: fonts.body,
    fontWeight: '600',
  },
  timelineHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    flexWrap: 'wrap',
  },
  timelineHeaderTitle: {
    flex: 1,
  },
  blockTitle: {
    fontSize: fonts.section,
    fontWeight: '700',
    color: colors.ink,
  },
  timelineFrame: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: colors.surface,
  },
  timelineStack: {
    position: 'relative',
  },
  addModeRow: {
    flexDirection: 'row',
    gap: 8,
    marginBottom: 10,
  },
  addModeChip: {
    paddingVertical: 8,
    paddingHorizontal: 14,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  addModeChipSelected: {
    borderColor: colors.blue,
    backgroundColor: colors.surface,
  },
  addModeChipLabel: {
    fontSize: fonts.body,
    fontWeight: '600',
    color: colors.textMuted,
  },
  addModeChipLabelSelected: {
    color: colors.blue,
  },
  stopCard: {
    backgroundColor: colors.surface,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 4,
    marginVertical: 2,
  },
  timeBlockCard: {
    borderStyle: 'dashed',
    borderColor: colors.textMuted,
  },
  stopRow: {
    flexDirection: 'row',
    gap: 10,
    paddingVertical: 8,
  },
  timeCol: {
    width: 52,
    gap: 2,
  },
  time: {
    width: 52,
    fontSize: fonts.body,
    fontWeight: '700',
    color: colors.ink,
  },
  timeDepart: {
    width: 52,
    fontSize: fonts.caption,
    fontWeight: '600',
    color: colors.textMuted,
  },
  stopBody: {
    flex: 1,
    gap: 6,
  },
  shoppingBlock: {
    marginTop: 6,
    marginBottom: 4,
    gap: 2,
  },
  shoppingLine: {
    fontSize: fonts.caption,
    fontWeight: '700',
    color: colors.amber,
  },
  shoppingLineDone: {
    textDecorationLine: 'line-through',
    color: colors.textMuted,
    fontWeight: '600',
  },
  notesInput: {
    minHeight: 72,
    paddingTop: 10,
  },
  stopHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 6,
  },
  stopLabel: {
    fontSize: fonts.body,
    fontWeight: '700',
    color: colors.ink,
  },
  stopLabelFlex: {
    flex: 1,
  },
  lodgingHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  lodgingLabel: {
    flex: 1,
  },
  addStopButton: {
    minWidth: 36,
    minHeight: 36,
    borderRadius: 18,
    borderWidth: 1,
    borderColor: colors.blue,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  addStopLabel: {
    color: colors.blue,
    fontSize: fonts.section,
    fontWeight: '700',
    lineHeight: 22,
  },
  meta: {
    fontSize: fonts.caption,
    color: colors.textMuted,
  },
  legBlock: {
    gap: 6,
    paddingVertical: 4,
  },
  modeRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    paddingLeft: 8,
  },
  modeChip: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
    backgroundColor: colors.surface,
  },
  modeChipSelected: {
    borderColor: colors.blue,
    backgroundColor: colors.card,
  },
  modeChipLabel: {
    fontSize: fonts.caption,
    color: colors.textMuted,
    fontWeight: '600',
  },
  modeChipLabelSelected: {
    color: colors.blue,
    fontWeight: '700',
  },
  legRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 6,
    paddingLeft: 8,
  },
  legPipe: {
    color: colors.muted,
    fontSize: fonts.body,
  },
  legLabel: {
    flex: 1,
    color: colors.blue,
    fontWeight: '700',
    fontSize: fonts.caption,
  },
  legMuted: {
    flex: 1,
    color: colors.textMuted,
    fontWeight: '600',
    fontSize: fonts.caption,
  },
  refreshRow: {
    gap: 10,
    marginTop: 8,
  },
  error: {
    color: colors.red,
    fontSize: fonts.caption,
  },
});
