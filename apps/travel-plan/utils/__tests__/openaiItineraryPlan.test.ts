import { createTrip, createTripDay } from '../tripFactory';
import { assignPlacesToDayCorridors } from '../itineraryGeoAssign';
import {
  buildItineraryPlanPrompt,
  mergeGeoPlanWithAiDwells,
  normalizeMultiDayItineraryPlan,
} from '../openaiItineraryPlan';
import { applyKmlItineraryPlan } from '../applyKmlItineraryPlan';

describe('openaiItineraryPlan normalize', () => {
  it('keeps valid assignments and fills missing places', () => {
    const plan = normalizeMultiDayItineraryPlan(
      {
        days: [
          {
            dayIndex: 0,
            stops: [
              { placeIndex: 0, dwellMinutes: 90, notes: '早' },
              { placeIndex: 99, dwellMinutes: 30 },
              { placeIndex: 0, dwellMinutes: 30 },
            ],
          },
          {
            dayIndex: 1,
            stops: [{ placeIndex: 2, dwellMinutes: 10 }],
          },
        ],
      },
      3,
      2,
    );

    expect(plan.days).toHaveLength(2);
    expect(plan.days[0]!.stops.map((s) => s.placeIndex)).toEqual(
      expect.arrayContaining([0, 1]),
    );
    expect(plan.days[1]!.stops.some((s) => s.placeIndex === 2)).toBe(true);
    const dwell2 = plan.days[1]!.stops.find((s) => s.placeIndex === 2)?.dwellMinutes;
    expect(dwell2).toBe(15);
  });

  it('builds a prompt with fixed geo corridors and place indexes', () => {
    const trip = createTrip('北海道');
    trip.days = [
      createTripDay('2026-11-23', {
        lodgingPlace: { placeId: 'h', label: '飯店', latitude: 43.06, longitude: 141.35 },
      }),
      createTripDay('2026-11-24', {
        lodgingPlace: { placeId: 'h2', label: '小樽宿', latitude: 43.19, longitude: 141.0 },
      }),
    ];
    trip.carRental.pickupPlace = {
      placeId: 'p',
      label: '取車',
      latitude: 42.78,
      longitude: 141.69,
    };
    const places = [
      { placeId: 'kml:1', label: '時計台', latitude: 43.06, longitude: 141.35 },
    ];
    const geo = assignPlacesToDayCorridors(trip, places);
    const { user, system } = buildItineraryPlanPrompt(trip, places, geo);
    expect(system).toContain('FIXED');
    expect(user).toContain('Day 0');
    expect(user).toContain('placeIndex 0');
    expect(user).toContain('取車');
    expect(user).toContain('corridorEnd');
  });

  it('keeps geo day membership when merging AI dwells', () => {
    const geo = {
      days: [
        {
          dayIndex: 0,
          stops: [{ placeIndex: 1, dwellMinutes: 60, notes: '' }],
        },
        {
          dayIndex: 1,
          stops: [{ placeIndex: 0, dwellMinutes: 60, notes: '' }],
        },
      ],
    };
    const merged = mergeGeoPlanWithAiDwells(
      geo,
      {
        days: [
          {
            dayIndex: 0,
            stops: [{ placeIndex: 0, dwellMinutes: 90, notes: '錯日' }],
          },
          {
            dayIndex: 1,
            stops: [{ placeIndex: 1, dwellMinutes: 30, notes: '' }],
          },
        ],
      },
      2,
    );
    expect(merged.days[0]!.stops.map((s) => s.placeIndex)).toEqual([1]);
    expect(merged.days[0]!.stops[0]?.dwellMinutes).toBe(30);
    expect(merged.days[1]!.stops.map((s) => s.placeIndex)).toEqual([0]);
    expect(merged.days[1]!.stops[0]?.dwellMinutes).toBe(90);
  });
});

describe('applyKmlItineraryPlan', () => {
  it('overwrites stops per day and keeps lodging', () => {
    const trip = createTrip('test');
    const lodging = { placeId: 'h', label: '飯店', latitude: 1, longitude: 1 };
    trip.days = [
      createTripDay('2026-11-23', {
        lodgingPlace: lodging,
        stops: [
          {
            id: 'old',
            place: { placeId: 'x', label: '舊點', latitude: 9, longitude: 9 },
            dwellMinutes: 30,
            isLodging: false,
            arrivalOverride: null,
            departureOverride: null,
            notes: '',
          },
        ],
      }),
      createTripDay('2026-11-24', { lodgingPlace: lodging }),
    ];
    const places = [
      { placeId: 'kml:a', label: 'A', latitude: 2, longitude: 2 },
      { placeId: 'kml:b', label: 'B', latitude: 3, longitude: 3 },
    ];
    const next = applyKmlItineraryPlan(trip, places, {
      days: [
        { dayIndex: 0, stops: [{ placeIndex: 0, dwellMinutes: 45, notes: '' }] },
        { dayIndex: 1, stops: [{ placeIndex: 1, dwellMinutes: 80, notes: '下午' }] },
      ],
    });

    expect(next.days[0]!.lodgingPlace?.placeId).toBe('h');
    expect(next.days[0]!.stops).toHaveLength(1);
    expect(next.days[0]!.stops[0]?.place.label).toBe('A');
    expect(next.days[0]!.stops[0]?.dwellMinutes).toBe(45);
    expect(next.days[1]!.stops[0]?.place.label).toBe('B');
    expect(next.days[1]!.stops[0]?.notes).toBe('下午');
  });
});
