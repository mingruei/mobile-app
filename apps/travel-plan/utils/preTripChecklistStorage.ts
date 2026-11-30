import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  PRE_TRIP_CHECKLIST_SECTION_IDS,
  PRE_TRIP_CHECKLIST_SECTION_TITLES,
  isRequiredChecklistItemKey,
  type PreTripChecklist,
  type PreTripChecklistItem,
  type PreTripChecklistItemKey,
  type PreTripChecklistSection,
  type PreTripChecklistSectionId,
} from '../types/preTripChecklist';
import { createId } from './id';
import {
  extensionForMime,
  isAcceptedPrivateDocumentMime,
  resolvePrivateDocumentUri,
} from './privateDocumentsStorage';

export const PRE_TRIP_CHECKLIST_STORAGE_KEY = '@travel-plan/pre-trip-checklist/v1';

export {
  PRE_TRIP_CHECKLIST_SECTION_IDS,
  PRE_TRIP_CHECKLIST_SECTION_TITLES,
  isRequiredChecklistItemKey,
  type PreTripChecklist,
  type PreTripChecklistItem,
  type PreTripChecklistItemKey,
  type PreTripChecklistSection,
  type PreTripChecklistSectionId,
};

type DefaultItemSpec = {
  key: PreTripChecklistItemKey | null;
  label: string;
};

const CARD_LABEL = '信用卡／金融卡 - 確認打開國際交易功能';
const CASH_LABEL = '現金（當地貨幣）- 已備妥或提領';
const LICENSE_LABEL = '國際駕照／譯本（若開車）- 已備妥';

/** Template wording; trip instances annotate with day-count spare via helpers below. */
export const MEDICINE_CHECKLIST_LABEL = '個人藥品';
const MEDICINE_ANNOTATED_RE = /^個人藥品（(\d+)＋2~5 天備分）$/;

const PASSPORT_CARRY_LABEL = '護照 - 已攜帶';
const CARD_CARRY_LABEL = '信用卡／金融卡 - 已攜帶';
const CASH_CARRY_LABEL = '現金（當地貨幣）- 已攜帶';
const DRIVER_LICENSE_CARRY_LABEL = '汽車駕照（若開車）- 已攜帶';
const LICENSE_CARRY_LABEL = '國際駕照／譯本（若開車）- 已攜帶';

/** Remap older default wording onto the current checklist copy. */
const DOCUMENT_LABEL_MIGRATIONS: Record<string, string> = {
  '信用卡／金融卡': CARD_LABEL,
  '現金（當地貨幣）': CASH_LABEL,
  '國際駕照／譯本（若開車）': LICENSE_LABEL,
};

const FINAL_CARRY_LABELS = [
  PASSPORT_CARRY_LABEL,
  CARD_CARRY_LABEL,
  CASH_CARRY_LABEL,
  DRIVER_LICENSE_CARRY_LABEL,
  LICENSE_CARRY_LABEL,
] as const;

const DEFAULT_ITEMS: Record<PreTripChecklistSectionId, readonly DefaultItemSpec[]> = {
  documentsFinance: [
    { key: 'passport', label: '護照' },
    { key: 'visa', label: '簽證或入境資料' },
    { key: null, label: CARD_LABEL },
    { key: null, label: CASH_LABEL },
    { key: null, label: '旅遊保險證明' },
    { key: null, label: LICENSE_LABEL },
  ],
  bookingsTickets: [
    { key: null, label: '機票確認信／電子票' },
    { key: null, label: '住宿訂單確認' },
    { key: null, label: '租車訂單確認' },
    { key: null, label: '火車／巴士票' },
    { key: null, label: '景點門票／預約' },
    { key: null, label: '機場接送確認' },
  ],
  luggageGear: [
    { key: null, label: '衣物與內衣' },
    { key: null, label: '充電器／行動電源' },
    { key: null, label: '轉換插頭' },
    { key: null, label: MEDICINE_CHECKLIST_LABEL },
    { key: null, label: '盥洗用品' },
    { key: null, label: '雨具／薄外套' },
  ],
  finalChecks: [
    { key: null, label: '確認航班時間無延誤' },
    { key: null, label: '手機漫遊或 eSIM 設定' },
    { key: null, label: '下載離線地圖／行程資料' },
    { key: null, label: '告知家人行程與聯絡方式' },
    { key: null, label: '家中門窗／電器安全檢查' },
    { key: null, label: '暫停不必要的訂閱或到貨' },
    { key: null, label: PASSPORT_CARRY_LABEL },
    { key: null, label: CARD_CARRY_LABEL },
    { key: null, label: CASH_CARRY_LABEL },
    { key: null, label: DRIVER_LICENSE_CARRY_LABEL },
    { key: null, label: LICENSE_CARRY_LABEL },
  ],
};

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) {
    return null;
  }
  return value as Record<string, unknown>;
}

