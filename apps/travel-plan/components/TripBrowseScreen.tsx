import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ComponentRef,
  type MutableRefObject,
} from 'react';
import {
  Alert,
  AppState,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
  type LayoutChangeEvent,
} from 'react-native';
import * as Location from 'expo-location';

import type {
  PreTripChecklist,
  PreTripChecklistItem,
  PreTripChecklistSectionId,
} from '../types/preTripChecklist';
import {
  attachmentSlotLabel,
  flightSlotMatches,
  type TripSharedDocument,
} from '../types/tripSharedDocuments';
import type { CarRental, FlightInfo, TransferToAirport, Trip } from '../types/trip';
import { colors, fonts } from '../theme';
import {
  formatDisplayDate,
  formatDisplayDateTime,
  formatDisplayDateTimeInZone,
  formatHm,
  parseIsoDate,
  toDateOnlyString,
} from '../utils/formatTime';
import { useAdaptiveLayout } from '../hooks/useAdaptiveLayout';
import {
  buildDayOsmAnchors,
  buildDayOsmPlaces,
  buildDayOsmRoute,
  stopMapNumber,
} from '../utils/dayOsmMap';
import { legTravelModeLabel } from '../utils/legTravelMode';
import { colorForDayAssignment, MAP_ANCHOR_COLOR } from '../utils/mapDayColors';
import { openGoogleMapsLeg } from '../utils/maps';
import { openLocalFile, shareLocalFile } from '../utils/openLocalFile';
import { pickPrivateDocumentFile } from '../utils/pickMediaFile';
import {
  attachFileToChecklistItem,
  clearChecklistItemAttachment,
  countChecklistProgress,
  resolveChecklistAttachmentUri,
} from '../utils/preTripChecklistStorage';
import {
  deletePrivateStoredFile,
  resolvePassportPrivateFile,
  stagePickedPrivateFile,
} from '../utils/privateDocumentsStorage';
import { isTransferFilled, transferModeLabel, transferSummary } from '../utils/transferMode';
import {
  buildDayTimeline,
  formatStopDepartureLabel,
  formatStopTimeLabel,
} from '../utils/timeline';
import {
  deleteTripSharedDocument,
  listTripSharedDocuments,
  resolveTripSharedDocumentUri,
  updateTripSharedDocumentSlot,
} from '../utils/tripSharedDocumentsStorage';
import {
  formatTripApiUsageLine,
  formatUsd,
  loadTripApiUsageSummary,
  type TripApiUsageSummary,
} from '../utils/tripApiUsageStorage';
import {
  countShoppingListProgress,
  formatEstimatedAmount,
  formatEstimatedAmountDisplay,
  formatShoppingItemInline,
  parseEstimatedAmountInput,
  shoppingItemsForPlace,
  shoppingPlaceRefForStop,
  sumShoppingListActual,
  sumShoppingListEstimated,
} from '../utils/shoppingList';
import {
  collectJourneyPlaces,
  dayIndexForDate,
  formatJourneyDistance,
  journeyPhaseHint,
  matchNearestJourneyPlace,
  shouldFocusPreTripChecklist,
  shouldTrackJourneyGps,
} from '../utils/tripJourney';
import { AttachmentCaptionModal } from './AttachmentCaptionModal';
import { LocalFilePreviewModal } from './LocalFilePreviewModal';
import { Text } from './typography';
import { MapRefBadge } from './MapRefBadge';
import { OsmPlacesMap } from './OsmPlacesMap';
import { TripPlacesOverviewMap } from './TripPlacesOverviewMap';
import {
  Card,
  FieldInput,
  Hint,
  NUMBER_PAD_ACCESSORY_ID,
  NumberPadDoneAccessory,
  Screen,
  SecondaryButton,
} from './ui';

function sharedDocTypeLabel(doc: TripSharedDocument): string {
  if (doc.slot.kind === 'flightBoth') return '來回共用';
  const mime = doc.mimeType?.toLowerCase() ?? '';
  if (mime.includes('pdf')) return 'PDF';
  if (mime.startsWith('image/')) return '圖檔';
  if (mime.startsWith('text/')) return '文字';
  return '檔案';
}

type TripBrowseScreenProps = {
  trip: Trip;
  onBack: () => void;
  onEdit: () => void;
  /** Open the day itinerary editor for one day. */
  onEditDay: (dayId: string) => void;
  onToggleChecklistItem: (sectionId: PreTripChecklistSectionId, itemId: string) => void;
  onUpdateChecklist: (checklist: PreTripChecklist) => void;
  onToggleShoppingItem: (itemId: string) => void;
  onSetShoppingActualAmount: (itemId: string, actualAmount: number | null) => void;
  onSetJourneyActive: (active: boolean) => void;
  /** Bump after share-inbox save so attachments reload even if still on this trip. */
  sharedDocsRevision?: number;
};

function formatWhen(iso: string | null | undefined): string | null {
  if (!parseIsoDate(iso)) return null;
  return formatDisplayDateTime(iso);
}

function formatFlightWhen(
  iso: string | null | undefined,
  timeZone?: string | null,
): string | null {
  if (!parseIsoDate(iso)) return null;
  return formatDisplayDateTimeInZone(iso, timeZone);
}

function DetailLine({ label, value }: { label: string; value?: string | null }) {
  if (!value?.trim()) return null;
  return (
    <Text style={styles.detailLine}>
      <Text style={styles.detailLabel}>{label}　</Text>
      {value.trim()}
    </Text>
  );
}

function SharedDocActions({
  docs,
  onOpen,
  onDelete,
  onLinkBoth,
}: {
  docs: TripSharedDocument[];
  onOpen: (doc: TripSharedDocument) => void;
  onDelete: (doc: TripSharedDocument) => void;
  onLinkBoth?: (doc: TripSharedDocument) => void;
}) {
  if (docs.length === 0) return null;
  return (
    <View style={styles.sharedInlineList}>
      {docs.map((doc) => (
        <View key={doc.id} style={styles.sharedRow}>
          <View style={styles.sharedTextWrap}>
            <Text style={styles.sharedTitle}>{doc.title}</Text>
            <Text style={styles.sharedMeta}>{sharedDocTypeLabel(doc)}</Text>
          </View>
          <Pressable
            accessibilityRole="button"
            onPress={() => onOpen(doc)}
            style={styles.checklistAction}
          >
            <Text style={styles.checklistActionLabel}>開啟</Text>
          </Pressable>
          {onLinkBoth && doc.slot.kind === 'flightOutbound' ? (
            <Pressable
              accessibilityRole="button"
              onPress={() => onLinkBoth(doc)}
              style={styles.checklistAction}
            >
              <Text style={styles.checklistActionLabel}>連到回程</Text>
            </Pressable>
          ) : null}
          <Pressable
            accessibilityRole="button"
            onPress={() => onDelete(doc)}
            style={styles.checklistAction}
          >
            <Text style={styles.checklistActionDanger}>刪除</Text>
          </Pressable>
        </View>
      ))}
    </View>
  );
}

