import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  PRIVATE_DATA_EXCLUDED_FROM_TRIP_SHARE,
  PRIVATE_DOCUMENTS_STORAGE_KEY,
  createCustomPrivateDocument,
  createDefaultPrivateDocumentsState,
  extensionForMime,
  isAcceptedPrivateDocumentMime,
  loadPrivateDocumentsState,
  normalizePrivateDocumentsState,
  savePrivateDocumentsState,
} from '../privateDocumentsStorage';

describe('privateDocumentsStorage', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it('marks private data as excluded from trip share/backup', () => {
    expect(PRIVATE_DATA_EXCLUDED_FROM_TRIP_SHARE).toBe(true);
  });

  it('defaults to a passport slot', () => {
    const state = createDefaultPrivateDocumentsState();
    expect(state.documents).toHaveLength(1);
    expect(state.documents[0]?.kind).toBe('passport');
    expect(state.documents[0]?.label).toBe('護照');
    expect(state.documents[0]?.storedFileName).toBeNull();
  });

  it('reinserts passport when missing from saved payload', () => {
    const normalized = normalizePrivateDocumentsState({
      documents: [createCustomPrivateDocument('駕照')],
    });
    expect(normalized.documents[0]?.kind).toBe('passport');
    expect(normalized.documents.some((doc) => doc.label === '駕照')).toBe(true);
  });

  it('accepts pdf and image mime types only', () => {
    expect(isAcceptedPrivateDocumentMime('application/pdf')).toBe(true);
    expect(isAcceptedPrivateDocumentMime('image/jpeg')).toBe(true);
    expect(isAcceptedPrivateDocumentMime('image/png')).toBe(true);
    expect(isAcceptedPrivateDocumentMime('text/plain')).toBe(false);
    expect(extensionForMime('application/pdf')).toBe('pdf');
    expect(extensionForMime('image/png', 'scan.PNG')).toBe('png');
  });

  it('round-trips metadata through AsyncStorage', async () => {
    const state = createDefaultPrivateDocumentsState();
    state.documents.push({
      ...createCustomPrivateDocument('健保卡'),
      storedFileName: 'abc.jpg',
      mimeType: 'image/jpeg',
      originalName: 'card.jpg',
      updatedAt: '2026-11-16T00:00:00.000Z',
    });
    await savePrivateDocumentsState(state);
    const loaded = await loadPrivateDocumentsState();
    expect(loaded.documents).toHaveLength(2);
    expect(loaded.documents[1]?.label).toBe('健保卡');
    expect(loaded.documents[1]?.storedFileName).toBe('abc.jpg');
    const raw = await AsyncStorage.getItem(PRIVATE_DOCUMENTS_STORAGE_KEY);
    expect(raw).toContain('健保卡');
  });
});