function createItem(
  label: string,
  options?: {
    done?: boolean;
    key?: PreTripChecklistItemKey | null;
    attachmentFileName?: string | null;
    attachmentMimeType?: string | null;
    attachmentOriginalName?: string | null;
    attachmentCaption?: string | null;
  },
): PreTripChecklistItem {
  return {
    id: createId('check'),
    key: options?.key ?? null,
    label,
    done: options?.done ?? false,
    attachmentFileName: options?.attachmentFileName ?? null,
    attachmentMimeType: options?.attachmentMimeType ?? null,
    attachmentOriginalName: options?.attachmentOriginalName ?? null,
    attachmentCaption: options?.attachmentCaption ?? null,
  };
}

export function createDefaultPreTripChecklist(): PreTripChecklist {
  return {
    sections: PRE_TRIP_CHECKLIST_SECTION_IDS.map((id) => ({
      id,
      title: PRE_TRIP_CHECKLIST_SECTION_TITLES[id],
      items: DEFAULT_ITEMS[id].map((spec) => createItem(spec.label, { key: spec.key })),
    })),
  };
}

function inferItemKey(label: string, explicit: unknown): PreTripChecklistItemKey | null {
  if (explicit === 'passport' || explicit === 'visa') {
    return explicit;
  }
  if (/護照/.test(label) && !/簽證/.test(label)) {
    return 'passport';
  }
  if (/簽證|入境/.test(label)) {
    return 'visa';
  }
  return null;
}

function parseItem(value: unknown): PreTripChecklistItem | null {
  const record = asRecord(value);
  if (!record || typeof record.id !== 'string' || record.id.length === 0) {
    return null;
  }
  if (typeof record.label !== 'string') {
    return null;
  }
  return {
    id: record.id,
    key: inferItemKey(record.label, record.key),
    label: record.label,
    done: record.done === true,
    attachmentFileName:
      typeof record.attachmentFileName === 'string' && record.attachmentFileName.length > 0
        ? record.attachmentFileName
        : null,
    attachmentMimeType:
      typeof record.attachmentMimeType === 'string' ? record.attachmentMimeType : null,
    attachmentOriginalName:
      typeof record.attachmentOriginalName === 'string' ? record.attachmentOriginalName : null,
    attachmentCaption:
      typeof record.attachmentCaption === 'string' && record.attachmentCaption.trim().length > 0
        ? record.attachmentCaption.trim()
        : null,
  };
}

function parseSection(value: unknown): PreTripChecklistSection | null {
  const record = asRecord(value);
  if (!record || typeof record.id !== 'string') {
    return null;
  }
  if (!PRE_TRIP_CHECKLIST_SECTION_IDS.includes(record.id as PreTripChecklistSectionId)) {
    return null;
  }
  const id = record.id as PreTripChecklistSectionId;
  const rawItems = Array.isArray(record.items) ? record.items : [];
  const items = rawItems
    .map((item) => parseItem(item))
    .filter((item): item is PreTripChecklistItem => item != null);
  return {
    id,
    title:
      typeof record.title === 'string' && record.title.length > 0
        ? record.title
        : PRE_TRIP_CHECKLIST_SECTION_TITLES[id],
    items,
  };
}

