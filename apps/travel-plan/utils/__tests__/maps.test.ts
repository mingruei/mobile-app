import {
  buildGoogleMapsDrivingRouteUrl,
  buildGoogleMapsPlaceUrl,
  buildGoogleMapsRouteUrl,
  isGoogleMapsPlaceId,
  mapsEndpointParam,
} from '../maps';

const origin = {
  placeId: 'ChIJABcd1234567890',
  label: 'A',
  latitude: 25.0,
  longitude: 121.5,
};
const destination = {
  placeId: 'ChIJXYzd9876543210',
  label: 'B',
  latitude: 25.1,
  longitude: 121.6,
};

describe('maps', () => {
  it('builds a Google Maps driving URL from place names + place_id (not coords)', () => {
    const url = buildGoogleMapsDrivingRouteUrl(origin, destination);
    expect(url).toContain('https://www.google.com/maps/dir/?api=1');
    expect(url).toContain('travelmode=driving');
    expect(url).toContain(mapsEndpointParam(origin));
    expect(url).toContain(mapsEndpointParam(destination));
    expect(url).toContain('origin=A');
    expect(url).toContain('destination=B');
    expect(url).toContain('origin_place_id=ChIJABcd1234567890');
    expect(url).toContain('destination_place_id=ChIJXYzd9876543210');
    expect(url).not.toContain('25%2C121.5');
    expect(url).not.toContain('%40');
    expect(url).not.toContain('avoid=tolls');
  });

  it('prefers formattedAddress over label for the search text', () => {
    const url = buildGoogleMapsDrivingRouteUrl(
      {
        placeId: 'ChIJaddr000000000',
        label: '短名',
        formattedAddress: '北海道札幌市中央区',
        latitude: 43.0,
        longitude: 141.3,
      },
      destination,
    );
    expect(url).toContain(encodeURIComponent('北海道札幌市中央区'));
    expect(url).not.toContain('43%2C141.3');
  });

  it('appends avoid=tolls when excluding toll roads', () => {
    const url = buildGoogleMapsDrivingRouteUrl(origin, destination, { avoidTolls: true });
    expect(url).toContain('avoid=tolls');
  });

  it('builds a transit URL for airport public transport', () => {
    const url = buildGoogleMapsRouteUrl(origin, destination, 'transit');
    expect(url).toContain('travelmode=transit');
  });

  it('builds a walking URL', () => {
    const url = buildGoogleMapsRouteUrl(origin, destination, 'walking');
    expect(url).toContain('travelmode=walking');
  });

  it('builds a place search URL for parking', () => {
    const url = buildGoogleMapsPlaceUrl({
      placeId: 'ChIJpark1234567890',
      label: '機場停車場',
      latitude: 25.08,
      longitude: 121.23,
    });
    expect(url).toContain('maps/search');
    expect(url).toContain(encodeURIComponent('機場停車場'));
    expect(url).toContain('query_place_id=ChIJpark1234567890');
    expect(url).not.toContain('25.08%2C121.23');
  });

  it('does not send synthetic airport place ids; uses airport label instead', () => {
    expect(isGoogleMapsPlaceId('airport:CTS')).toBe(false);
    expect(isGoogleMapsPlaceId('ChIJxxxxxxxx')).toBe(true);

    const url = buildGoogleMapsDrivingRouteUrl(
      { placeId: 'ChIJhotel00000000', label: '飯店', latitude: 43.0, longitude: 141.3 },
      {
        placeId: 'airport:CTS',
        label: '新千歲機場',
        latitude: 42.7752,
        longitude: 141.6925,
      },
    );
    expect(url).toContain(encodeURIComponent('新千歲機場'));
    expect(url).not.toContain('destination_place_id=');
    expect(url).not.toContain('airport%3ACTS');
    expect(url).not.toContain('42.7752%2C141.6925');
  });

  it('falls back to place_id text when label and coords are missing', () => {
    const url = buildGoogleMapsDrivingRouteUrl(
      { placeId: 'ChIJonlyorigin000', label: '', latitude: 0, longitude: 0 },
      { placeId: 'ChIJonlydest00000', label: '', latitude: 0, longitude: 0 },
    );
    expect(url).toContain('origin_place_id=ChIJonlyorigin000');
    expect(url).toContain('destination_place_id=ChIJonlydest00000');
    expect(url).toContain('place_id%3AChIJonlyorigin000');
  });

  it('falls back to coordinates only when there is no name or place_id', () => {
    const param = mapsEndpointParam({
      placeId: '',
      label: '',
      latitude: 42.7752,
      longitude: 141.6925,
    });
    expect(param).toBe(encodeURIComponent('42.7752,141.6925'));
  });
});
