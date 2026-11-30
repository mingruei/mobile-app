/**
 * Personal private vault (IDs, passport scans, etc.).
 * Stored outside trip data so trip share / backup can exclude this block.
 */
export type PrivateDocumentKind = 'passport' | 'custom';

export type PrivateDocument = {
  id: string;
  kind: PrivateDocumentKind;
  /** Display name — passport defaults to 護照; custom is user-editable. */
  label: string;
  /** File name inside the private documents directory; null = no file yet. */
  storedFileName: string | null;
  mimeType: string | null;
  originalName: string | null;
  updatedAt: string | null;
};

export type PrivateDocumentsState = {
  documents: PrivateDocument[];
};