/** Ensure passport/visa rows, migrate document wording, and append final-carry checks. */
export function ensureRequiredChecklistItems(checklist: PreTripChecklist): PreTripChecklist {
  return {
    sections: checklist.sections.map((section) => {
      if (section.id === 'documentsFinance') {
        const items = section.items.map((item) => {
          const migrated = DOCUMENT_LABEL_MIGRATIONS[item.label];
          return migrated ? { ...item, label: migrated } : item;
        });
        const hasPassport = items.some((item) => item.key === 'passport');
        const hasVisa = items.some((item) => item.key === 'visa');
        if (!hasPassport) {
          items.unshift(createItem('護照', { key: 'passport' }));
        }
        if (!hasVisa) {
          const passportIndex = items.findIndex((item) => item.key === 'passport');
          items.splice(passportIndex + 1, 0, createItem('簽證或入境資料', { key: 'visa' }));
        }
        return { ...section, items };
      }

      if (section.id === 'finalChecks') {
        const items = [...section.items];
        for (const label of FINAL_CARRY_LABELS) {
          const already = items.some(
            (item) => item.label === label || item.label.replace(/携帶/g, '攜帶') === label,
          );
          if (!already) {
            items.push(createItem(label));
          }
        }
        return { ...section, items };
      }

      return section;
    }),
  };
}

/** Merge saved sections onto the canonical four-section skeleton. */
export function normalizePreTripChecklist(value: unknown): PreTripChecklist {
  const defaults = createDefaultPreTripChecklist();
  const record = asRecord(value);
  if (!record || !Array.isArray(record.sections)) {
    return defaults;
  }

  const byId = new Map<PreTripChecklistSectionId, PreTripChecklistSection>();
  for (const entry of record.sections) {
    const section = parseSection(entry);
    if (section) {
      byId.set(section.id, section);
    }
  }

  const merged: PreTripChecklist = {
    sections: defaults.sections.map((fallback) => {
      const saved = byId.get(fallback.id);
      if (!saved) return fallback;
      return {
        ...fallback,
        title: saved.title || fallback.title,
        items: saved.items.length > 0 ? saved.items : fallback.items,
      };
    }),
  };
  return ensureRequiredChecklistItems(merged);
}

export async function loadPreTripChecklist(): Promise<PreTripChecklist> {
  try {
    const raw = await AsyncStorage.getItem(PRE_TRIP_CHECKLIST_STORAGE_KEY);
    if (!raw) {
      return createDefaultPreTripChecklist();
    }
    return normalizePreTripChecklist(JSON.parse(raw) as unknown);
  } catch {
    return createDefaultPreTripChecklist();
  }
}

/** Settings template: labels only — check state / attachments are per-trip. */
export function asTemplateChecklist(checklist: PreTripChecklist): PreTripChecklist {
  const normalized = normalizePreTripChecklist(checklist);
  return {
    sections: normalized.sections.map((section) => ({
      ...section,
      items: section.items.map((item) => ({
        ...item,
        done: false,
        attachmentFileName: null,
        attachmentMimeType: null,
        attachmentOriginalName: null,
        attachmentCaption: null,
      })),
    })),
  };
}

/** Copy a template into a trip instance with fresh item ids and unchecked state. */
export function clonePreTripChecklist(source: PreTripChecklist): PreTripChecklist {
  const normalized = normalizePreTripChecklist(source);
  return {
    sections: normalized.sections.map((section) => ({
      id: section.id,
      title: section.title,
      items: section.items.map((item) =>
        createItem(item.label, {
          key: item.key,
          done: false,
        }),
      ),
    })),
  };
}

export function medicineChecklistLabelForTripDays(tripDayCount: number): string {
  const n = Math.max(1, Math.floor(Number.isFinite(tripDayCount) ? tripDayCount : 1));
  return `${MEDICINE_CHECKLIST_LABEL}（${n}＋2~5 天備分）`;
}

export function isMedicineChecklistLabel(label: string): boolean {
  const trimmed = label.trim();
  return trimmed === MEDICINE_CHECKLIST_LABEL || MEDICINE_ANNOTATED_RE.test(trimmed);
}

/**
 * Trip checklists annotate 「個人藥品」 with N＋2~5 spare days from trip length.
 * Settings template keeps the plain label.
 */
export function annotateChecklistMedicineForTripDays(
  checklist: PreTripChecklist,
  tripDayCount: number,
): PreTripChecklist {
  const nextLabel = medicineChecklistLabelForTripDays(tripDayCount);
  return {
    sections: checklist.sections.map((section) => ({
      ...section,
      items: section.items.map((item) =>
        isMedicineChecklistLabel(item.label) && item.label !== nextLabel
          ? { ...item, label: nextLabel }
          : item,
      ),
    })),
  };
}

