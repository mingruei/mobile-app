import { useEffect, useMemo, useState } from 'react';
import { Alert } from 'react-native';
import { useShareIntentContext } from 'expo-share-intent';

import type { PlaceRef } from '../types/place';
import type { PreTripChecklist } from '../types/preTripChecklist';
import type { Trip } from '../types/trip';
import { isGoogleMapsPlaceShare } from '../utils/googleMapsSharePlace';
import type { IncomingSharePayload } from '../utils/tripSharedDocumentsStorage';
import { ShareInboxModal } from './ShareInboxModal';

type ShareIntentHostProps = {
  trips: Trip[];
  onOpenTrip: (tripId: string) => void;
  /** Open trip editor (for pending place review). */
  onOpenTripEdit?: (tripId: string) => void;
  /** Open day-assignment UI for a Google Maps shared list. */
  onOpenImportPlaces: (
    tripId: string,
    places: PlaceRef[],
    listName?: string | null,
  ) => void;
  /** Called after attachments are persisted so open trip screens can reload. */
  onDocumentsChanged?: () => void;
  onSaveVisaChecklist: (tripId: string, checklist: PreTripChecklist) => Promise<void>;
  onSavePendingPlace: (
    tripId: string,
    place: PlaceRef,
    options?: { notes?: string },
  ) => Promise<void>;
};

function buildSummary(payload: IncomingSharePayload): string {
  if (isGoogleMapsPlaceShare(payload)) {
    const title = payload.title?.trim();
    if (title && !/^https?:\/\//i.test(title)) return `Google Maps：${title}`;
    const textLine = payload.text
      ?.split(/\n/)
      .map((line) => line.trim())
      .find((line) => line && !/^https?:\/\//i.test(line) && !/^geo:/i.test(line));
    if (textLine) return `Google Maps：${textLine}`;
    return '收到 Google Maps 分享';
  }
  const fileCount = payload.files?.length ?? 0;
  if (fileCount > 0) {
    const names = (payload.files ?? [])
      .map((file) => file.fileName || '檔案')
      .slice(0, 3)
      .join('、');
    return fileCount === 1
      ? `收到檔案：${names}`
      : `收到 ${fileCount} 個檔案：${names}${fileCount > 3 ? '…' : ''}`;
  }
  if (payload.title?.trim()) return payload.title.trim();
  if (payload.webUrl?.trim()) return payload.webUrl.trim();
  if (payload.text?.trim()) {
    const text = payload.text.trim();
    return text.length > 120 ? `${text.slice(0, 120)}…` : text;
  }
  return '收到分享內容';
}

/** Listens for OS share-sheet payloads and prompts which trip to store them in. */
export function ShareIntentHost({
  trips,
  onOpenTrip,
  onOpenTripEdit,
  onOpenImportPlaces,
  onDocumentsChanged,
  onSaveVisaChecklist,
  onSavePendingPlace,
}: ShareIntentHostProps) {
  const { hasShareIntent, shareIntent, resetShareIntent, error } = useShareIntentContext();
  const [open, setOpen] = useState(false);

  const payload = useMemo<IncomingSharePayload | null>(() => {
    if (!hasShareIntent || !shareIntent) return null;
    return {
      title: shareIntent.meta?.title ?? null,
      text: shareIntent.text ?? null,
      webUrl: shareIntent.webUrl ?? null,
      files: (shareIntent.files ?? []).map((file) => ({
        path: file.path,
        mimeType: file.mimeType ?? null,
        fileName: file.fileName ?? null,
      })),
    };
  }, [hasShareIntent, shareIntent]);

  useEffect(() => {
    if (hasShareIntent && payload) {
      setOpen(true);
    }
  }, [hasShareIntent, payload]);

  useEffect(() => {
    if (!error) return;
    Alert.alert('無法讀取分享', error);
  }, [error]);

  const handleClose = () => {
    setOpen(false);
    resetShareIntent();
  };

  const handleSaved = (
    tripId: string,
    count: number,
    kind: 'attachment' | 'visa' | 'pendingPlace' | 'importPlaces',
  ) => {
    setOpen(false);
    resetShareIntent();
    onDocumentsChanged?.();
    if (kind === 'importPlaces') {
      // Assignment screen is already opened by onOpenImportPlaces.
      return;
    }
    if (kind === 'pendingPlace') {
      Alert.alert(
        '已加入備用地點',
        '已把 Google Maps 地點存入此行程的「？ 備用地點」。',
        [
          { text: '稍後查看', style: 'cancel' },
          {
            text: '打開編輯',
            onPress: () => {
              if (onOpenTripEdit) onOpenTripEdit(tripId);
              else onOpenTrip(tripId);
            },
          },
        ],
      );
      return;
    }
    const message =
      kind === 'visa'
        ? '已存入此行程的電子簽證。'
        : `已儲存 ${count} 項附件。`;
    Alert.alert(kind === 'visa' ? '已存入簽證' : '已存入行程', message, [
      { text: '稍後查看', style: 'cancel' },
      {
        text: '打開行程',
        onPress: () => {
          onDocumentsChanged?.();
          onOpenTrip(tripId);
        },
      },
    ]);
  };

  return (
    <ShareInboxModal
      visible={open && payload != null}
      trips={trips}
      payload={payload}
      summary={payload ? buildSummary(payload) : ''}
      onClose={handleClose}
      onSaved={handleSaved}
      onSaveVisaChecklist={onSaveVisaChecklist}
      onSavePendingPlace={onSavePendingPlace}
      onOpenImportPlaces={onOpenImportPlaces}
    />
  );
}
