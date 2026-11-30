import AsyncStorage from '@react-native-async-storage/async-storage';

import {
  HOME_PLACE_STORAGE_KEY,
  loadHomePlace,
  parseHomePlace,
  saveHomePlace,
} from '../homePlaceStorage';

describe('homePlaceStorage', () => {
  beforeEach(async () => {
    await AsyncStorage.clear();
  });

  it('parses a valid home place', () => {
    expect(
      parseHomePlace({
        placeId: 'home-1',
        label: '住家',
        latitude: 25.03,
        longitude: 121.56,
        formattedAddress: '台北市',
      }),
    ).toEqual({
      placeId: 'home-1',
      label: '住家',
      latitude: 25.03,
      longitude: 121.56,
      formattedAddress: '台北市',
    });
  });

  it('rejects incomplete place payloads', () => {
    expect(parseHomePlace({ placeId: 'x' })).toBeNull();
    expect(parseHomePlace(null)).toBeNull();
  });

  it('round-trips home place through AsyncStorage', async () => {
    const place = {
      placeId: 'home-1',
      label: '永和住家',
      latitude: 25.0,
      longitude: 121.5,
      formattedAddress: null,
    };
    await saveHomePlace(place);
    await expect(loadHomePlace()).resolves.toEqual(place);
    const raw = await AsyncStorage.getItem(HOME_PLACE_STORAGE_KEY);
    expect(raw).toContain('永和住家');
  });

  it('clears home place when saving null', async () => {
    await saveHomePlace({
      placeId: 'home-1',
      label: '住家',
      latitude: 1,
      longitude: 2,
    });
    await saveHomePlace(null);
    await expect(loadHomePlace()).resolves.toBeNull();
  });
});
