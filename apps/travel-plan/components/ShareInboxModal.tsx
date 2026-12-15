import { useEffect, useMemo, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';

import type { PlaceRef } from '../types/place';
import type { TripAttachmentSlot } from '../types/tripSharedDocuments';
import { attachmentSlotLabel } from '../types/tripSharedDocuments';
import type { Trip } from '../types/trip';
import { colors, fonts } from '../theme';
import {
  isGoogleMapsPlaceShare,
  isMapsListImport,
  resolveGoogleMapsShareToPlaces,
} from '../utils/googleMapsSharePlace';
import { attachShareFileToVisaChecklist } from '../utils/preTripChecklistStorage';
import type { IncomingSharePayload } from '../utils/tripSharedDocumentsStorage';
import { saveShareIntentToTrip } from '../utils/tripSharedDocumentsStorage';
import { Text } from './typography';
import { FieldInput, FieldLabel, SecondaryButton } from './ui';

type ShareInboxModalProps = {
  visible: boolean;
  trips: Trip[];
  payload: IncomingSharePayload | null;
  summary: string;
  onClose: () => void;
  onSaved: (
    tripId: string,
    count: number,
    kind: 'attachment' | 'visa' | 'pendingPlace' | 'importPlaces',
  ) => void;
  onSaveVisaChecklist: (
    tripId: string,
    checklist: Trip['preTripChecklist'],
  ) => Promise<void>;
  onSavePendingPlace: (
    tripId: string,
    place: PlaceRef,
    options?: { notes?: string },
  ) => Promise<void>;
  /** Open day-assignment UI for a Google Maps shared list. */
  onOpenImportPlaces: (
    tripId: string,
    places: PlaceRef[],
    listName?: string | null,
  ) => void;
};

type SlotOption = {
  key: string;
  kind: 'slot';
  slot: TripAttachmentSlot;
  label: string;
  hint?: string;
};

type VisaOption = {
  key: 'visa';
  kind: 'visa';
  label: string;
  hint?: string;
};

type PendingPlaceOption = {
  key: 'pendingPlace';
  kind: 'pendingPlace';
  label: string;
  hint?: string;
};

type DestOption = SlotOption | VisaOption | PendingPlaceOption;

/** Prefer visa when the share looks like an image/PDF; still show the option either way. */
function preferVisaDestination(payload: IncomingSharePayload | null): boolean {
  const files = payload?.files ?? [];
  if (files.length === 0) return false;
  return files.some((file) => {
    if (!file?.path) return false;
    const mime = (file.mimeType ?? '').toLowerCase();
    if (
      mime.startsWith('image/') ||
      mime === 'application/pdf' ||
      mime === 'public.image' ||
      mime === 'public.png' ||
      mime === 'public.jpeg' ||
      mime === 'com.adobe.pdf'
    ) {
      return true;
    }
    // iOS share often omits mime / extension — any file path is attachable enough.
    return true;
  });
}

function buildDestOptions(
  trip: Trip | null,
  mapsPlaceShare: boolean,
): DestOption[] {
  if (!trip) return [];

  // Google Maps 分享：清單進指定日畫面；單一地點進備用地點。不走附檔。
  if (mapsPlaceShare) {
    return [
      {
        key: 'pendingPlace',
        kind: 'pendingPlace',
        label: '整理到行程',
        hint: '清單：指定各日／備用地點／捨棄；單一地點：加入備用地點',
      },
    ];
  }

  const lodgingOptions: SlotOption[] = trip.days
    .filter((day) => day.lodgingPlace != null)
    .map((day) => ({
      key: `lodging:${day.id}`,
      kind: 'slot' as const,
      slot: { kind: 'dayLodging' as const, dayId: day.id },
      label: attachmentSlotLabel({ kind: 'dayLodging', dayId: day.id }, trip.days),
      hint: day.lodgingPlace?.label,
    }));

  const visaOption: VisaOption = {
    key: 'visa',
    kind: 'visa',
    label: '電子簽證（行前檢查表）',
    hint: '截圖、QR Code 或 PDF 簽證檔',
  };

  return [
    visaOption,
    {
      key: 'flightBoth',
      kind: 'slot',
      slot: { kind: 'flightBoth' },
      label: '來回航班（同一張機票）',
      hint: '去程與回程都會顯示這份附件',
    },
    {
      key: 'flightOutbound',
      kind: 'slot',
      slot: { kind: 'flightOutbound' },
      label: '去程航班',
      hint: '只掛在去程；若回程也要同一張，請選「來回」',
    },
    {
      key: 'flightReturn',
      kind: 'slot',
      slot: { kind: 'flightReturn' },
      label: '回程航班',
    },
    {
      key: 'carRental',
      kind: 'slot',
      slot: { kind: 'carRental' },
      label: '租車訂單',
    },
    ...lodgingOptions,
    {
      key: 'general',
      kind: 'slot',
      slot: { kind: 'general' },
      label: '一般附件',
      hint: '先存著，之後再整理',
    },
  ];
}

export function ShareInboxModal({
  visible,
  trips,
  payload,
  summary,
  onClose,
  onSaved,
  onSaveVisaChecklist,
  onSavePendingPlace,
  onOpenImportPlaces,
}: ShareInboxModalProps) {
  const sortedTrips = useMemo(
    () => [...trips].sort((a, b) => b.updatedAt.localeCompare(a.updatedAt)),
    [trips],
  );
  const mapsPlaceShare = isGoogleMapsPlaceShare(payload);
  const [selectedTripId, setSelectedTripId] = useState<string | null>(
    sortedTrips[0]?.id ?? null,
  );
  const [selectedDestKey, setSelectedDestKey] = useState('visa');
  const [caption, setCaption] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!visible) return;
    setSelectedTripId((current) => {
      if (current && sortedTrips.some((trip) => trip.id === current)) return current;
      return sortedTrips[0]?.id ?? null;
    });
    setCaption(payload?.title?.trim() ?? '');
    if (isGoogleMapsPlaceShare(payload)) {
      setSelectedDestKey('pendingPlace');
    } else {
      setSelectedDestKey(preferVisaDestination(payload) ? 'visa' : 'flightBoth');
    }
  }, [visible, sortedTrips, payload?.title, payload]);

  const selectedTrip = sortedTrips.find((trip) => trip.id === selectedTripId) ?? null;
  const destOptions = useMemo(
    () => buildDestOptions(selectedTrip, mapsPlaceShare),
    [selectedTrip, mapsPlaceShare],
  );

  useEffect(() => {
    if (destOptions.length === 0) return;
    if (!destOptions.some((option) => option.key === selectedDestKey)) {
      setSelectedDestKey(destOptions[0]?.key ?? 'general');
    }
  }, [destOptions, selectedDestKey]);

  const handleSave = () => {
    if (!payload || !selectedTripId || busy || !selectedTrip) return;
    const dest =
      destOptions.find((option) => option.key === selectedDestKey) ??
      destOptions[destOptions.length - 1];
    if (!dest) return;

    void (async () => {
      setBusy(true);
      try {
        if (dest.kind === 'pendingPlace') {
          const resolved = await resolveGoogleMapsShareToPlaces(payload);
          if (isMapsListImport(resolved)) {
            onOpenImportPlaces(
              selectedTripId,
              resolved.places,
              resolved.listName ?? (caption.trim() || null),
            );
            onSaved(selectedTripId, resolved.places.length, 'importPlaces');
            return;
          }
          const place = resolved.places[0];
          if (!place) {
            throw new Error('無法從 Google Maps 分享解析地點');
          }
          await onSavePendingPlace(selectedTripId, place, {
            notes: caption.trim() || undefined,
          });
          onSaved(selectedTripId, 1, 'pendingPlace');
          return;
        }
        if (dest.kind === 'visa') {
          const next = await attachShareFileToVisaChecklist(
            selectedTrip.preTripChecklist,
            selectedTripId,
            payload.files ?? [],
            { caption },
          );
          await onSaveVisaChecklist(selectedTripId, next);
          onSaved(selectedTripId, 1, 'visa');
          return;
        }
        const created = await saveShareIntentToTrip(
          selectedTripId,
          payload,
          dest.slot,
          { caption },
        );
        onSaved(selectedTripId, created.length, 'attachment');
      } catch (error) {
        const message = error instanceof Error ? error.message : '無法儲存分享內容';
        Alert.alert('無法儲存', message);
      } finally {
        setBusy(false);
      }
    })();
  };

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <View style={styles.root}>
        <Text style={styles.title}>分享到行程</Text>
        <Text style={styles.summary}>{summary}</Text>
        <Text style={styles.hint}>
          {mapsPlaceShare
            ? '偵測到 Google Maps 連結。景點清單會開啟指定日／備用地點／捨棄畫面；單一地點則加入備用地點。'
            : '可從截圖、照片、郵件或檔案分享進來。先填說明、選行程，再選要掛到哪個區塊。'}
        </Text>

        <FieldLabel>{mapsPlaceShare ? '備註（選填）' : '說明'}</FieldLabel>
        <FieldInput
          value={caption}
          onChangeText={setCaption}
          placeholder={
            mapsPlaceShare
              ? '例如：想去看看、晚餐候選…'
              : '例如：電子簽證、去程機票、飯店確認信…'
          }
          returnKeyType="done"
        />

        <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
          <Text style={styles.groupTitle}>行程</Text>
          {sortedTrips.length === 0 ? (
            <Text style={styles.empty}>尚無行程，請先在 App 建立一筆行程再分享。</Text>
          ) : (
            sortedTrips.map((trip) => {
              const selected = trip.id === selectedTripId;
              return (
                <Pressable
                  key={trip.id}
                  onPress={() => setSelectedTripId(trip.id)}
                  style={[styles.tripRow, selected ? styles.tripRowSelected : null]}
                  accessibilityRole="button"
                  accessibilityState={{ selected }}
                >
                  <Text style={styles.tripTitle}>{trip.title || '未命名行程'}</Text>
                  <Text style={styles.tripMeta}>
                    {trip.startDate}
                    {trip.endDate && trip.endDate !== trip.startDate
                      ? ` ～ ${trip.endDate}`
                      : ''}
                  </Text>
                </Pressable>
              );
            })
          )}

          {selectedTrip ? (
            <>
              <Text style={[styles.groupTitle, styles.groupTitleSpaced]}>
                {mapsPlaceShare ? '存成' : '掛到'}
              </Text>
              {destOptions.map((option) => {
                const selected = option.key === selectedDestKey;
                return (
                  <Pressable
                    key={option.key}
                    onPress={() => setSelectedDestKey(option.key)}
                    style={[styles.tripRow, selected ? styles.tripRowSelected : null]}
                    accessibilityRole="button"
                    accessibilityState={{ selected }}
                  >
                    <Text style={styles.tripTitle}>{option.label}</Text>
                    {option.hint ? (
                      <Text style={styles.tripMeta}>{option.hint}</Text>
                    ) : null}
                  </Pressable>
                );
              })}
            </>
          ) : null}
        </ScrollView>

        <View style={styles.actions}>
          <SecondaryButton label="取消" onPress={onClose} />
          <Pressable
            accessibilityRole="button"
            disabled={!selectedTripId || busy || sortedTrips.length === 0}
            onPress={handleSave}
            style={[
              styles.saveButton,
              !selectedTripId || busy || sortedTrips.length === 0
                ? styles.saveButtonDisabled
                : null,
            ]}
          >
            {busy ? (
              <ActivityIndicator color={colors.card} />
            ) : (
              <Text style={styles.saveLabel}>存入</Text>
            )}
          </Pressable>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: colors.bg,
    paddingTop: 24,
    paddingHorizontal: 16,
    paddingBottom: 24,
    gap: 12,
  },
  title: {
    fontSize: fonts.section,
    fontWeight: '700',
    color: colors.ink,
  },
  summary: {
    fontSize: fonts.body,
    color: colors.ink,
    lineHeight: 22,
  },
  hint: {
    fontSize: fonts.caption,
    color: colors.textMuted,
    lineHeight: 18,
  },
  list: {
    flex: 1,
  },
  listContent: {
    gap: 8,
    paddingBottom: 16,
  },
  groupTitle: {
    fontSize: fonts.caption,
    fontWeight: '700',
    color: colors.textMuted,
    marginTop: 4,
  },
  groupTitleSpaced: {
    marginTop: 16,
  },
  empty: {
    fontSize: fonts.body,
    color: colors.textMuted,
    paddingVertical: 24,
  },
  tripRow: {
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.line,
    borderRadius: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: colors.card,
    gap: 4,
  },
  tripRowSelected: {
    borderColor: colors.blue,
    borderWidth: 2,
  },
  tripTitle: {
    fontSize: fonts.body,
    fontWeight: '600',
    color: colors.ink,
  },
  tripMeta: {
    fontSize: fonts.caption,
    color: colors.textMuted,
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  saveButton: {
    flex: 1,
    minHeight: 44,
    borderRadius: 12,
    backgroundColor: colors.blue,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
  },
  saveButtonDisabled: {
    opacity: 0.45,
  },
  saveLabel: {
    color: colors.card,
    fontSize: fonts.body,
    fontWeight: '700',
  },
});
