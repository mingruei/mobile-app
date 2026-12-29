import { autoPlanItinerary } from '../autoPlanItinerary';
import { suggestLodgingAreas } from '../suggestLodgingAreas';
import { createTrip, createTripDay } from '../tripFactory';

const PLACES = [
  { placeId: '1', label: '7-Eleven; Oita Niagemachi', latitude: 33.2416676, longitude: 131.6099756 },
  { placeId: '2', label: '佐伯市 歴史資料館', latitude: 32.9569633, longitude: 131.8926292 },
  { placeId: '3', label: 'Usuki Stone Buddhas', latitude: 33.0915527, longitude: 131.7623068 },
  { placeId: '4', label: 'Furen Limestone Cave', latitude: 33.010474, longitude: 131.735239 },
  { placeId: '5', label: '豐後二見之浦', latitude: 33.0439677, longitude: 131.9274297 },
  { placeId: '6', label: '佐伯城跡', latitude: 32.9601131, longitude: 131.8897854 },
  { placeId: '9', label: '中津城', latitude: 33.6066688, longitude: 131.1864099 },
  { placeId: '10', label: '中津炸雞森山', latitude: 33.5821378, longitude: 131.1839286 },
  { placeId: '11', label: '皿倉山纜車 山麓站', latitude: 33.8566786, longitude: 130.7964484 },
  { placeId: '13', label: '門司港懷舊', latitude: 33.9462036, longitude: 130.9630099 },
  { placeId: '14', label: '小倉碑文(宮本武蔵の碑)', latitude: 33.890382, longitude: 130.9143607 },
  { placeId: '19', label: '博多歷史館', latitude: 33.5927825, longitude: 130.4107805 },
  { placeId: '21', label: '大宰府展示館', latitude: 33.513746, longitude: 130.516151 },
  { placeId: '24', label: '櫛田神社', latitude: 33.5929546, longitude: 130.4104589 },
  { placeId: '25', label: '豆田町商店街', latitude: 33.3265308, longitude: 130.9363678 },
  { placeId: '26', label: '浮羽神社', latitude: 33.3230626, longitude: 130.7917414 },
  { placeId: '28', label: 'Higashishiiyano Falls', latitude: 33.3593664, longitude: 131.3837744 },
  { placeId: '29', label: '由布岳の風景', latitude: 33.2629147, longitude: 131.3924711 },
  { placeId: '31', label: 'telato', latitude: 33.2637391, longitude: 131.3569628 },
  { placeId: '32', label: '豊後森藩資料館', latitude: 33.3025206, longitude: 131.1587223 },
  { placeId: '36', label: '久留米城跡', latitude: 33.3285508, longitude: 130.5078224 },
  { placeId: '38', label: '府内城跡', latitude: 33.2404817, longitude: 131.6114392 },
  { placeId: '39', label: '岡城跡', latitude: 32.9682641, longitude: 131.4063448 },
];

function tripOitHsg() {
  const trip = createTrip('大分進佐賀出');
  trip.flight.arrivalAirportCode = 'OIT';
  trip.flight.arrivalAirportLabel = 'OIT 大分機場';
  trip.returnFlight.departureAirportCode = 'HSG';
  trip.returnFlight.departureAirportLabel = 'HSG 佐賀機場';
  trip.days = Array.from({ length: 12 }, (_, i) => {
    const date = new Date(Date.UTC(2026, 11, 30 + i));
    return createTripDay(date.toISOString().slice(0, 10), { lodgingPlace: null });
  });
  return trip;
}

function assignedDays(
  places: typeof PLACES,
  assignments: Array<number | 'pending' | null>,
  labels: readonly string[],
): number[] {
  return places
    .map((place, index) =>
      labels.includes(place.label) && typeof assignments[index] === 'number'
        ? (assignments[index] as number)
        : -1,
    )
    .filter((day) => day >= 0);
}

describe('open-jaw OIT to HSG planning', () => {
  it('keeps Yufuin nights before Kitakyushu and Fukuoka', () => {
    const result = suggestLodgingAreas(tripOitHsg(), PLACES);
    expect(result.stays.length).toBeGreaterThanOrEqual(4);

    for (let i = 1; i < result.stays.length; i += 1) {
      expect(result.stays[i]!.centroid.longitude).toBeLessThanOrEqual(
        result.stays[i - 1]!.centroid.longitude + 0.08,
      );
    }

    const westIndex = result.stays.findIndex((stay) => stay.centroid.longitude < 131.0);
    expect(westIndex).toBeGreaterThan(0);
    for (const stay of result.stays.slice(westIndex)) {
      expect(stay.centroid.longitude).toBeLessThan(131.25);
    }
  });

  it('does not send day sights back to Yufuin after reaching the west', () => {
    const result = autoPlanItinerary(tripOitHsg(), PLACES);
    const yufuinDays = assignedDays(PLACES, result.assignments, [
      '由布岳の風景',
      'telato',
      'Higashishiiyano Falls',
      '豊後森藩資料館',
    ]);
    const westDays = assignedDays(PLACES, result.assignments, [
      '皿倉山纜車 山麓站',
      '門司港懷舊',
      '博多歷史館',
      '櫛田神社',
      '久留米城跡',
    ]);
    expect(yufuinDays.length).toBeGreaterThan(0);
    expect(westDays.length).toBeGreaterThan(0);
    expect(Math.max(...yufuinDays)).toBeLessThan(Math.min(...westDays));
  });
});
