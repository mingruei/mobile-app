import { autoPlanItinerary } from '../autoPlanItinerary';
import { haversineKm, planningDayAnchors } from '../itineraryGeoAssign';
import { applySuggestedStayAreasToTrip } from '../suggestLodgingAreas';
import { createTrip, createTripDay } from '../tripFactory';

const PLACES = [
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

function trip12(withFirstLodging: boolean) {
  const trip = createTrip('北九州12日');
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
  const fukuoka = {
    placeId: 'h-fuk',
    label: '福岡住宿',
    latitude: 33.5902,
    longitude: 130.4017,
  };
  trip.days = Array.from({ length: 12 }, (_, i) =>
    createTripDay(`2026-12-${String(i + 1).padStart(2, '0')}`, {
      lodgingPlace: withFirstLodging && i === 0 ? fukuoka : null,
    }),
  );
  return trip;
}

function assignedDayCounts(assignments: Array<number | 'pending' | null>) {
  const counts = Array.from({ length: 12 }, () => 0);
  for (const value of assignments) {
    if (typeof value === 'number' && value >= 0 && value < 12) {
      counts[value] += 1;
    }
  }
  return counts;
}

describe('auto plan spreads across a 12-day trip', () => {
  it('fills missing lodging corridors instead of only using day 1 and day 12', () => {
    const trip = trip12(true);
    const anchors = planningDayAnchors(trip);
    expect(anchors.every((anchor) => anchor.start != null && anchor.end != null)).toBe(
      true,
    );

    const result = autoPlanItinerary(trip, PLACES);
    const counts = assignedDayCounts(result.assignments);
    const usedDays = counts.filter((n) => n > 0).length;
    const middleUsed = counts.slice(1, 11).some((n) => n > 0);

    expect(usedDays).toBeGreaterThanOrEqual(8);
    expect(middleUsed).toBe(true);
    expect(counts[0]).toBeLessThanOrEqual(8);
    expect(counts[11]).toBeLessThanOrEqual(8);
    expect(counts[0] === 8 && counts[11] === 8 && counts.slice(1, 11).every((n) => n === 0)).toBe(
      false,
    );
  });

  it('still spreads when no lodging is set yet', () => {
    const trip = trip12(false);
    const result = autoPlanItinerary(trip, PLACES);
    const counts = assignedDayCounts(result.assignments);
    expect(counts.filter((n) => n > 0).length).toBeGreaterThanOrEqual(8);
    expect(counts.slice(1, 11).some((n) => n > 0)).toBe(true);
  });

  it('plans lodging first so a day does not jump Oita to Kurume then restart from Oita', () => {
    const trip = trip12(false);
    const result = autoPlanItinerary(trip, PLACES);
    expect(result.stays.length).toBeGreaterThanOrEqual(2);

    const plannedTrip = applySuggestedStayAreasToTrip(trip, result.stays);
    const anchors = planningDayAnchors(plannedTrip);
    for (let dayIndex = 1; dayIndex < 12; dayIndex += 1) {
      const previousStay = plannedTrip.days[dayIndex - 1]?.lodgingPlace;
      expect(previousStay).toBeTruthy();
      expect(anchors[dayIndex]?.start?.placeId).toBe(previousStay?.placeId);
    }

    const oitaPlaces = new Set(['7-Eleven Oita', '府内城跡', '岡城跡']);
    const kurumePlaces = new Set([
      '浮羽神社',
      'Yoshii Shirakabe-dori Street',
      'Yame Tea',
    ]);
    for (let day = 0; day < 12; day += 1) {
      const names = PLACES.filter((_, index) => result.assignments[index] === day).map(
        (place) => place.label,
      );
      const hasOita = names.some((name) => oitaPlaces.has(name));
      const hasKurume = names.some((name) => kurumePlaces.has(name));
      expect(hasOita && hasKurume).toBe(false);
    }

    for (let day = 0; day < 12; day += 1) {
      const dayPlaces = PLACES.filter((_, index) => result.assignments[index] === day);
      const start = anchors[day]?.start;
      const end = anchors[day]?.end;
      if (!start || !end || dayPlaces.length === 0) continue;
      for (const place of dayPlaces) {
        const nearStay =
          haversineKm(place, start) <= 70 || haversineKm(place, end) <= 70;
        expect(nearStay).toBe(true);
      }
    }
  });
});
