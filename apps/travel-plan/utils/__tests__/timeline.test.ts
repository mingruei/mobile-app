import {
  createDayStop,
  createTimeBlockStop,
  createTrip,
  createTripDay,
} from '../tripFactory';
import {
  buildDayTimeline,
  formatStopDepartureLabel,
  formatStopTimeLabel,
} from '../timeline';

describe('timeline', () => {
  it('builds stop and leg rows with lodging as fixed last place', () => {
    const trip = createTrip('test');
    trip.carRental.itineraryTravelMode = 'drive';
    trip.carRental.pickupAt = '2026-11-20T10:00:00.000+08:00';
    const stopA = createDayStop(
      { placeId: 'a', label: '點A', latitude: 1, longitude: 1 },
      { dwellMinutes: 60 },
    );
    trip.days = [
      createTripDay('2026-11-20', {
        stops: [stopA],
        lodgingPlace: { placeId: 'b', label: '點B', latitude: 2, longitude: 2 },
        legs: [
          {
            durationSeconds: 1800,
            distanceMeters: 20000,
            fetchedAt: '2026-11-01T00:00:00.000Z',
          },
        ],
      }),
    ];

    const rows = buildDayTimeline(trip, trip.days[0]!.id);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({
      kind: 'stop',
      label: '點A',
      isLodging: false,
      isDayStart: false,
      isAirport: false,
    });
    expect(rows[1]).toMatchObject({
      kind: 'leg',
      durationLabel: '30 分',
      travelMode: 'drive',
      legIndex: 0,
    });
    expect(rows[2]).toMatchObject({ kind: 'stop', label: '點B', isLodging: true });

    if (rows[0]?.kind === 'stop') {
      expect(formatStopTimeLabel(rows[0])).toMatch(/^\d{2}:\d{2}$/);
    }
  });

  it('starts day 1 from rental pickup with departure time and no dwell', () => {
    const trip = createTrip('test');
    trip.carRental.itineraryTravelMode = 'drive';
    trip.carRental.pickupAt = '2026-11-20T10:00:00.000+08:00';
    trip.carRental.pickupPlace = {
      placeId: 'pickup',
      label: '取車櫃台',
      latitude: 0,
      longitude: 0,
    };
    const sight = createDayStop(
      { placeId: 's1', label: '景點', latitude: 1, longitude: 1 },
      { dwellMinutes: 60 },
    );
    trip.days = [
      createTripDay('2026-11-20', {
        stops: [sight],
        lodgingPlace: { placeId: 'h', label: '飯店', latitude: 2, longitude: 2 },
        legs: [
          {
            durationSeconds: 900,
            distanceMeters: 8000,
            fetchedAt: '2026-11-01T00:00:00.000Z',
          },
          {
            durationSeconds: 1200,
            distanceMeters: 10000,
            fetchedAt: '2026-11-01T00:00:00.000Z',
          },
        ],
      }),
    ];

    const rows = buildDayTimeline(trip, trip.days[0]!.id);
    expect(rows).toHaveLength(5);
    expect(rows[0]).toMatchObject({
      kind: 'stop',
      label: '取車櫃台',
      isDayStart: true,
      dwellLabel: '出發',
    });
    if (rows[0]?.kind === 'stop') {
      expect(formatStopTimeLabel(rows[0])).toBe('10:00');
      expect(rows[0].departure?.getTime()).toBe(rows[0].arrival?.getTime());
    }
    expect(rows[2]).toMatchObject({ kind: 'stop', label: '景點', isDayStart: false });
    expect(rows[4]).toMatchObject({ kind: 'stop', label: '飯店', isLodging: true });
  });

  it('starts day 1 after round-trip arrival airport exit when later than pickup', () => {
    const trip = createTrip('test');
    trip.carRental.itineraryTravelMode = 'drive';
    trip.carRental.pickupAt = '2026-11-20T10:00:00.000+08:00';
    trip.carRental.pickupPlace = {
      placeId: 'pickup',
      label: '取車櫃台',
      latitude: 35.55,
      longitude: 139.78,
    };
    trip.flight.arrivalAirportCode = 'HND';
    trip.flight.arrivalAt = '2026-11-20T14:00:00.000+08:00';
    trip.returnFlight.departureAirportCode = 'HND';
    trip.returnFlight.departureAt = '2026-11-22T18:00:00.000+08:00';
    const sight = createDayStop(
      { placeId: 's1', label: '景點', latitude: 35.68, longitude: 139.76 },
      { dwellMinutes: 60 },
    );
    trip.days = [
      createTripDay('2026-11-20', {
        stops: [sight],
        lodgingPlace: { placeId: 'h', label: '飯店', latitude: 35.68, longitude: 139.76 },
        legs: [
          {
            durationSeconds: 900,
            distanceMeters: 8000,
            fetchedAt: '2026-11-01T00:00:00.000Z',
          },
          {
            durationSeconds: 1200,
            distanceMeters: 10000,
            fetchedAt: '2026-11-01T00:00:00.000Z',
          },
        ],
      }),
      createTripDay('2026-11-21'),
      createTripDay('2026-11-22'),
    ];

    const rows = buildDayTimeline(trip, trip.days[0]!.id);
    expect(rows[0]).toMatchObject({ kind: 'stop', label: '取車櫃台', isDayStart: true });
    if (rows[0]?.kind === 'stop') {
      expect(formatStopTimeLabel(rows[0])).toBe('15:30');
    }
  });

  it('shows travel time from day-1 pickup straight to hotel check-in', () => {
    const trip = createTrip('test');
    trip.carRental.itineraryTravelMode = 'drive';
    trip.carRental.pickupAt = '2026-11-20T10:00:00.000+08:00';
    trip.carRental.pickupPlace = {
      placeId: 'pickup',
      label: '取車櫃台',
      latitude: 35.55,
      longitude: 139.78,
    };
    trip.days = [
      createTripDay('2026-11-20', {
        stops: [],
        lodgingPlace: { placeId: 'h', label: '飯店', latitude: 35.68, longitude: 139.76 },
        legs: [
          {
            durationSeconds: 2400,
            distanceMeters: 18000,
            fetchedAt: '2026-11-01T00:00:00.000Z',
            travelMode: 'drive',
          },
        ],
        legTravelModes: ['drive'],
      }),
    ];

    const rows = buildDayTimeline(trip, trip.days[0]!.id);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toMatchObject({
      kind: 'stop',
      label: '取車櫃台',
      isDayStart: true,
    });
    expect(rows[1]).toMatchObject({
      kind: 'leg',
      durationLabel: '40 分',
      isLodgingBridge: false,
    });
    expect(rows[2]).toMatchObject({ kind: 'stop', label: '飯店', isLodging: true });
  });

  it('keeps 無需移動 only when continuing at the same hotel with no stops', () => {
    const trip = createTrip('test');
    const hotel = { placeId: 'h1', label: '同飯店', latitude: 1, longitude: 1 };
    trip.days = [
      createTripDay('2026-11-20', {
        lodgingPlace: hotel,
        legs: [],
      }),
      createTripDay('2026-11-21', {
        startTime: '09:00',
        stops: [],
        lodgingPlace: hotel,
        legs: [null],
        legTravelModes: ['drive'],
      }),
    ];

    const rows = buildDayTimeline(trip, trip.days[1]!.id);
    expect(rows).toHaveLength(3);
    expect(rows[1]).toMatchObject({
      kind: 'leg',
      durationLabel: '無需移動',
      isLodgingBridge: true,
    });
  });

  it('starts day 2 from previous lodging before sightseeing', () => {
    const trip = createTrip('test');
    const hotel = { placeId: 'h1', label: '第一晚飯店', latitude: 1, longitude: 1 };
    const sight = createDayStop(
      { placeId: 's1', label: '景點', latitude: 2, longitude: 2 },
      { dwellMinutes: 90 },
    );
    const hotel2 = { placeId: 'h2', label: '第二晚飯店', latitude: 3, longitude: 3 };
    trip.days = [
      createTripDay('2026-11-20', {
        lodgingPlace: hotel,
        legs: [],
      }),
      createTripDay('2026-11-21', {
        startTime: '09:00',
        stops: [sight],
        lodgingPlace: hotel2,
        legs: [
          {
            durationSeconds: 1200,
            distanceMeters: 10000,
            fetchedAt: '2026-11-01T00:00:00.000Z',
          },
          {
            durationSeconds: 1800,
            distanceMeters: 15000,
            fetchedAt: '2026-11-01T00:00:00.000Z',
          },
        ],
      }),
    ];

    const rows = buildDayTimeline(trip, trip.days[1]!.id);
    expect(rows).toHaveLength(5);
    expect(rows[0]).toMatchObject({
      kind: 'stop',
      label: '第一晚飯店',
      isDayStart: true,
      dwellLabel: '出發',
    });
    expect(rows[1]).toMatchObject({ kind: 'leg', durationLabel: '20 分' });
    expect(rows[2]).toMatchObject({ kind: 'stop', label: '景點', isDayStart: false });
    expect(rows[3]).toMatchObject({ kind: 'leg', durationLabel: '30 分' });
    expect(rows[4]).toMatchObject({ kind: 'stop', label: '第二晚飯店', isLodging: true });
  });

  it('returns to the same hotel when continuing lodging', () => {
    const trip = createTrip('test');
    const hotel = { placeId: 'h1', label: '續住飯店', latitude: 1, longitude: 1 };
    const sight = createDayStop(
      { placeId: 's1', label: '景點', latitude: 2, longitude: 2 },
      { dwellMinutes: 60 },
    );
    trip.days = [
      createTripDay('2026-11-20', { lodgingPlace: hotel, legs: [] }),
      createTripDay('2026-11-21', {
        startTime: '09:00',
        stops: [sight],
        lodgingPlace: hotel,
        legs: [
          {
            durationSeconds: 600,
            distanceMeters: 5000,
            fetchedAt: '2026-11-01T00:00:00.000Z',
          },
          {
            durationSeconds: 900,
            distanceMeters: 6000,
            fetchedAt: '2026-11-01T00:00:00.000Z',
          },
        ],
      }),
    ];

    const rows = buildDayTimeline(trip, trip.days[1]!.id);
    expect(rows).toHaveLength(5);
    expect(rows[0]).toMatchObject({
      kind: 'stop',
      label: '續住飯店',
      isDayStart: true,
    });
    expect(rows[2]).toMatchObject({ kind: 'stop', label: '景點' });
    expect(rows[4]).toMatchObject({
      kind: 'stop',
      label: '續住飯店',
      isLodging: true,
      isDayStart: false,
    });
  });

  it('ends last day at return airport with computed arrival and check-in hint', () => {
    const trip = createTrip('test');
    const hotel = { placeId: 'h1', label: '飯店', latitude: 1, longitude: 1 };
    const sight = createDayStop(
      { placeId: 's1', label: '景點', latitude: 2, longitude: 2 },
      { dwellMinutes: 60 },
    );
    trip.returnFlight.flightNumber = 'CI105';
    trip.returnFlight.departureAirportCode = 'CTS';
    trip.returnFlight.departureAirportLabel = '新千歲機場';
    trip.returnFlight.checkInAt = '2026-11-22T14:00:00.000+09:00';
    trip.days = [
      createTripDay('2026-11-21', { lodgingPlace: hotel, legs: [] }),
      createTripDay('2026-11-22', {
        startTime: '09:00',
        stops: [sight],
        lodgingPlace: { placeId: 'should-ignore', label: '不應出現', latitude: 9, longitude: 9 },
        legs: [
          {
            durationSeconds: 600,
            distanceMeters: 4000,
            fetchedAt: '2026-11-01T00:00:00.000Z',
          },
          {
            durationSeconds: 1800,
            distanceMeters: 20000,
            fetchedAt: '2026-11-01T00:00:00.000Z',
          },
        ],
      }),
    ];

    const rows = buildDayTimeline(trip, trip.days[1]!.id);
    expect(rows[0]).toMatchObject({ kind: 'stop', label: '飯店', isDayStart: true });
    expect(rows[2]).toMatchObject({ kind: 'stop', label: '景點' });
    expect(rows[4]).toMatchObject({
      kind: 'stop',
      label: '新千歲機場',
      isAirport: true,
      isLodging: false,
      dwellLabel: '航站',
    });
    if (rows[4]?.kind === 'stop') {
      // 09:00 start → +10 分路段 → 景點停留 60 分 → +30 分路段 = 10:40 到達
      expect(formatStopTimeLabel(rows[4])).toBe('10:40');
      expect(rows[4].suggestedCheckInAt?.toISOString()).toBe(
        new Date('2026-11-22T14:00:00.000+09:00').toISOString(),
      );
    }
  });

  it('returns empty when day missing', () => {
    const trip = createTrip();
    expect(buildDayTimeline(trip, 'missing')).toEqual([]);
  });

  it('inserts time_block without consuming a routed leg', () => {
    const trip = createTrip('test');
    trip.carRental.itineraryTravelMode = 'drive';
    const lunch = createTimeBlockStop({
      title: '午餐',
      areaLabel: '狸小路周邊',
      dwellMinutes: 90,
    });
    const sight = createDayStop(
      { placeId: 'a', label: '景點A', latitude: 1, longitude: 1 },
      { dwellMinutes: 60 },
    );
    trip.days = [
      createTripDay('2026-11-20', {
        startTime: '09:00',
        stops: [lunch, sight],
        lodgingPlace: { placeId: 'h', label: '飯店', latitude: 2, longitude: 2 },
        legs: [
          {
            durationSeconds: 1200,
            distanceMeters: 5000,
            fetchedAt: '2026-11-01T00:00:00.000Z',
          },
        ],
      }),
    ];

    const rows = buildDayTimeline(trip, trip.days[0]!.id);
    const block = rows.find((row) => row.kind === 'stop' && row.isTimeBlock);
    expect(block).toMatchObject({
      kind: 'stop',
      label: '午餐（狸小路周邊）',
      isTimeBlock: true,
      place: null,
    });
    if (block?.kind === 'stop') {
      expect(formatStopTimeLabel(block)).toBe('09:00');
      expect(formatStopDepartureLabel(block)).toBe('10:30');
      expect(block.dwellLabel).toContain('時段');
    }

    const gaps = rows.filter((row) => row.kind === 'leg' && row.isTimeBlockGap);
    expect(gaps.length).toBeGreaterThanOrEqual(1);
    expect(gaps.every((row) => row.kind === 'leg' && row.legIndex === -1)).toBe(true);

    const routed = rows.filter(
      (row) => row.kind === 'leg' && !row.isTimeBlockGap && !row.isLodgingBridge,
    );
    expect(routed).toHaveLength(1);
    expect(routed[0]).toMatchObject({ kind: 'leg', legIndex: 0, durationLabel: '20 分' });
  });

  it('converts dwell into departure and shifts later stops when departure is overridden', () => {
    const trip = createTrip('test');
    trip.carRental.itineraryTravelMode = 'drive';
    const sightA = createDayStop(
      { placeId: 'a', label: 'A', latitude: 1, longitude: 1 },
      { dwellMinutes: 60 },
    );
    const sightB = createDayStop(
      { placeId: 'b', label: 'B', latitude: 2, longitude: 2 },
      { dwellMinutes: 30 },
    );
    trip.days = [
      createTripDay('2026-11-20', {
        startTime: '09:00',
        stops: [sightA, sightB],
        lodgingPlace: { placeId: 'h', label: 'H', latitude: 3, longitude: 3 },
        legs: [
          {
            durationSeconds: 1800,
            distanceMeters: 10000,
            fetchedAt: '2026-11-01T00:00:00.000Z',
          },
          {
            durationSeconds: 600,
            distanceMeters: 4000,
            fetchedAt: '2026-11-01T00:00:00.000Z',
          },
        ],
      }),
    ];

    const baseline = buildDayTimeline(trip, trip.days[0]!.id);
    const stopA = baseline.find((row) => row.kind === 'stop' && row.label === 'A');
    const stopB = baseline.find((row) => row.kind === 'stop' && row.label === 'B');
    expect(stopA?.kind).toBe('stop');
    if (stopA?.kind === 'stop') {
      expect(formatStopTimeLabel(stopA)).toBe('09:00');
      expect(formatStopDepartureLabel(stopA)).toBe('10:00');
    }
    expect(stopB?.kind).toBe('stop');
    if (stopB?.kind === 'stop') {
      // A leaves 10:00 + 30 分路段 = 10:30 arrive B
      expect(formatStopTimeLabel(stopB)).toBe('10:30');
      expect(formatStopDepartureLabel(stopB)).toBe('11:00');
    }

    sightA.departureOverride = '2026-11-20T11:00:00.000+08:00';
    const shifted = buildDayTimeline(trip, trip.days[0]!.id);
    const shiftedB = shifted.find((row) => row.kind === 'stop' && row.label === 'B');
    expect(shiftedB?.kind).toBe('stop');
    if (shiftedB?.kind === 'stop') {
      // A leaves 11:00 + 30 分 = 11:30 arrive B
      expect(formatStopTimeLabel(shiftedB)).toBe('11:30');
      expect(formatStopDepartureLabel(shiftedB)).toBe('12:00');
    }
  });
});