function FlightBlock({
  flight,
  empty,
  attachments,
  onOpenAttachment,
  onDeleteAttachment,
  onLinkBoth,
}: {
  flight: FlightInfo;
  empty: string;
  attachments: TripSharedDocument[];
  onOpenAttachment: (doc: TripSharedDocument) => void;
  onDeleteAttachment: (doc: TripSharedDocument) => void;
  onLinkBoth?: (doc: TripSharedDocument) => void;
}) {
  const route =
    flight.departureAirportCode || flight.arrivalAirportCode
      ? `${flight.departureAirportLabel || flight.departureAirportCode || '—'} → ${flight.arrivalAirportLabel || flight.arrivalAirportCode || '—'}`
      : null;
  const hasContent = Boolean(
    flight.flightNumber ||
      flight.departureAt ||
      flight.arrivalAt ||
      flight.departureAirportCode ||
      flight.arrivalAirportCode,
  );

  if (!hasContent && attachments.length === 0) {
    return <Hint>{empty}</Hint>;
  }

  return (
    <View style={styles.blockBody}>
      {hasContent ? (
        <>
          <DetailLine label="航班" value={flight.flightNumber} />
          <DetailLine label="航線" value={route} />
          <DetailLine
            label="起飛"
            value={formatFlightWhen(flight.departureAt, flight.departureTimeZone)}
          />
          <DetailLine
            label="抵達"
            value={formatFlightWhen(flight.arrivalAt, flight.arrivalTimeZone)}
          />
          <DetailLine
            label="報到"
            value={formatFlightWhen(flight.checkInAt, flight.departureTimeZone)}
          />
          <DetailLine
            label="出發提醒"
            value={
              flight.reminderEnabled
                ? formatWhen(flight.remindDepartAt) ?? '已啟用'
                : flight.remindDepartAt
                  ? `${formatWhen(flight.remindDepartAt)}（未啟用）`
                  : null
            }
          />
        </>
      ) : (
        <Hint>{empty}</Hint>
      )}
      <SharedDocActions
        docs={attachments}
        onOpen={onOpenAttachment}
        onDelete={onDeleteAttachment}
        onLinkBoth={onLinkBoth}
      />
    </View>
  );
}

function TransferBlock({
  transfer,
  empty,
}: {
  transfer: TransferToAirport;
  empty: string;
}) {
  if (!isTransferFilled(transfer)) {
    return <Hint>{empty}</Hint>;
  }

  return (
    <View style={styles.blockBody}>
      <DetailLine label="方式" value={transferModeLabel(transfer.mode)} />
      <DetailLine label="時間" value={formatWhen(transfer.scheduledAt)} />
      <DetailLine label="出發" value={transfer.pickup?.label} />
      <DetailLine label="到達" value={transfer.dropoff?.label} />
      {transfer.mode === 'rideshare' ? (
        <>
          <DetailLine label="業者" value={transfer.company} />
          <DetailLine label="聯絡" value={transfer.phoneOrUrl} />
          <DetailLine label="訂單" value={transfer.contactOrOrderId} />
        </>
      ) : null}
      {transfer.mode === 'self_drive' ? (
        <>
          <DetailLine label="停車" value={transfer.parkingPlace?.label} />
          <DetailLine label="預約" value={transfer.parkingReservation} />
        </>
      ) : null}
      {transfer.mode === 'friend' ? (
        <>
          <DetailLine label="姓名" value={transfer.friendName} />
          <DetailLine label="電話" value={transfer.friendPhone} />
        </>
      ) : null}
      <DetailLine label="備註" value={transfer.notes} />
      {!transfer.pickup && !transfer.dropoff && !transfer.notes ? (
        <Text style={styles.muted}>{transferSummary(transfer)}</Text>
      ) : null}
    </View>
  );
}

function RentalBlock({
  rental,
  attachments,
  onOpenAttachment,
  onDeleteAttachment,
}: {
  rental: CarRental;
  attachments: TripSharedDocument[];
  onOpenAttachment: (doc: TripSharedDocument) => void;
  onDeleteAttachment: (doc: TripSharedDocument) => void;
}) {
  const isDrive = rental.itineraryTravelMode === 'drive';
  const hasContent = Boolean(
    rental.company ||
      rental.branch ||
      rental.pickupAt ||
      rental.pickupPlace ||
      rental.returnAt ||
      rental.returnBranch ||
      rental.orderNumber ||
      rental.notes,
  );
  if (!hasContent && attachments.length === 0 && isDrive) {
    return <Hint>尚未填寫租車資料</Hint>;
  }

  return (
    <View style={styles.blockBody}>
      <DetailLine
        label="移動方式"
        value={isDrive ? '租車（每日行程預設開車）' : '大眾交通（全程預設大眾交通）'}
      />
      {isDrive && hasContent ? (
        <>
          <DetailLine label="公司" value={rental.company} />
          <DetailLine
            label="取車點"
            value={rental.branch || rental.pickupPlace?.label}
          />
          <DetailLine label="取車時間" value={formatWhen(rental.pickupAt)} />
          <DetailLine label="還車點" value={rental.returnBranch} />
          <DetailLine label="還車時間" value={formatWhen(rental.returnAt)} />
          <DetailLine label="訂單" value={rental.orderNumber} />
          <DetailLine
            label="訂車人"
            value={[rental.orderName, rental.orderPhone].filter(Boolean).join(' · ')}
          />
          <DetailLine label="網址" value={rental.url} />
          <DetailLine label="備註" value={rental.notes} />
        </>
      ) : null}
      {!isDrive && rental.notes ? <DetailLine label="備註" value={rental.notes} /> : null}
      {isDrive && !hasContent ? <Hint>尚未填寫租車資料</Hint> : null}
      <SharedDocActions
        docs={attachments}
        onOpen={onOpenAttachment}
        onDelete={onDeleteAttachment}
      />
    </View>
  );
}

function PlaceShoppingLines({
  items,
}: {
  items: ReturnType<typeof shoppingItemsForPlace>;
}) {
  if (items.length === 0) return null;
  return (
    <View style={styles.placeShoppingBlock}>
      {items.map((item) => (
        <Text
          key={item.id}
          style={[
            styles.placeShoppingLine,
            item.done ? styles.placeShoppingLineDone : null,
          ]}
        >
          購物：{formatShoppingItemInline(item)}
        </Text>
      ))}
    </View>
  );
}