/** Clone template for a trip and annotate medicine spare days from trip length. */
export function clonePreTripChecklistForTrip(
  source: PreTripChecklist,
  tripDayCount: number,
): PreTripChecklist {
  return annotateChecklistMedicineForTripDays(clonePreTripChecklist(source), tripDayCount);
}

export function countChecklistProgress(checklist: PreTripChecklist): {
  done: number;
  total: number;
} {
  let done = 0;
  let total = 0;
  for (const section of checklist.sections) {
    for (const item of section.items) {
      total += 1;
      if (item.done) done += 1;
    }
  }
  return { done, total };
}

export async function savePreTripChecklist(checklist: PreTripChecklist): Promise<void> {
  const normalized = asTemplateChecklist(checklist);
  await AsyncStorage.setItem(PRE_TRIP_CHECKLIST_STORAGE_KEY, JSON.stringify(normalized));
}

export function updateChecklistItemLabel(
  checklist: PreTripChecklist,
  sectionId: PreTripChecklistSectionId,
  itemId: string,
  label: string,
): PreTripChecklist {
  return {
    sections: checklist.sections.map((section) =>
      section.id !== sectionId
        ? section
        : {
            ...section,
            items: section.items.map((item) => {
              if (item.id !== itemId) return item;
              // Required item labels stay fixed.
              if (isRequiredChecklistItemKey(item.key)) return item;
              return { ...item, label };
            }),
          },
    ),
  };
}

export function toggleChecklistItemDone(
  checklist: PreTripChecklist,
  sectionId: PreTripChecklistSectionId,
  itemId: string,
): PreTripChecklist {
  return {
    sections: checklist.sections.map((section) =>
      section.id !== sectionId
        ? section
        : {
            ...section,
            items: section.items.map((item) =>
              item.id === itemId ? { ...item, done: !item.done } : item,
            ),
          },
    ),
  };
}

export function addChecklistItem(
  checklist: PreTripChecklist,
  sectionId: PreTripChecklistSectionId,
  label = '',
): PreTripChecklist {
  return {
    sections: checklist.sections.map((section) =>
      section.id !== sectionId
        ? section
        : {
            ...section,
            items: [...section.items, createItem(label)],
          },
    ),
  };
}

export function removeChecklistItem(
  checklist: PreTripChecklist,
  sectionId: PreTripChecklistSectionId,
  itemId: string,
): PreTripChecklist {
  return {
    sections: checklist.sections.map((section) => {
      if (section.id !== sectionId) return section;
      const target = section.items.find((item) => item.id === itemId);
      if (target && isRequiredChecklistItemKey(target.key)) {
        return section;
      }
      return {
        ...section,
        items: section.items.filter((item) => item.id !== itemId),
      };
    }),
  };
}

export function findChecklistItem(
  checklist: PreTripChecklist,
  sectionId: PreTripChecklistSectionId,
  itemId: string,
): PreTripChecklistItem | null {
  const section = checklist.sections.find((entry) => entry.id === sectionId);
  return section?.items.find((item) => item.id === itemId) ?? null;
}

export async function resolveChecklistAttachmentUri(
  item: PreTripChecklistItem,
): Promise<string | null> {
  return resolvePrivateDocumentUri(item.attachmentFileName);
}

export function findVisaChecklistTarget(
  checklist: PreTripChecklist,
): { sectionId: PreTripChecklistSectionId; itemId: string } | null {
  for (const section of checklist.sections) {
    for (const item of section.items) {
      if (item.key === 'visa') {
        return { sectionId: section.id, itemId: item.id };
      }
    }
  }
  return null;
}

/**
 * Attach the first image/PDF from an OS share payload onto the trip's visa checklist item.
 */
