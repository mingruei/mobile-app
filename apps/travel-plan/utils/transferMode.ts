import type { TransferMode, TransferToAirport } from '../types/trip';
import { formatDisplayDateTime, parseIsoDate } from './formatTime';

export const TRANSFER_MODES: ReadonlyArray<{
  id: TransferMode;
  label: string;
  hint: string;
}> = [
  { id: 'rideshare', label: '叫車', hint: '接送公司、訂單與約定時間' },
  { id: 'self_drive', label: '自駕', hint: '機場停車地點與預約資訊' },
  { id: 'friend', label: '親朋接送', hint: '從連絡人帶入姓名與電話' },
  { id: 'transit', label: '大眾交通', hint: '用 Google 地圖規劃大眾運輸' },
];

export function transferModeLabel(mode: TransferMode): string {
  return TRANSFER_MODES.find((item) => item.id === mode)?.label ?? '前往機場';
}

export function isTransferFilled(transfer: TransferToAirport): boolean {
  if (transfer.scheduledAt || transfer.pickup || transfer.dropoff || transfer.notes.trim()) {
    return true;
  }
  switch (transfer.mode) {
    case 'rideshare':
      return Boolean(transfer.company || transfer.phoneOrUrl || transfer.contactOrOrderId);
    case 'self_drive':
      return Boolean(transfer.parkingPlace || transfer.parkingReservation);
    case 'friend':
      return Boolean(transfer.friendName || transfer.friendPhone);
    case 'transit':
      return Boolean(transfer.pickup && transfer.dropoff);
    default:
      return false;
  }
}

function transferTimeLabel(iso: string | null): string | null {
  if (!parseIsoDate(iso)) return null;
  return formatDisplayDateTime(iso);
}

export function transferSummary(transfer: TransferToAirport): string {
  const mode = transferModeLabel(transfer.mode);
  switch (transfer.mode) {
    case 'rideshare':
      return [mode, transfer.company, transferTimeLabel(transfer.scheduledAt)]
        .filter(Boolean)
        .join(' · ');
    case 'self_drive':
      return [mode, transfer.parkingPlace?.label, transfer.parkingReservation]
        .filter(Boolean)
        .join(' · ');
    case 'friend':
      return [mode, transfer.friendName, transfer.friendPhone].filter(Boolean).join(' · ');
    case 'transit':
      return [mode, transfer.pickup?.label, transfer.dropoff?.label].filter(Boolean).join(' · ');
    default:
      return mode;
  }
}

export function parseTransferMode(value: unknown): TransferMode {
  if (
    value === 'rideshare' ||
    value === 'self_drive' ||
    value === 'friend' ||
    value === 'transit'
  ) {
    return value;
  }
  return 'rideshare';
}
