export const PRE_TRIP_CHECKLIST_SECTION_IDS = [
  'documentsFinance',
  'bookingsTickets',
  'luggageGear',
  'finalChecks',
] as const;

export type PreTripChecklistSectionId = (typeof PRE_TRIP_CHECKLIST_SECTION_IDS)[number];

/** Stable keys for required document items (cannot be deleted). */
export type PreTripChecklistItemKey = 'passport' | 'visa';

export type PreTripChecklistItem = {
  id: string;
  /** Required items use a stable key; custom items are null. */
  key: PreTripChecklistItemKey | null;
  label: string;
  done: boolean;
  /**
   * Per-trip attachment (used by visa). File bytes live in the private docs
   * directory and are excluded from trip share/backup.
   */
  attachmentFileName: string | null;
  attachmentMimeType: string | null;
  attachmentOriginalName: string | null;
  /** User-facing description for the attached file (shown instead of filename). */
  attachmentCaption: string | null;
};

export type PreTripChecklistSection = {
  id: PreTripChecklistSectionId;
  title: string;
  items: PreTripChecklistItem[];
};

export type PreTripChecklist = {
  sections: PreTripChecklistSection[];
};

export const PRE_TRIP_CHECKLIST_SECTION_TITLES: Record<PreTripChecklistSectionId, string> = {
  documentsFinance: '證件與財務',
  bookingsTickets: '預訂與票券',
  luggageGear: '行李與裝備',
  finalChecks: '行前最後確認',
};

export function isRequiredChecklistItemKey(
  key: PreTripChecklistItemKey | null | undefined,
): key is PreTripChecklistItemKey {
  return key === 'passport' || key === 'visa';
}
