import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  loadTripSharedDocumentsState,
  normalizeTripSharedDocumentsState,
  saveTripSharedDocumentsState,
} from '../tripSharedDocumentsStorage';

describe('tripSharedDocumentsStorage', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it('normalizes empty payloads', () => {
    expect(normalizeTripSharedDocumentsState(null)).toEqual({ documents: [] });
  });

  it('persists shared document metadata', async () => {
    await saveTripSharedDocumentsState({
      documents: [
        {
          id: 'sdoc_1',
          tripId: 'trip_1',
          slot: { kind: 'flightBoth' },
          title: '機票確認',
          storedFileName: 'sdoc_1.txt',
          mimeType: 'text/plain',
          originalName: 'share.txt',
          previewText: 'Booking ref ABC123',
          createdAt: '2026-11-17T00:00:00.000Z',
        },
      ],
    });
    const loaded = await loadTripSharedDocumentsState();
    expect(loaded.documents).toHaveLength(1);
    expect(loaded.documents[0]?.title).toBe('機票確認');
    expect(loaded.documents[0]?.tripId).toBe('trip_1');
  });
});
