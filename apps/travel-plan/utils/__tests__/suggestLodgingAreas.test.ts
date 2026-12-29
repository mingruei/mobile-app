import { createTrip, createTripDay } from '../tripFactory';
import {
  formatStayDayRange,
  suggestLodgingAreas,
  suggestedStayForDay,
} from '../suggestLodgingAreas';
import type { Trip } from '../../types/trip';

const KITAKYUSHU_PLACES = [
  { placeId: '1', label: 'Higashishiiyano Falls', latitude: 33.3593664, longitude: 131.3837744 },
  { placeId: '2', label: '浮羽神社', latitude: 33.3230626, longitude: 130.7917414 },
  { placeId: '3', label: 'Yoshii Shirakabe-dori Street', latitude: 33.342418, longitude: 130.7580472 },
  { placeId: '4', label: '達摩天婦羅定食 吉塚本店', latitude: 33.6024281, longitude: 130.4225716 },
  { placeId: '5', label: '大宰府展示館', latitude: 33.513746, longitude: 130.516151 },
  { placeId: '6', label: 'Yame Tea', latitude: 33.2385212, longitude: 130.6010123 },
  { placeId: '7', label: '九州歷史資料館', latitude: 33.4388244, longitude: 130.5581653 },
  { placeId: '8', label: '博多歷史館', latitude: 33.5927825, longitude: 130.4107805 },
  { placeId: '9', label: '博多町家文化館', latitude: 33.5937248, longitude: 130.4114777 },
  { placeId: '10', label: '7-Eleven Oita', latitude: 33.2416676, longitude: 131.6099756 },
  { placeId: '11', label: '豐後二見之浦', latitude: 33.0439677, longitude: 131.9274297 },
  { placeId: '12', label: 'Ito-koku History Museum', latitude: 33.5363813, longitude: 130.2518996 },
  { placeId: '13', label: '大野城 百間石垣', latitude: 33.5430803, longitude: 130.5208162 },
  { placeId: '14', label: '櫛田神社', latitude: 33.5929546, longitude: 130.4104589 },
  { placeId: '15', label: 'Sakurai Futamigaura', latitude: 33.640495, longitude: 130.1964802 },
  { placeId: '16', label: '皿倉山纜車', latitude: 33.8566786, longitude: 130.7964484 },
  { placeId: '17', label: 'Furen Limestone Cave', latitude: 33.010474, longitude: 131.735239 },
  { placeId: '18', label: '中津炸雞森山', latitude: 33.5821378, longitude: 131.1839286 },
  { placeId: '19', label: '由布岳の風景', latitude: 33.2629147, longitude: 131.3924711 },
  { placeId: '20', label: '豆田町商店街', latitude: 33.3265308, longitude: 130.9363678 },
  { placeId: '21', label: '門司港懷舊', latitude: 33.9462036, longitude: 130.9630099 },
  { placeId: '22', label: '福岡城', latitude: 33.5852452, longitude: 130.3832159 },
  { placeId: '23', label: '佐伯城跡', latitude: 32.9601131, longitude: 131.8897854 },
  { placeId: '24', label: '中津城', latitude: 33.6066688, longitude: 131.1864099 },
  { placeId: '25', label: '岡城跡', latitude: 32.9682641, longitude: 131.4063448 },
  { placeId: '26', label: '府内城跡', latitude: 33.2404817, longitude: 131.6114392 },
];

function tripWithDays(
  dayCount: number,
  options?: { roundTripFuk?: boolean },
): Trip {
  const trip = createTrip('住宿區域');
  if (options?.roundTripFuk) {
    trip.flight.arrivalAirportCode = 'FUK';
    trip.flight.arrivalAirportLabel = '福岡機場';
    trip.returnFlight.departureAirportCode = 'FUK';
    trip.returnFlight.departureAirportLabel = '福岡機場';
    trip.carRental.pickupPlace = {
      placeId: 'airport:FUK',
      label: '福岡機場',
      latitude: 33.5859,
      longitude: 130.451,
    };
  }
  trip.days = Array.from({ length: dayCount }, (_, i) =>
    createTripDay(`2026-12-${String(i + 1).padStart(2, '0')}`, {
      lodgingPlace: null,
    }),
  );
  return trip;
}

function assignedDayCounts(
  assignments: Array<number | 'pending' | null>,
  dayCount: number,
) {
  const counts = Array.from({ length: dayCount }, () => 0);
  for (const value of assignments) {
    if (typeof value === 'number' && value >= 0 && value < dayCount) {
      counts[value] += 1;
    }
  }
  return counts;
}