export async function attachShareFileToVisaChecklist(
  checklist: PreTripChecklist,
  tripId: string,
  files: Array<{ path: string; mimeType?: string | null; fileName?: string | null }>,
  options?: { caption?: string },
): Promise<PreTripChecklist> {
  const target = findVisaChecklistTarget(checklist);
  if (!target) {
    throw new Error('此行程沒有簽證檢查項目');
  }
  const accepted = files.find((file) => Boolean(file?.path));
  if (!accepted) {
    throw new Error('電子簽證請分享圖檔、截圖或 PDF');
  }
  const mime = (accepted.mimeType ?? '').toLowerCase();
  const nameHint = `${accepted.fileName ?? ''} ${accepted.path}`;
  const looksPdf =
    mime === 'application/pdf' ||
    mime === 'com.adobe.pdf' ||
    /\.pdf(\?|#|$)/i.test(nameHint);
  const looksImage =
    !mime ||
    mime.startsWith('image/') ||
    mime.startsWith('public.') ||
    /\.(png|jpe?g|heic|webp)(\?|#|$)/i.test(nameHint);
  if (!looksPdf && !looksImage && mime && !isAcceptedPrivateDocumentMime(mime)) {
    throw new Error('電子簽證請分享圖檔、截圖或 PDF');
  }
  const inferredMime = looksPdf
    ? 'application/pdf'
    : isAcceptedPrivateDocumentMime(mime)
      ? mime
      : 'image/jpeg';
  return attachFileToChecklistItem(
    checklist,
    target.sectionId,
    target.itemId,
    tripId,
    {
      uri: accepted.path,
      mimeType: inferredMime,
      name: accepted.fileName ?? (looksPdf ? 'visa.pdf' : 'visa.jpg'),
    },
    options,
  );
}

export async function attachFileToChecklistItem(
  checklist: PreTripChecklist,
  sectionId: PreTripChecklistSectionId,
  itemId: string,
  tripId: string,
  asset: { uri: string; mimeType?: string | null; name?: string | null },
  options?: { caption?: string },
): Promise<PreTripChecklist> {
  const current = findChecklistItem(checklist, sectionId, itemId);
  if (!current) {
    throw new Error('找不到檢查項目');
  }
  if (current.key !== 'visa') {
    throw new Error('僅簽證項目可附加檔案');
  }

  const mimeType = asset.mimeType ?? null;
  if (mimeType && !isAcceptedPrivateDocumentMime(mimeType)) {
    throw new Error('僅支援 PDF 或圖檔（例如電子簽證、Visit Japan Web QR Code）');
  }
  const inferredMime =
    mimeType ??
    (extensionForMime(null, asset.name) === 'pdf' ? 'application/pdf' : 'image/jpeg');
  const ext = extensionForMime(inferredMime, asset.name);
  const storedFileName = `checklist-visa-${tripId}-${itemId}.${ext}`;

  const privateDocs = await import('./privateDocumentsStorage');
  if (current.attachmentFileName) {
    await privateDocs.deletePrivateStoredFile(current.attachmentFileName);
  }
  await privateDocs.storePrivateFileFromUri(asset.uri, storedFileName);

  return {
    sections: checklist.sections.map((section) =>
      section.id !== sectionId
        ? section
        : {
            ...section,
            items: section.items.map((item) =>
              item.id === itemId
                ? {
                    ...item,
                    attachmentFileName: storedFileName,
                    attachmentMimeType: inferredMime,
                    attachmentOriginalName: asset.name ?? item.attachmentOriginalName,
                    attachmentCaption:
                      options?.caption?.trim() ||
                      item.attachmentCaption ||
                      '簽證附件',
                  }
                : item,
            ),
          },
    ),
  };
}

export async function clearChecklistItemAttachment(
  checklist: PreTripChecklist,
  sectionId: PreTripChecklistSectionId,
  itemId: string,
): Promise<PreTripChecklist> {
  const current = findChecklistItem(checklist, sectionId, itemId);
  if (!current?.attachmentFileName) {
    return checklist;
  }
  const privateDocs = await import('./privateDocumentsStorage');
  await privateDocs.deletePrivateStoredFile(current.attachmentFileName);
  return {
    sections: checklist.sections.map((section) =>
      section.id !== sectionId
        ? section
        : {
            ...section,
            items: section.items.map((item) =>
              item.id === itemId
                ? {
                    ...item,
                    attachmentFileName: null,
                    attachmentMimeType: null,
                    attachmentOriginalName: null,
                    attachmentCaption: null,
                  }
                : item,
            ),
          },
    ),
  };
}