function DayBrowseBlock({
  trip,
  dayIndex,
  showDivider,
  lodgingAttachments,
  onOpenAttachment,
  onDeleteAttachment,
  onEditDay,
  activeJourneyKey,
  daysCardYRef,
  onRegisterAnchor,
}: {
  trip: Trip;
  dayIndex: number;
  showDivider: boolean;
  lodgingAttachments: TripSharedDocument[];
  onOpenAttachment: (doc: TripSharedDocument) => void;
  onDeleteAttachment: (doc: TripSharedDocument) => void;
  onEditDay: (dayId: string) => void;
  activeJourneyKey: string | null;
  daysCardYRef: MutableRefObject<number>;
  onRegisterAnchor: (key: string, y: number) => void;
}) {
  const day = trip.days[dayIndex];
  const dayBlockYRef = useRef(0);
  const [selectedPlaceIndex, setSelectedPlaceIndex] = useState<number | null>(null);
  const { dayMapHeight } = useAdaptiveLayout();
  const timeline = useMemo(
    () => (day ? buildDayTimeline(trip, day.id) : []),
    [day, trip],
  );

  const mapPlaces = useMemo(
    () => (day ? buildDayOsmPlaces(day, dayIndex) : []),
    [day, dayIndex],
  );

  const mapAnchors = useMemo(
    () => (day ? buildDayOsmAnchors(trip, dayIndex) : []),
    [day, dayIndex, trip],
  );

  const mapRoutes = useMemo(() => {
    if (!day) return [];
    const route = buildDayOsmRoute(trip, dayIndex);
    return route ? [route] : [];
  }, [day, dayIndex, trip]);

  if (!day) return null;

  const dayColor = colorForDayAssignment(dayIndex);
  const showMap = mapPlaces.length > 0 || mapAnchors.length > 0;

  const registerStopAnchor = (key: string, yInDay: number) => {
    onRegisterAnchor(key, daysCardYRef.current + dayBlockYRef.current + yInDay);
  };

  return (
    <View
      style={[styles.dayBlock, showDivider ? styles.dayBlockDivider : null]}
      onLayout={(event) => {
        dayBlockYRef.current = event.nativeEvent.layout.y;
      }}
    >
      <View style={styles.dayHeaderRow}>
        <Text style={styles.dayTitle}>
          <Text style={[styles.dayTitleDay, { color: dayColor }]}>Day {dayIndex + 1}</Text>
          <Text style={styles.dayTitleDate}> · {formatDisplayDate(day.date)}</Text>
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`編輯 Day ${dayIndex + 1} 行程`}
          onPress={() => onEditDay(day.id)}
          style={styles.dayEditButton}
        >
          <Text style={styles.dayEditButtonLabel}>編輯</Text>
        </Pressable>
      </View>
      {showMap ? (
        <View style={styles.dayMapWrap}>
          <OsmPlacesMap
            places={mapPlaces}
            anchors={mapAnchors}
            routes={mapRoutes}
            selectedPlaceIndex={selectedPlaceIndex}
            onSelectPlaceIndex={setSelectedPlaceIndex}
            height={dayMapHeight}
            routeDayIndex={dayIndex}
          />
        </View>
      ) : null}
      {day.avoidTolls ? <Text style={styles.muted}>排除收費道路</Text> : null}
      {lodgingAttachments.length > 0 ? (
        <View style={styles.lodgingAttachBlock}>
          <Text style={styles.sharedMeta}>
            住宿訂單
            {day.lodgingPlace?.label ? ` · ${day.lodgingPlace.label}` : ''}
          </Text>
          <SharedDocActions
            docs={lodgingAttachments}
            onOpen={onOpenAttachment}
            onDelete={onDeleteAttachment}
          />
        </View>
      ) : null}
      <View style={styles.timelineFrame}>
        {timeline.length === 0 ? (
          <Hint>尚未加入景點／住宿</Hint>
        ) : (
          timeline.map((row) => {
            if (row.kind === 'stop') {
              const suffix = row.isDayStart
                ? '（出發）'
                : row.isAirport
                  ? '（航站）'
                  : row.isLodging
                    ? '（住宿）'
                    : row.isTimeBlock
                      ? '（時段）'
                      : '';
              const departureLabel = formatStopDepartureLabel(row);
              const meta = row.isAirport
                ? row.suggestedCheckInAt
                  ? `應報到 ${formatHm(row.suggestedCheckInAt)}`
                  : '預計到達'
                : row.isDayStart
                  ? dayIndex === 0
                    ? '取車出發 · 無停留'
                    : '前一天住宿 · 無停留'
                  : row.isLodging
                    ? row.dwellLabel
                    : [
                        row.isTimeBlock ? '區域時段 · 無固定地點' : null,
                        `抵達 ${formatStopTimeLabel(row)}`,
                        departureLabel ? `離開 ${departureLabel}` : null,
                        `停留 ${row.dwellLabel}`,
                      ]
                        .filter(Boolean)
                        .join(' · ');
              const stopRecord =
                !row.isDayStart && !row.isLodging && !row.isAirport
                  ? day.stops.find((stop) => stop.id === row.stopId)
                  : null;
              const stopNotes = stopRecord?.notes?.trim() || '';
              const placeForShopping = row.isLodging
                ? day.lodgingPlace
                : shoppingPlaceRefForStop(stopRecord);
              const placeShopping = shoppingItemsForPlace(
                trip.shoppingList ?? [],
                placeForShopping,
              );
              const mapNumber =
                !row.isDayStart && !row.isLodging && !row.isAirport && !row.isTimeBlock
                  ? stopMapNumber(day, row.stopId)
                  : null;
              const anchorBadge = row.isDayStart
                ? '出'
                : row.isAirport
                  ? '航'
                  : row.isLodging
                    ? '宿'
                    : row.isTimeBlock
                      ? '時'
                      : null;
              const journeyKey = row.isLodging
                ? `lodging:${day.id}`
                : stopRecord
                  ? `stop:${day.id}:${stopRecord.id}`
                  : null;
              const isJourneyActive =
                journeyKey != null && journeyKey === activeJourneyKey;
              return (
                <View
                  key={`stop-${row.stopId}`}
                  style={[
                    styles.stopRow,
                    isJourneyActive ? styles.stopRowJourneyActive : null,
                  ]}
                  onLayout={(event: LayoutChangeEvent) => {
                    if (!journeyKey) return;
                    registerStopAnchor(journeyKey, event.nativeEvent.layout.y);
                  }}
                >
                  <View style={styles.timeCol}>
                    <Text style={styles.time}>{formatStopTimeLabel(row)}</Text>
                    {departureLabel && !row.isDayStart && !row.isLodging && !row.isAirport ? (
                      <Text style={styles.timeDepart}>{departureLabel}</Text>
                    ) : null}
                  </View>
                  <View style={styles.stopBody}>
                    <View style={styles.stopLabelRow}>
                      {mapNumber != null ? (
                        <MapRefBadge label={String(mapNumber)} color={dayColor} />
                      ) : null}
                      {anchorBadge ? (
                        <MapRefBadge label={anchorBadge} color={MAP_ANCHOR_COLOR} />
                      ) : null}
                      <Text style={styles.stopLabel}>
                        {row.label}
                        {suffix}
                      </Text>
                    </View>
                    {isJourneyActive ? (
                      <Text style={styles.journeyHereLabel}>目前位置附近</Text>
                    ) : null}
                    <Text style={styles.muted}>{meta}</Text>
                    {stopNotes ? <Text style={styles.stopNotes}>{stopNotes}</Text> : null}
                    <PlaceShoppingLines items={placeShopping} />
                  </View>
                </View>
              );
            }

            if (row.isLodgingBridge || row.isTimeBlockGap) {
              return (
                <View key={`leg-${row.fromStopId}-${row.toStopId}`} style={styles.legRow}>
                  <Text style={styles.legPipe}>｜</Text>
                  <Text style={styles.muted}>{row.durationLabel}</Text>
                </View>
              );
            }

            const originLabel = row.origin?.label ?? '？';
            const destinationLabel = row.destination?.label ?? '？';

            return (
              <Pressable
                key={`leg-${row.legIndex}-${row.fromStopId}-${row.toStopId}`}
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
                    : `${legTravelModeLabel(row.travelMode)} ${originLabel} → ${destinationLabel} · 預計 —`}
                </Text>
              </Pressable>
            );
          })
        )}
      </View>
    </View>
  );
}