describe('suggestLodgingAreas', () => {
  it('formats consecutive stay days', () => {
    expect(formatStayDayRange([0])).toBe('Day 1');
    expect(formatStayDayRange([0, 1, 2])).toBe('Day 1–3');
  });

  it('suggests stay areas and assigns nearby places without writing hotels', () => {
    const trip = tripWithDays(4);
    const places = [
      { placeId: 'a', label: '博多歷史館', latitude: 33.5928, longitude: 130.4108 },
      { placeId: 'b', label: '福岡城', latitude: 33.5852, longitude: 130.3832 },
      { placeId: 'c', label: '櫛田神社', latitude: 33.593, longitude: 130.4105 },
      { placeId: 'd', label: '府内城跡', latitude: 33.2405, longitude: 131.6114 },
      { placeId: 'e', label: '7-Eleven Oita', latitude: 33.2417, longitude: 131.61 },
    ];

    const result = suggestLodgingAreas(trip, places);
    expect(result.stays.length).toBeGreaterThanOrEqual(2);
    expect(result.stays.every((stay) => stay.areaLabel.endsWith('一帶'))).toBe(
      true,
    );
    expect(result.assignments.filter((value) => typeof value === 'number').length).toBe(
      5,
    );
    expect(trip.days.every((day) => day.lodgingPlace == null)).toBe(true);
    expect(suggestedStayForDay(result.stays, 0)?.areaLabel).toBeTruthy();
  });

  it('keeps the return-flight day free of overnight area nights', () => {
    const trip = tripWithDays(3, { roundTripFuk: true });
    const places = [
      { placeId: 'a', label: '博多歷史館', latitude: 33.5928, longitude: 130.4108 },
      { placeId: 'b', label: '福岡城', latitude: 33.5852, longitude: 130.3832 },
      { placeId: 'c', label: '門司港懷舊', latitude: 33.9462, longitude: 130.963 },
    ];
    const result = suggestLodgingAreas(trip, places);
    const nightDays = result.stays.flatMap((stay) => stay.nightDayIndexes);
    expect(nightDays).not.toContain(2);
    expect(Math.max(...nightDays)).toBeLessThan(2);
  });

  it('spreads a 12-day Kitakyushu list across stay areas', () => {
    const trip = tripWithDays(12, { roundTripFuk: true });
    const result = suggestLodgingAreas(trip, KITAKYUSHU_PLACES);
    const counts = assignedDayCounts(result.assignments, 12);
    const usedDays = counts.filter((n) => n > 0).length;
    const nightDays = result.stays.flatMap((stay) => stay.nightDayIndexes);

    expect(result.stays.length).toBeGreaterThanOrEqual(2);
    expect(nightDays).not.toContain(11);
    expect(usedDays).toBeGreaterThanOrEqual(8);
    expect(counts.slice(1, 11).some((n) => n > 0)).toBe(true);
    expect(counts.every((n) => n <= 8)).toBe(true);
    expect(counts[0]).toBeLessThanOrEqual(5);
    expect(trip.days.every((day) => day.lodgingPlace == null)).toBe(true);

    const lastStay = result.stays[result.stays.length - 1];
    expect(lastStay).toBeTruthy();
    expect(
      haversineNearFukuoka(lastStay!.centroid.latitude, lastStay!.centroid.longitude),
    ).toBe(true);
    expect(counts[11]).toBeGreaterThan(0);
    expect(counts[9]! + counts[10]!).toBeGreaterThan(0);
  });

  it('keeps late-arrival day 1 and early-return last day light', () => {
    const trip = tripWithDays(4, { roundTripFuk: true });
    trip.flight.arrivalTimeZone = 'Asia/Tokyo';
    trip.flight.arrivalAt = '2026-12-01T16:10:00+09:00';
    trip.returnFlight.departureTimeZone = 'Asia/Tokyo';
    trip.returnFlight.departureAt = '2026-12-04T13:00:00+09:00';
    trip.returnFlight.checkInAt = '2026-12-04T11:00:00+09:00';

    const result = suggestLodgingAreas(trip, KITAKYUSHU_PLACES);
    const counts = assignedDayCounts(result.assignments, 4);
    expect(result.dayWindows[0]?.startMinutes).toBe(16 * 60 + 10 + 90);
    expect(counts[0]).toBeLessThanOrEqual(1);
    expect(result.dayWindows[3]?.endMinutes).toBe(11 * 60);
    expect(counts[3]).toBeLessThanOrEqual(1);
    expect(counts[1]! + counts[2]!).toBeGreaterThan(counts[0]! + counts[3]!);
  });
});

function haversineNearFukuoka(latitude: number, longitude: number): boolean {
  const dLat = latitude - 33.5902;
  const dLng = longitude - 130.4017;
  return Math.sqrt(dLat * dLat + dLng * dLng) < 0.55;
}
