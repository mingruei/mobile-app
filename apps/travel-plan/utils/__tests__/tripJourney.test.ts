import type { PlaceRef } from '../../types/place';
import { createDayStop, createTrip, createTripDay } from '../tripFactory';
import {
  collectJourneyPlaces,
  dayIndexForDate,
  matchNearestJourneyPlace,
  resolveTripJourneyPhase,
  shouldFocusPreTripChecklist,
  shouldTrackJourneyGps,
} from '../tripJourney';
import { parseTrip } from '../tripStorage';

const place = (label: string, lat: number, lng: number): PlaceRef => ({
  placeId: `p:${label}`,
  label,
  latitude: lat,
  longitude: lng,
});

describe('tripJourney', () => {
  it('resolves prep / on_trip / after by date', () => {
    const trip = { startDate: '2026-11-28', endDate: '2026-11-30', journeyActive: true };
    expect(resolveTripJourneyPhase(trip, '2026-11-27')).toBe('prep');
    expect(resolveTripJourneyPhase(trip, '2026-11-28')).toBe('on_trip');
    expect(resolveTripJourneyPhase(trip, '2026-11-30')).toBe('on_trip');
    expect(resolveTripJourneyPhase(trip, '2026-12-01')).toBe('after');
  });

  it('focuses checklist on/before start when journey active', () => {
    const trip = { startDate: '2026-11-28', endDate: '2026-11-30', journeyActive: true };
    expect(shouldFocusPreTripChecklist(trip, '2026-11-27')).toBe(true);
    expect(shouldFocusPreTripChecklist(trip, '2026-11-28')).toBe(true);
    expect(shouldFocusPreTripChecklist(trip, '2026-11-29')).toBe(false);
    expect(
      shouldFocusPreTripChecklist({ ...trip, journeyActive: false }, '2026-11-27'),
    ).toBe(false);
  });

  it('tracks GPS from start through end when journey active', () => {
    const trip = { startDate: '2026-11-28', endDate: '2026-11-30', journeyActive: true };
    expect(shouldTrackJourneyGps(trip, '2026-11-27')).toBe(false);
    expect(shouldTrackJourneyGps(trip, '2026-11-28')).toBe(true);
    expect(shouldTrackJourneyGps(trip, '2026-11-30')).toBe(true);
    expect(shouldTrackJourneyGps(trip, '2026-12-01')).toBe(false);
  });

  it('matches nearest place preferring today\'s day', () => {
    const trip = createTrip('測試');
    const near = place('近', 43.06, 141.35);
    const farSameDay = place('遠同日', 43.08, 141.37);
    const nearerOtherDay = place('他日更近', 43.0601, 141.3501);
    trip.days = [
      createTripDay('2026-11-28', { stops: [createDayStop(near), createDayStop(farSameDay)] }),
      createTripDay('2026-11-29', { stops: [createDayStop(nearerOtherDay)] }),
    ];
    const places = collectJourneyPlaces(trip);
    expect(places).toHaveLength(3);
    expect(dayIndexForDate(trip, '2026-11-28')).toBe(0);

    const match = matchNearestJourneyPlace(
      places,
      { latitude: 43.06005, longitude: 141.35005 },
      { preferDayIndex: 0, maxKm: 5 },
    );
    expect(match?.target.label).toBe('近');
  });

  it('parses journeyActive default false', () => {
    const parsed = parseTrip({ id: 't1', title: '舊' });
    expect(parsed?.journeyActive).toBe(false);
    const active = parseTrip({ id: 't2', title: '進行', journeyActive: true });
    expect(active?.journeyActive).toBe(true);
  });
});