export function TripBrowseScreen({
  trip,
  onBack,
  onEdit,
  onEditDay,
  onToggleChecklistItem,
  onUpdateChecklist,
  onToggleShoppingItem,
  onSetShoppingActualAmount,
  onSetJourneyActive,
  sharedDocsRevision = 0,
}: TripBrowseScreenProps) {
  const dateRange =
    trip.startDate && trip.endDate
      ? `${trip.startDate} ～ ${trip.endDate}`
      : trip.startDate || trip.endDate || null;
  const checklistProgress = countChecklistProgress(trip.preTripChecklist);
  const shoppingList = trip.shoppingList ?? [];
  const shoppingProgress = countShoppingListProgress(shoppingList);
  const shoppingEstimateTotal = sumShoppingListEstimated(shoppingList);
  const shoppingActualTotal = sumShoppingListActual(shoppingList);
  const today = toDateOnlyString(new Date());
  const focusChecklist = shouldFocusPreTripChecklist(trip, today);
  const trackGps = shouldTrackJourneyGps(trip, today);
  const [viewerUri, setViewerUri] = useState<string | null>(null);
  const [viewerTitle, setViewerTitle] = useState('檔案預覽');
  const [sharedDocs, setSharedDocs] = useState<TripSharedDocument[]>([]);
  const [apiUsage, setApiUsage] = useState<TripApiUsageSummary | null>(null);
  const [visaCaptionPrompt, setVisaCaptionPrompt] = useState<{
    sectionId: PreTripChecklistSectionId;
    itemId: string;
    asset: { uri: string; mimeType?: string | null; name?: string | null };
    stagedFileName: string;
  } | null>(null);
  const [activeJourneyKey, setActiveJourneyKey] = useState<string | null>(null);
  const [journeyStatus, setJourneyStatus] = useState<string | null>(null);
  const [locationBusy, setLocationBusy] = useState(false);
  const scrollRef = useRef<ComponentRef<typeof ScrollView>>(null);
  const anchorsRef = useRef<Record<string, number>>({});
  const daysCardYRef = useRef(0);
  const lastScrolledKeyRef = useRef<string | null>(null);

  const registerAnchor = useCallback((key: string, y: number) => {
    anchorsRef.current[key] = y;
  }, []);

  const scrollToAnchor = useCallback((key: string) => {
    const y = anchorsRef.current[key];
    if (y == null || !scrollRef.current) return;
    scrollRef.current.scrollTo({ y: Math.max(0, y - 16), animated: true });
    lastScrolledKeyRef.current = key;
  }, []);

  const refreshSharedDocs = useCallback(() => {
    void listTripSharedDocuments(trip.id).then(setSharedDocs);
  }, [trip.id]);

  const refreshApiUsage = useCallback(() => {
    void loadTripApiUsageSummary(trip.id).then(setApiUsage);
  }, [trip.id]);

  useEffect(() => {
    refreshSharedDocs();
  }, [refreshSharedDocs, sharedDocsRevision]);

  useEffect(() => {
    refreshApiUsage();
  }, [refreshApiUsage, trip.updatedAt]);

  useEffect(() => {
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') {
        refreshSharedDocs();
        refreshApiUsage();
      }
    });
    return () => sub.remove();
  }, [refreshSharedDocs, refreshApiUsage]);

  // Prep phase: scroll to pre-trip checklist once when journey starts / returns to browse.
  useEffect(() => {
    if (!trip.journeyActive || !focusChecklist) return;
    const timer = setTimeout(() => {
      scrollToAnchor('checklist');
    }, 350);
    return () => clearTimeout(timer);
  }, [focusChecklist, scrollToAnchor, trip.id, trip.journeyActive]);

  const journeyPlaces = useMemo(() => collectJourneyPlaces(trip), [trip]);
  const preferDayIndex = useMemo(() => dayIndexForDate(trip, today), [today, trip]);

  // During trip: watch GPS and jump to nearest itinerary place.
  useEffect(() => {
    if (!trip.journeyActive || !trackGps) {
      setActiveJourneyKey(null);
      if (!trip.journeyActive) setJourneyStatus(null);
      return;
    }

    let cancelled = false;
    let subscription: Location.LocationSubscription | null = null;

    const applyCoords = (coords: { latitude: number; longitude: number }) => {
      if (cancelled) return;
      const match = matchNearestJourneyPlace(journeyPlaces, coords, {
        preferDayIndex,
      });
      if (!match) {
        setJourneyStatus('定位中…尚未接近行程景點（約 250 m 內）');
        return;
      }
      setActiveJourneyKey(match.target.key);
      setJourneyStatus(
        `${match.target.label} · ${formatJourneyDistance(match.distanceKm)}`,
      );
      if (lastScrolledKeyRef.current !== match.target.key) {
        scrollToAnchor(match.target.key);
      }
    };

    void (async () => {
      setLocationBusy(true);
      try {
        const permission = await Location.requestForegroundPermissionsAsync();
        if (cancelled) return;
        if (permission.status !== Location.PermissionStatus.GRANTED) {
          setJourneyStatus('未授權定位，無法對應景點。請到系統設定開啟位置權限。');
          return;
        }
        const current = await Location.getCurrentPositionAsync({
          accuracy: Location.Accuracy.Balanced,
        });
        if (!cancelled) {
          applyCoords(current.coords);
        }
        subscription = await Location.watchPositionAsync(
          {
            accuracy: Location.Accuracy.Balanced,
            distanceInterval: 40,
            timeInterval: 12_000,
          },
          (position) => applyCoords(position.coords),
        );
      } catch (error) {
        if (!cancelled) {
          const message = error instanceof Error ? error.message : '定位失敗';
          setJourneyStatus(message);
        }
      } finally {
        if (!cancelled) setLocationBusy(false);
      }
    })();

    return () => {
      cancelled = true;
      subscription?.remove();
    };
  }, [
    journeyPlaces,
    preferDayIndex,
    scrollToAnchor,
    trackGps,
    trip.journeyActive,
  ]);

  const handleToggleJourney = (active: boolean) => {
    if (!active) {
      onSetJourneyActive(false);
      setActiveJourneyKey(null);
      setJourneyStatus(null);
      lastScrolledKeyRef.current = null;
      return;
    }
    Alert.alert(
      '開始行程',
      '出發當天及之前會自動帶到行前檢查表；旅途期間會依定位對應行程景點。可隨時關閉。',
      [
        { text: '取消', style: 'cancel' },
        {
          text: '開始',
          onPress: () => {
            lastScrolledKeyRef.current = null;
            onSetJourneyActive(true);
          },
        },
      ],
    );
  };

  const outboundDocs = sharedDocs.filter((doc) =>
    flightSlotMatches(doc.slot, 'outbound'),
  );
  const returnDocs = sharedDocs.filter((doc) => flightSlotMatches(doc.slot, 'return'));
  const rentalDocs = sharedDocs.filter((doc) => doc.slot.kind === 'carRental');
  const generalDocs = sharedDocs.filter((doc) => doc.slot.kind === 'general');

  const handleOpenSharedDoc = (doc: TripSharedDocument) => {
    void (async () => {
      try {
        const uri = await resolveTripSharedDocumentUri(doc.storedFileName);
        if (!uri) {
          Alert.alert('找不到檔案', '附件可能已被刪除');
          return;
        }
        if (doc.mimeType?.startsWith('text/') && doc.previewText) {
          Alert.alert(doc.title, doc.previewText.slice(0, 1500));
          return;
        }
        await openLocalFile(uri, {
          mimeType: doc.mimeType,
          fileName: doc.originalName ?? doc.storedFileName,
          onBrowseImage: (imageUri) => {
            setViewerTitle(doc.title);
            setViewerUri(imageUri);
          },
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : '無法開啟';
        Alert.alert('無法開啟', message);
      }
    })();
  };

  const handleDeleteSharedDoc = (doc: TripSharedDocument) => {
    Alert.alert('刪除附件', `確定刪除「${doc.title}」？`, [
      { text: '取消', style: 'cancel' },
      {
        text: '刪除',
        style: 'destructive',
        onPress: () => {
          void deleteTripSharedDocument(doc.id).then(refreshSharedDocs);
        },
      },
    ]);
  };

  const handleLinkFlightBoth = (doc: TripSharedDocument) => {
    Alert.alert(
      '連到回程',
      '將這份去程附件改為「來回共用」（同一張機票）。回程區塊也會看到它。',
      [
        { text: '取消', style: 'cancel' },
        {
          text: '改為來回共用',
          onPress: () => {
            void updateTripSharedDocumentSlot(doc.id, { kind: 'flightBoth' }).then(
              refreshSharedDocs,
            );
          },
        },
      ],
    );
  };

  const handleOpenPassport = () => {
    void (async () => {
      try {
        const file = await resolvePassportPrivateFile();
        if (!file) {
          Alert.alert(
            '尚未上傳護照',
            '請先到設定 → 個人隱私 → 個人證件電子檔，從照片／檔案／掃描匯入護照。',
          );
          return;
        }
        await openLocalFile(file.uri, {
          mimeType: file.mimeType,
          onBrowseImage: (imageUri) => {
            setViewerTitle(file.label);
            setViewerUri(imageUri);
          },
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : '無法開啟護照檔';
        Alert.alert('無法開啟', message);
      }
    })();
  };

  const handleSharePassport = () => {
    void (async () => {
      try {
        const file = await resolvePassportPrivateFile();
        if (!file) {
          Alert.alert(
            '尚未上傳護照',
            '請先到設定 → 個人隱私 → 個人證件電子檔，從照片／檔案／掃描匯入護照。',
          );
          return;
        }
        await shareLocalFile(file.uri, '分享護照');
      } catch (error) {
        const message = error instanceof Error ? error.message : '無法分享護照檔';
        Alert.alert('無法分享', message);
      }
    })();
  };

  const handleOpenVisaAttachment = (item: PreTripChecklistItem) => {
    void (async () => {
      try {
        const live =
          trip.preTripChecklist.sections
            .flatMap((section) => section.items)
            .find((entry) => entry.id === item.id) ?? item;
        const uri = await resolveChecklistAttachmentUri(live);
        if (!uri) {
          Alert.alert('尚未附加檔案', '請先附加電子簽證圖檔、QR Code、截圖或 PDF。');
          return;
        }

        const mime = (live.attachmentMimeType ?? '').toLowerCase();
        const nameHint = `${live.attachmentOriginalName ?? ''} ${live.attachmentFileName ?? ''} ${uri}`.toLowerCase();
        const isPdf = mime === 'application/pdf' || /\.pdf(\?|#|$)/.test(nameHint);

        if (!isPdf) {
          setViewerTitle(live.attachmentCaption || live.label || '簽證附件');
          setViewerUri(uri);
          return;
        }

        await shareLocalFile(uri, `開啟${live.attachmentCaption || '簽證'} PDF`);
      } catch (error) {
        const message = error instanceof Error ? error.message : '無法開啟附件';
        Alert.alert('預覽失敗', message);
      }
    })();
  };

  const handleShareVisaAttachment = (item: PreTripChecklistItem) => {
    void (async () => {
      try {
        const uri = await resolveChecklistAttachmentUri(item);
        if (!uri) {
          Alert.alert('尚未附加檔案', '請先附加電子簽證圖檔、QR Code、截圖或 PDF。');
          return;
        }
        await shareLocalFile(uri, '分享簽證附件');
      } catch (error) {
        const message = error instanceof Error ? error.message : '無法分享附件';
        Alert.alert('無法分享', message);
      }
    })();
  };

  const handleAttachVisa = (sectionId: PreTripChecklistSectionId, itemId: string) => {
    void (async () => {
      try {
        const picked = await pickPrivateDocumentFile();
        if (!picked) return;
        // Stage before caption so ImagePicker temp files cannot disappear mid-flow.
        const staged = await stagePickedPrivateFile(picked);
        setVisaCaptionPrompt({
          sectionId,
          itemId,
          asset: staged,
          stagedFileName: staged.stagedFileName,
        });
      } catch (error) {
        const message = error instanceof Error ? error.message : '無法附加檔案';
        Alert.alert('無法附加', message);
      }
    })();
  };

  const discardVisaStaging = (stagedFileName: string | null | undefined) => {
    if (!stagedFileName) return;
    void deletePrivateStoredFile(stagedFileName);
  };

  const handleConfirmVisaCaption = (caption: string) => {
    const pending = visaCaptionPrompt;
    setVisaCaptionPrompt(null);
    if (!pending) return;
    void (async () => {
      try {
        const next = await attachFileToChecklistItem(
          trip.preTripChecklist,
          pending.sectionId,
          pending.itemId,
          trip.id,
          pending.asset,
          { caption },
        );
        onUpdateChecklist(next);
      } catch (error) {
        const message = error instanceof Error ? error.message : '無法附加檔案';
        Alert.alert('無法附加', message);
      } finally {
        discardVisaStaging(pending.stagedFileName);
      }
    })();
  };

  const handleClearVisaAttachment = (sectionId: PreTripChecklistSectionId, itemId: string) => {
    Alert.alert('清除簽證附件', '只移除附加檔，檢查項目會保留。', [
      { text: '取消', style: 'cancel' },
      {
        text: '清除',
        style: 'destructive',
        onPress: () => {
          void (async () => {
            try {
              const next = await clearChecklistItemAttachment(
                trip.preTripChecklist,
                sectionId,
                itemId,
              );
              onUpdateChecklist(next);
            } catch (error) {
              const message = error instanceof Error ? error.message : '無法清除附件';
              Alert.alert('無法清除', message);
            }
          })();
        },
      },
    ]);
  };

  return (
    <Screen
      title={trip.title}
      onBack={onBack}
      scrollRef={scrollRef}
      right={
        <Pressable accessibilityRole="button" onPress={onEdit} style={styles.editButton}>
          <Text style={styles.editButtonLabel}>編輯</Text>
        </Pressable>
      }
    >
      <NumberPadDoneAccessory />
      <LocalFilePreviewModal
        uri={viewerUri}
        title={viewerTitle}
        onClose={() => setViewerUri(null)}
        onShare={() => {
          if (!viewerUri) return;
          void shareLocalFile(viewerUri, `分享${viewerTitle}`).catch(() => {
            Alert.alert('無法分享', '請稍後再試');
          });
        }}
      />
      <AttachmentCaptionModal
        visible={visaCaptionPrompt != null}
        initialCaption="簽證附件"
        fileHint={visaCaptionPrompt?.asset.name ?? null}
        onCancel={() => {
          const staged = visaCaptionPrompt?.stagedFileName;
          setVisaCaptionPrompt(null);
          discardVisaStaging(staged);
        }}
        onConfirm={handleConfirmVisaCaption}
      />

      {dateRange ? (
        <Card>
          <Text style={styles.metaLabel}>旅程日期</Text>
          <Text style={styles.metaValue}>{dateRange}</Text>
        </Card>
      ) : null}

      <Card>
        <Text style={styles.sectionTitle}>開始行程</Text>
        <Hint>{journeyPhaseHint(trip, today)}</Hint>
        {trip.journeyActive && journeyStatus ? (
          <Text style={styles.journeyStatus}>
            {locationBusy ? '定位中…' : journeyStatus}
          </Text>
        ) : null}
        <SecondaryButton
          label={trip.journeyActive ? '結束行程' : '開始行程'}
          onPress={() => handleToggleJourney(!trip.journeyActive)}
        />
      </Card>

      <Card>
        <Text style={styles.sectionTitle}>一般附件</Text>
        <Hint>
          從截圖、照片、郵件或檔案「分享 → 旅伴」時可指定掛到電子簽證、航班、租車或飯店；未指定的會出現這裡。
        </Hint>
        {generalDocs.length === 0 ? (
          <Text style={styles.sharedEmpty}>尚無一般附件</Text>
        ) : (
          generalDocs.map((doc) => (
            <View key={doc.id} style={styles.sharedRow}>
              <View style={styles.sharedTextWrap}>
                <Text style={styles.sharedTitle}>{doc.title}</Text>
                <Text style={styles.sharedMeta}>
                  {attachmentSlotLabel(doc.slot, trip.days)}
                  {` · ${sharedDocTypeLabel(doc)}`}
                </Text>
              </View>
              <Pressable
                accessibilityRole="button"
                onPress={() => handleOpenSharedDoc(doc)}
                style={styles.checklistAction}
              >
                <Text style={styles.checklistActionLabel}>開啟</Text>
              </Pressable>
              <Pressable
                accessibilityRole="button"
                onPress={() => handleDeleteSharedDoc(doc)}
                style={styles.checklistAction}
              >
                <Text style={styles.checklistActionDanger}>刪除</Text>
              </Pressable>
            </View>
          ))
        )}
      </Card>

      <Card
        onLayout={(event) => {
          registerAnchor('checklist', event.nativeEvent.layout.y);
        }}
      >
        <Text style={styles.sectionTitle}>行前待辦事項檢查表</Text>
        {checklistProgress.total === 0 ? (
          <Hint>尚未有檢查項目。請到編輯頁套用設定範本或自行新增。</Hint>
        ) : (
          <>
            <Text style={styles.checklistProgress}>
              已完成 {checklistProgress.done}／{checklistProgress.total}
            </Text>
            {trip.preTripChecklist.sections.map((section) => (
              <View key={section.id} style={styles.checklistSection}>
                <Text style={styles.checklistSectionTitle}>{section.title}</Text>
                {section.items.map((item) => (
                  <View key={item.id} style={styles.checklistItemBlock}>
                    <Pressable
                      accessibilityRole="checkbox"
                      accessibilityState={{ checked: item.done }}
                      accessibilityLabel={
                        item.done ? `取消勾選 ${item.label}` : `勾選 ${item.label}`
                      }
                      onPress={() => onToggleChecklistItem(section.id, item.id)}
                      style={styles.checklistRow}
                    >
                      <View style={[styles.checkbox, item.done ? styles.checkboxChecked : null]}>
                        <Text style={styles.checkboxMark}>{item.done ? '✓' : ''}</Text>
                      </View>
                      <View style={styles.checklistLabelWrap}>
                        <Text
                          style={[
                            styles.checklistLabel,
                            item.done ? styles.checklistLabelDone : null,
                          ]}
                        >
                          {item.label || '（未命名項目）'}
                          {item.key === 'passport' || item.key === 'visa' ? '（必要）' : ''}
                        </Text>
                        {item.key === 'visa' && item.attachmentFileName ? (
                          <Text style={styles.attachmentMeta}>
                            已附檔：{item.attachmentCaption || '簽證附件'}
                          </Text>
                        ) : null}
                      </View>
                    </Pressable>
                    {item.key === 'passport' ? (
                      <Pressable
                        accessibilityRole="button"
                        accessibilityLabel="開啟護照，長按分享"
                        onPress={handleOpenPassport}
                        onLongPress={handleSharePassport}
                        delayLongPress={350}
                        style={styles.checklistAction}
                      >
                        <Text style={styles.checklistActionLabel}>開啟（輕按瀏覽 · 長按分享）</Text>
                      </Pressable>
                    ) : null}
                    {item.key === 'visa' ? (
                      <View style={styles.checklistActions}>
                        <Pressable
                          accessibilityRole="button"
                          onPress={() => handleAttachVisa(section.id, item.id)}
                          style={styles.checklistAction}
                        >
                          <Text style={styles.checklistActionLabel}>
                            {item.attachmentFileName
                              ? '更換附件（照片／檔案／掃描）'
                              : '附加（照片／檔案／掃描）'}
                          </Text>
                        </Pressable>
                        {item.attachmentFileName ? (
                          <>
                            <Pressable
                              accessibilityRole="button"
                              accessibilityLabel="瀏覽附件，長按分享"
                              onPress={() => handleOpenVisaAttachment(item)}
                              onLongPress={() => handleShareVisaAttachment(item)}
                              delayLongPress={350}
                              style={styles.checklistAction}
                            >
                              <Text style={styles.checklistActionLabel}>
                                預覽附件圖（輕按 · 長按分享）
                              </Text>
                            </Pressable>
                            <Pressable
                              accessibilityRole="button"
                              onPress={() => handleClearVisaAttachment(section.id, item.id)}
                              style={styles.checklistAction}
                            >
                              <Text style={styles.checklistActionDanger}>清除附件</Text>
                            </Pressable>
                          </>
                        ) : null}
                      </View>
                    ) : null}
                  </View>
                ))}
              </View>
            ))}
          </>
        )}
      </Card>

      <Card>
        <Text style={styles.sectionTitle}>購物清單</Text>
        {shoppingList.length === 0 ? (
          <Hint>尚未加入項目。請到編輯頁新增。</Hint>
        ) : (
          <>
            <Text style={styles.checklistProgress}>
              已完成 {shoppingProgress.done}／{shoppingProgress.total}
              {shoppingEstimateTotal != null
                ? ` · 預估 ${formatEstimatedAmount(shoppingEstimateTotal)}`
                : ''}
              {shoppingActualTotal != null
                ? ` · 實付 ${formatEstimatedAmount(shoppingActualTotal)}`
                : ''}
            </Text>
            {shoppingList.map((item) => (
              <View key={item.id} style={styles.shoppingItemRow}>
                <Pressable
                  accessibilityRole="checkbox"
                  accessibilityState={{ checked: item.done }}
                  accessibilityLabel={
                    item.done ? `取消勾選 ${item.name}` : `勾選 ${item.name}`
                  }
                  onPress={() => onToggleShoppingItem(item.id)}
                  style={styles.shoppingCheckHit}
                >
                  <View style={[styles.checkbox, item.done ? styles.checkboxChecked : null]}>
                    {item.done ? <Text style={styles.checkboxMark}>✓</Text> : null}
                  </View>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  onPress={() => onToggleShoppingItem(item.id)}
                  style={styles.checklistLabelWrap}
                >
                  <Text
                    style={[
                      styles.shoppingName,
                      item.done ? styles.checklistLabelDone : null,
                    ]}
                  >
                    {item.name}
                  </Text>
                  <Text style={styles.shoppingMeta}>
                    {formatEstimatedAmountDisplay(item.estimatedAmount)}
                    {item.place ? ` · ${item.place.label}` : ''}
                  </Text>
                  {item.notes ? (
                    <Text style={styles.shoppingNotes}>{item.notes}</Text>
                  ) : null}
                </Pressable>
                <FieldInput
                  key={`shop-actual-${item.id}-${item.actualAmount ?? 'empty'}`}
                  defaultValue={formatEstimatedAmount(item.actualAmount)}
                  placeholder="實際金額，選填"
                  keyboardType="decimal-pad"
                  inputAccessoryViewID={NUMBER_PAD_ACCESSORY_ID}
                  accessibilityLabel={`實際金額，${item.name}`}
                  style={styles.shoppingActualInput}
                  onEndEditing={(event) => {
                    const raw = event.nativeEvent.text;
                    if (!raw.trim()) {
                      onSetShoppingActualAmount(item.id, null);
                      return;
                    }
                    const parsed = parseEstimatedAmountInput(raw);
                    if (parsed == null) {
                      Alert.alert('金額格式錯誤', '請輸入有效的非負數字，或留空。');
                      return;
                    }
                    onSetShoppingActualAmount(item.id, parsed);
                  }}
                />
              </View>
            ))}
          </>
        )}
      </Card>

      <Card>
        <Text style={styles.sectionTitle}>1. 前往機場</Text>
        <TransferBlock transfer={trip.transferToAirport} empty="尚未填寫前往機場方式" />
      </Card>

      <Card>
        <Text style={styles.sectionTitle}>2. 去程航班</Text>
        <FlightBlock
          flight={trip.flight}
          empty="尚未填寫去程航班"
          attachments={outboundDocs}
          onOpenAttachment={handleOpenSharedDoc}
          onDeleteAttachment={handleDeleteSharedDoc}
          onLinkBoth={handleLinkFlightBoth}
        />
      </Card>

      <Card>
        <Text style={styles.sectionTitle}>3. 租車／大眾交通</Text>
        <RentalBlock
          rental={trip.carRental}
          attachments={rentalDocs}
          onOpenAttachment={handleOpenSharedDoc}
          onDeleteAttachment={handleDeleteSharedDoc}
        />
      </Card>

      <Card
        onLayout={(event) => {
          daysCardYRef.current = event.nativeEvent.layout.y;
        }}
      >
        <Text style={styles.sectionTitle}>4. 每日行程</Text>
        {trip.days.length === 0 ? (
          <Hint>尚未建立每日行程</Hint>
        ) : (
          <>
            <TripPlacesOverviewMap trip={trip} />
            {trip.days.map((day, index) => (
              <DayBrowseBlock
                key={day.id}
                trip={trip}
                dayIndex={index}
                showDivider={index > 0}
                lodgingAttachments={sharedDocs.filter(
                  (doc) =>
                    doc.slot.kind === 'dayLodging' && doc.slot.dayId === day.id,
                )}
                onOpenAttachment={handleOpenSharedDoc}
                onDeleteAttachment={handleDeleteSharedDoc}
                onEditDay={onEditDay}
                activeJourneyKey={activeJourneyKey}
                daysCardYRef={daysCardYRef}
                onRegisterAnchor={registerAnchor}
              />
            ))}
          </>
        )}
      </Card>

      <Card>
        <Text style={styles.sectionTitle}>5. 回航航班</Text>
        <FlightBlock
          flight={trip.returnFlight}
          empty="尚未填寫回航航班"
          attachments={returnDocs}
          onOpenAttachment={handleOpenSharedDoc}
          onDeleteAttachment={handleDeleteSharedDoc}
        />
      </Card>

      <Card>
        <Text style={styles.sectionTitle}>6. 離開機場</Text>
        <TransferBlock transfer={trip.transferFromAirport} empty="尚未填寫離開機場方式" />
      </Card>

      <Card>
        <Text style={styles.sectionTitle}>API 用量預估</Text>
        <Hint>
          統計此行程在本裝置產生的付費 API 呼叫（不扣除 Google／RapidAPI
          免費額度）。Places 快取命中不計 Details。
        </Hint>
        {!apiUsage || apiUsage.lines.length === 0 ? (
          <Text style={styles.sharedEmpty}>尚無紀錄</Text>
        ) : (
          <View style={styles.apiUsageList}>
            {apiUsage.lines.map((line) => (
              <View key={line.meter} style={styles.apiUsageRow}>
                <Text style={styles.apiUsageLabel}>{formatTripApiUsageLine(line)}</Text>
              </View>
            ))}
            <Text style={styles.apiUsageTotal}>
              合計約 {formatUsd(apiUsage.totalUsd)}
            </Text>
          </View>
        )}
      </Card>
    </Screen>
  );
}

const styles = StyleSheet.create({
  editButton: {
    minWidth: 52,
    minHeight: 36,
    alignItems: 'flex-end',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  editButtonLabel: {
    color: colors.blue,
    fontSize: fonts.body,
    fontWeight: '700',
  },
  sharedEmpty: {
    fontSize: fonts.caption,
    color: colors.textMuted,
    marginTop: 4,
  },
  apiUsageList: {
    marginTop: 8,
    gap: 6,
  },
  apiUsageRow: {
    gap: 2,
  },
  apiUsageLabel: {
    fontSize: fonts.caption,
    color: colors.ink,
    lineHeight: 18,
  },
  apiUsageTotal: {
    marginTop: 6,
    fontSize: fonts.body,
    fontWeight: '700',
    color: colors.ink,
  },
  sharedInlineList: {
    marginTop: 8,
    gap: 4,
  },
  lodgingAttachBlock: {
    marginTop: 8,
    marginBottom: 4,
    gap: 4,
  },
  sharedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
  },
  sharedTextWrap: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  sharedTitle: {
    fontSize: fonts.body,
    color: colors.ink,
    fontWeight: '600',
  },
  sharedMeta: {
    fontSize: fonts.caption,
    color: colors.textMuted,
  },
  metaLabel: {
    fontSize: fonts.caption,
    color: colors.textMuted,
    fontWeight: '600',
  },
  metaValue: {
    fontSize: fonts.body,
    color: colors.ink,
    fontWeight: '700',
  },
  sectionTitle: {
    fontSize: fonts.section,
    fontWeight: '700',
    color: colors.ink,
  },
  checklistProgress: {
    fontSize: fonts.caption,
    color: colors.textMuted,
    fontWeight: '600',
  },
  shoppingItemRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 10,
  },
  shoppingCheckHit: {
    paddingTop: 0,
  },
  shoppingName: {
    fontSize: fonts.body,
    fontWeight: '700',
    color: colors.ink,
  },
  shoppingMeta: {
    fontSize: fonts.caption,
    color: colors.muted,
  },
  shoppingNotes: {
    fontSize: fonts.caption,
    color: colors.ink,
  },
  shoppingActualInput: {
    flexShrink: 1,
    minWidth: 96,
    maxWidth: 168,
    minHeight: 36,
    width: 150,
    paddingVertical: 6,
    paddingHorizontal: 8,
    fontSize: fonts.caption,
  },
  placeShoppingBlock: {
    marginTop: 4,
    gap: 2,
  },
  placeShoppingLine: {
    fontSize: fonts.caption,
    fontWeight: '700',
    color: colors.amber,
  },
  placeShoppingLineDone: {
    textDecorationLine: 'line-through',
    color: colors.textMuted,
    fontWeight: '600',
  },
  checklistSection: {
    gap: 8,
    marginTop: 4,
  },
  checklistSectionTitle: {
    fontSize: fonts.body,
    fontWeight: '700',
    color: colors.muted,
  },
  checklistItemBlock: {
    gap: 4,
  },
  checklistRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 4,
  },
  checkbox: {
    width: 28,
    height: 28,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
  },
  checkboxChecked: {
    borderColor: colors.blue,
    backgroundColor: colors.blue,
  },
  checkboxMark: {
    color: colors.card,
    fontSize: fonts.caption,
    fontWeight: '700',
  },
  checklistLabelWrap: {
    flex: 1,
    gap: 2,
  },
  checklistLabel: {
    fontSize: fonts.body,
    color: colors.ink,
    lineHeight: 22,
  },
  checklistLabelDone: {
    color: colors.textMuted,
    textDecorationLine: 'line-through',
  },
  attachmentMeta: {
    fontSize: fonts.caption,
    color: colors.textMuted,
  },
  checklistActions: {
    gap: 4,
    paddingLeft: 38,
  },
  checklistAction: {
    minHeight: 32,
    justifyContent: 'center',
  },
  checklistActionLabel: {
    color: colors.blue,
    fontSize: fonts.caption,
    fontWeight: '600',
  },
  checklistActionDanger: {
    color: colors.red,
    fontSize: fonts.caption,
    fontWeight: '600',
  },
  blockBody: {
    gap: 4,
  },
  detailLine: {
    fontSize: fonts.body,
    color: colors.ink,
    lineHeight: 22,
  },
  detailLabel: {
    color: colors.textMuted,
    fontWeight: '600',
    fontSize: fonts.caption,
  },
  muted: {
    fontSize: fonts.caption,
    color: colors.textMuted,
    lineHeight: 18,
  },
  dayBlock: {
    gap: 8,
  },
  dayBlockDivider: {
    marginTop: 18,
    paddingTop: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  dayMapWrap: {
    marginTop: 2,
  },
  timelineFrame: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: colors.surface,
  },
  dayHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 2,
  },
  dayTitle: {
    flex: 1,
    fontSize: fonts.section,
    lineHeight: 24,
  },
  dayTitleDay: {
    fontSize: fonts.section,
    fontWeight: '800',
    color: colors.blue,
  },
  dayTitleDate: {
    fontSize: fonts.body,
    fontWeight: '600',
    color: colors.amber,
  },
  dayEditButton: {
    minHeight: 32,
    paddingHorizontal: 8,
    paddingVertical: 4,
    justifyContent: 'center',
  },
  dayEditButtonLabel: {
    color: colors.blue,
    fontSize: fonts.caption,
    fontWeight: '700',
  },
  stopRow: {
    flexDirection: 'row',
    gap: 10,
    paddingVertical: 4,
  },
  stopRowJourneyActive: {
    backgroundColor: '#FFF4E5',
    borderRadius: 10,
    borderWidth: 1.5,
    borderColor: colors.amber,
    paddingHorizontal: 6,
    paddingVertical: 6,
    marginVertical: 2,
  },
  journeyHereLabel: {
    fontSize: fonts.caption,
    fontWeight: '700',
    color: colors.amber,
  },
  journeyStatus: {
    marginTop: 6,
    fontSize: fonts.caption,
    fontWeight: '700',
    color: colors.amber,
  },
  stopLabelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flexWrap: 'wrap',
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
    gap: 2,
  },
  stopLabel: {
    fontSize: fonts.body,
    fontWeight: '700',
    color: colors.ink,
  },
  stopNotes: {
    fontSize: fonts.caption,
    color: colors.text,
    lineHeight: 18,
  },
  legRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 4,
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
});
