/**
 * Files / email content shared into the app and assigned to a trip section.
 * Stored outside trip JSON backup for now (binaries + metadata).
 */

/** Where a shared attachment belongs on a trip. */
export type TripAttachmentSlot =
  | { kind: 'general' }
  /** Outbound / departure flight only. */
  | { kind: 'flightOutbound' }
  /** Return / inbound flight only. */
  | { kind: 'flightReturn' }
  /** Same ticket used for both outbound and return. */
  | { kind: 'flightBoth' }
  | { kind: 'carRental' }
  /** Hotel booking for a specific day's lodging. */
  | { kind: 'dayLodging'; dayId: string };

export type TripSharedDocument = {
  id: string;
  tripId: string;
  slot: TripAttachmentSlot;
  /** User-facing description shown in the UI (not the filename). */
  title: string;
  storedFileName: string;
  mimeType: string | null;
  originalName: string | null;
  /** Optional raw text when share was text-only (also written into the file). */
  previewText: string | null;
  createdAt: string;
};

export type TripSharedDocumentsState = {
  documents: TripSharedDocument[];
};

export function flightSlotMatches(
  slot: TripAttachmentSlot,
  side: 'outbound' | 'return',
): boolean {
  if (slot.kind === 'flightBoth') return true;
  if (side === 'outbound') return slot.kind === 'flightOutbound';
  return slot.kind === 'flightReturn';
}

export function attachmentSlotLabel(
  slot: TripAttachmentSlot,
  tripDays?: Array<{ id: string; date: string; lodgingPlace?: { label?: string } | null }>,
): string {
  switch (slot.kind) {
    case 'general':
      return '一般附件';
    case 'flightOutbound':
      return '去程航班';
    case 'flightReturn':
      return '回程航班';
    case 'flightBoth':
      return '來回航班（同一張機票）';
    case 'carRental':
      return '租車';
    case 'dayLodging': {
      const day = tripDays?.find((entry) => entry.id === slot.dayId);
      const lodging = day?.lodgingPlace?.label;
      if (day && lodging) return `飯店 · ${day.date} · ${lodging}`;
      if (day) return `飯店 · ${day.date}`;
      return '飯店住宿';
    }
    default:
      return '附件';
  }
}
