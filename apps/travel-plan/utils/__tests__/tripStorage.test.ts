import { createTrip, createDayStop, createTripDay } from '../tripFactory';
import { parseTrip, parseTrips, serializeTrips } from '../tripStorage';

describe('tripStorage', () => {
  it('round-trips a full overseas self-drive trip', () => {
    const trip = createTrip('北海道');
    trip.transferToAirport.mode = 'rideshare';
    trip.transferToAirport.company = '機場接送';
    trip.transferToAirport.parkingPlace = {
      placeId: 'park',
      label: 'P4',
      latitude: 25.0,
      longitude: 121.0,
    };

    trip.flight.flightNumber = 'CI106';
    trip.flight.remindDepartAt = '2026-11-20T05:30:00.000Z';
    trip.carRental.itineraryTravelMode = 'drive';
    trip.carRental.company = 'Times';
    trip.carRental.pickupPlace = {
      placeId: 'p1',
      label: '新千歲',
      latitude: 42.7,
      longitude: 141.6,
    };
    trip.days = [
      createTripDay('2026-11-20', {
        stops: [
          createDayStop(
            { placeId: 'a', label: 'A', latitude: 1, longitude: 2 },
            { dwellMinutes: 30 },
          ),
        ],
        lodgingPlace: { placeId: 'b', label: 'B Hotel', latitude: 3, longitude: 4 },
        legs: [
          {
            durationSeconds: 3600,
            distanceMeters: 50000,
            fetchedAt: '2026-11-01T00:00:00.000Z',
          },
        ],
      }),
    ];

    const raw = serializeTrips([trip]);
    const parsed = parseTrips(raw);
    expect(parsed).toHaveLength(1);
    expect(parsed[0]?.title).toBe('北海道');
    expect(parsed[0]?.transferToAirport.mode).toBe('rideshare');
    expect(parsed[0]?.transferToAirport.parkingPlace?.label).toBe('P4');
    expect(parsed[0]?.flight.flightNumber).toBe('CI106');
    expect(parsed[0]?.carRental.itineraryTravelMode).toBe('drive');
    expect(parsed[0]?.preTripChecklist.sections).toHaveLength(4);
    expect(parsed[0]?.preTripChecklist.sections[0]?.items.length).toBeGreaterThan(0);
    expect(parsed[0]?.days[0]?.stops).toHaveLength(1);
    expect(parsed[0]?.days[0]?.lodgingPlace?.label).toBe('B Hotel');
    expect(parsed[0]?.days[0]?.avoidTolls).toBe(false);
    expect(parsed[0]?.days[0]?.legs[0]?.durationSeconds).toBe(3600);
  });

  it('round-trips avoidTolls per day', () => {
    const trip = createTrip('避開收費');
    trip.days = [
      createTripDay('2026-11-20', {
        avoidTolls: true,
        lodgingPlace: { placeId: 'h', label: 'H', latitude: 1, longitude: 2 },
      }),
    ];
    const parsed = parseTrips(serializeTrips([trip]));
    expect(parsed[0]?.days[0]?.avoidTolls).toBe(true);
  });

  it('migrates legacy isLodging last stop into lodgingPlace', () => {
    const parsed = parseTrip({
      id: 'legacy-lodging',
      title: '舊住宿',
      days: [
        {
          id: 'd1',
          date: '2026-11-20',
          startTime: null,
          stops: [
            {
              id: 's1',
              place: { placeId: 'a', label: '景點', latitude: 1, longitude: 2 },
              dwellMinutes: 60,
              notes: '買伴手禮',
              isLodging: false,
            },
            {
              id: 's2',
              place: { placeId: 'h', label: '舊飯店', latitude: 3, longitude: 4 },
              dwellMinutes: 0,
              isLodging: true,
            },
          ],
          legs: [null],
        },
      ],
    });
    expect(parsed?.days[0]?.stops).toHaveLength(1);
    expect(parsed?.days[0]?.stops[0]?.place.label).toBe('景點');
    expect(parsed?.days[0]?.stops[0]?.notes).toBe('買伴手禮');
    expect(parsed?.days[0]?.lodgingPlace?.label).toBe('舊飯店');
    expect(parsed?.days[0]?.legs).toHaveLength(1);
  });

  it('parses time_block stops without a place', () => {
    const parsed = parseTrip({
      id: 'tb',
      title: '時段',
      days: [
        {
          id: 'd1',
          date: '2026-11-20',
          startTime: '09:00',
          stops: [
            {
              id: 'b1',
              kind: 'time_block',
              title: '午餐',
              areaLabel: '狸小路周邊',
              dwellMinutes: 90,
              notes: '想吃湯咖哩',
            },
            {
              id: 's1',
              kind: 'place',
              place: { placeId: 'a', label: '景點', latitude: 1, longitude: 2 },
              dwellMinutes: 60,
            },
          ],
          legs: [null],
        },
      ],
    });
    expect(parsed?.days[0]?.stops).toHaveLength(2);
    expect(parsed?.days[0]?.stops[0]).toMatchObject({
      kind: 'time_block',
      place: null,
      title: '午餐',
      areaLabel: '狸小路周邊',
      dwellMinutes: 90,
      notes: '想吃湯咖哩',
    });
    expect(parsed?.days[0]?.stops[1]?.kind).toBe('place');
    expect(parsed?.days[0]?.stops[1]?.place?.label).toBe('景點');
  });

  it('defaults legacy transfers without mode to rideshare', () => {
    const parsed = parseTrip({
      id: 'legacy',
      title: '舊資料',
      transferToAirport: { company: 'Uber' },
    });
    expect(parsed?.transferToAirport.mode).toBe('rideshare');
    expect(parsed?.transferToAirport.company).toBe('Uber');
    expect(parsed?.transferToAirport.friendName).toBe('');
  });

  it('defaults missing returnFlight and transferFromAirport for older backups', () => {
    const parsed = parseTrip({
      id: 'legacy-v1',
      title: '舊行程',
      flight: { flightNumber: 'CI106' },
    });
    expect(parsed?.returnFlight.flightNumber).toBe('');
    expect(parsed?.returnFlight.remindDepartAt).toBeNull();
    expect(parsed?.transferFromAirport.mode).toBe('rideshare');
    expect(parsed?.transferFromAirport.company).toBe('');
  });

  it('infers startDate/endDate from days when missing on older backups', () => {
    const parsed = parseTrip({
      id: 'legacy-dates',
      title: '舊行程',
      days: [
        { id: 'd1', date: '2026-11-20', startTime: null, stops: [], legs: [] },
        { id: 'd2', date: '2026-11-22', startTime: null, stops: [], legs: [] },
      ],
    });
    expect(parsed?.startDate).toBe('2026-11-20');
    expect(parsed?.endDate).toBe('2026-11-22');
  });

  it('round-trips return flight and leave-airport transfer', () => {
    const trip = createTrip('回程測試');
    trip.returnFlight.flightNumber = 'CI105';
    trip.returnFlight.departureAirportCode = 'CTS';
    trip.returnFlight.arrivalAirportCode = 'TPE';
    trip.transferFromAirport.mode = 'friend';
    trip.transferFromAirport.friendName = '阿明';

    const parsed = parseTrips(serializeTrips([trip]));
    expect(parsed[0]?.returnFlight.flightNumber).toBe('CI105');
    expect(parsed[0]?.returnFlight.departureAirportCode).toBe('CTS');
    expect(parsed[0]?.transferFromAirport.mode).toBe('friend');
    expect(parsed[0]?.transferFromAirport.friendName).toBe('阿明');
  });


  it('returns empty array for invalid JSON', () => {
    expect(parseTrips('{')).toEqual([]);
    expect(parseTrips('null')).toEqual([]);
  });

  it('fills default checklist when legacy trip omits it', () => {
    const parsed = parseTrip({
      id: 'legacy-1',
      title: '舊行程',
      days: [],
    });
    expect(parsed?.preTripChecklist.sections).toHaveLength(4);
    expect(parsed?.preTripChecklist.sections[0]?.title).toBe('證件與財務');
  });

  it('rejects trips without id', () => {
    expect(parseTrip({ title: 'x' })).toBeNull();
  });
});
