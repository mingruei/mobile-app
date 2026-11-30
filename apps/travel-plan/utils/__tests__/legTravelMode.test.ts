import { emptyRental } from '../tripFactory';
import {
  defaultLegTravelMode,
  hasCarRental,
  parseItineraryTravelMode,
  parseLegTravelMode,
  toGoogleRoutesTravelMode,
  toMapsTravelMode,
} from '../legTravelMode';

describe('legTravelMode', () => {
  it('defaults from itineraryTravelMode on the rental section', () => {
    expect(defaultLegTravelMode({ carRental: emptyRental() })).toBe('drive');
    expect(
      defaultLegTravelMode({
        carRental: { ...emptyRental(), itineraryTravelMode: 'drive', company: 'Toyota' },
      }),
    ).toBe('drive');
    expect(
      defaultLegTravelMode({
        carRental: {
          ...emptyRental(),
          itineraryTravelMode: 'transit',
          company: 'Toyota',
        },
      }),
    ).toBe('transit');
    expect(
      hasCarRental({
        ...emptyRental(),
        pickupPlace: { placeId: 'p', label: '取車', latitude: 1, longitude: 1 },
      }),
    ).toBe(true);
  });

  it('falls back for legacy rental objects missing itineraryTravelMode', () => {
    const legacyEmpty = { ...emptyRental() };
    // @ts-expect-error simulate persisted payload before the field existed
    delete legacyEmpty.itineraryTravelMode;
    expect(defaultLegTravelMode({ carRental: legacyEmpty })).toBe('transit');

    const legacyFilled = {
      ...emptyRental(),
      company: 'Toyota',
    };
    // @ts-expect-error simulate persisted payload before the field existed
    delete legacyFilled.itineraryTravelMode;
    expect(defaultLegTravelMode({ carRental: legacyFilled })).toBe('drive');
  });

  it('parses modes and maps to Google / Maps enums', () => {
    expect(parseItineraryTravelMode('transit')).toBe('transit');
    expect(parseItineraryTravelMode('nope')).toBe(null);
    expect(parseLegTravelMode('walk')).toBe('walk');
    expect(parseLegTravelMode('nope')).toBe('drive');
    expect(toGoogleRoutesTravelMode('transit')).toBe('TRANSIT');
    expect(toGoogleRoutesTravelMode('walk')).toBe('WALK');
    expect(toMapsTravelMode('walk')).toBe('walking');
  });
});
