import { createTrip, createTripDay } from '../tripFactory';
import {
  assignPlacesToDayCorridors,
  distanceToSegmentKm,
  planningDayAnchors,
} from '../itineraryGeoAssign';

describe('itineraryGeoAssign', () => {
  it('scores points on a corridor near the segment', () => {
    const start = { latitude: 43.0, longitude: 141.0 };
    const end = { latitude: 43.0, longitude: 142.0 };
    const mid = { latitude: 43.0, longitude: 141.5 };
    const far = { latitude: 44.5, longitude: 141.5 };
    const on = distanceToSegmentKm(mid, start, end);
    const off = distanceToSegmentKm(far, start, end);
    expect(on.distanceKm).toBeLessThan(5);
    expect(on.t).toBeGreaterThan(0.4);
    expect(on.t).toBeLessThan(0.6);
    expect(off.distanceKm).toBeGreaterThan(on.distanceKm);
  });

  it('assigns a place between two lodgings to the move day', () => {
    const trip = createTrip('廊道');
    const hotelA = { placeId: 'a', label: '札幌宿', latitude: 43.06, longitude: 141.35 };
    const hotelB = { placeId: 'b', label: '小樽宿', latitude: 43.19, longitude: 140.99 };
    trip.carRental.pickupPlace = {
      placeId: 'cts',
      label: '新千歲',
      latitude: 42.78,
      longitude: 141.69,
    };
    trip.days = [
      createTripDay('2026-11-23', { lodgingPlace: hotelA }),
      createTripDay('2026-11-24', { lodgingPlace: hotelB }),
    ];

    // Roughly between Sapporo and Otaru.
    const between = {
      placeId: 'kml:mid',
      label: '中間景點',
      latitude: 43.12,
      longitude: 141.17,
    };
    // Near airport → hotel A corridor.
    const nearAirport = {
      placeId: 'kml:air',
      label: '機場附近',
      latitude: 42.85,
      longitude: 141.6,
    };

    const plan = assignPlacesToDayCorridors(trip, [between, nearAirport]);
    expect(plan.days[0]!.stops.map((s) => s.placeIndex)).toContain(1);
    expect(plan.days[1]!.stops.map((s) => s.placeIndex)).toContain(0);
  });

  it('uses outbound arrival airport as day0 start when pickup missing', () => {
    const trip = createTrip('航班');
    trip.carRental.itineraryTravelMode = 'transit';
    trip.carRental.pickupPlace = null;
    trip.flight.arrivalAirportCode = 'CTS';
    trip.flight.arrivalAirportLabel = '新千歲空港';
    trip.days = [
      createTripDay('2026-11-23', {
        lodgingPlace: { placeId: 'h', label: '札幌', latitude: 43.06, longitude: 141.35 },
      }),
    ];
    const anchors = planningDayAnchors(trip);
    expect(anchors[0]?.start?.label).toContain('新千歲');
    expect(anchors[0]?.start?.latitude).toBeCloseTo(42.7752, 2);
  });
});
