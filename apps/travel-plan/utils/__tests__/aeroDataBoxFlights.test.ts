import {
  normalizeFlightNumber,
  parseAeroDataBoxFlightLegs,
  pickPreferredFlightLeg,
  resolveFlightLookupDate,
} from '../aeroDataBoxFlights';

describe('aeroDataBoxFlights', () => {
  it('normalizes flight numbers', () => {
    expect(normalizeFlightNumber('ci 106')).toBe('CI106');
  });

  it('parses nested scheduledTime.local / utc (current AeroDataBox shape)', () => {
    const legs = parseAeroDataBoxFlightLegs(
      [
        {
          number: 'CI 106',
          status: 'Expected',
          departure: {
            airport: {
              iata: 'TPE',
              name: 'Taipei Taiwan Taoyuan',
              shortName: 'Taiwan Taoyuan',
              timeZone: 'Asia/Taipei',
            },
            scheduledTime: {
              utc: '2026-11-21 08:25Z',
              local: '2026-11-21 16:25+08:00',
            },
          },
          arrival: {
            airport: {
              iata: 'NRT',
              shortName: 'Narita',
              timeZone: 'Asia/Tokyo',
            },
            scheduledTime: {
              utc: '2026-11-21 11:30Z',
              local: '2026-11-21 20:30+09:00',
            },
          },
        },
      ],
      'CI106',
    );

    expect(legs).toHaveLength(1);
    expect(legs[0]?.flightNumber).toBe('CI106');
    expect(legs[0]?.departureAirportCode).toBe('TPE');
    expect(legs[0]?.arrivalAirportCode).toBe('NRT');
    expect(legs[0]?.departureAirportLabel).toBe('TPE 桃園國際機場');
    expect(legs[0]?.arrivalAirportLabel).toBe('NRT 成田國際機場');
    expect(legs[0]?.departureTimeZone).toBe('Asia/Taipei');
    expect(legs[0]?.arrivalTimeZone).toBe('Asia/Tokyo');
    expect(legs[0]?.departureAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
    expect(legs[0]?.arrivalAt).toMatch(/^\d{4}-\d{2}-\d{2}T/);
  });

  it('still parses legacy flat scheduledTimeLocal fields', () => {
    const legs = parseAeroDataBoxFlightLegs(
      [
        {
          number: 'CI 106',
          departure: {
            airport: { iata: 'TPE' },
            scheduledTimeLocal: '2026-12-01 08:00+08:00',
          },
          arrival: {
            airport: { iata: 'NRT' },
            scheduledTimeLocal: '2026-12-01 12:10+09:00',
          },
        },
      ],
      'CI106',
    );
    expect(legs).toHaveLength(1);
    expect(legs[0]?.arrivalAirportCode).toBe('NRT');
  });

  it('prefers Taiwan / Japan legs when multiple are returned', () => {
    const picked = pickPreferredFlightLeg([
      {
        flightNumber: 'XX1',
        departureAt: '2026-12-01T00:00:00.000Z',
        arrivalAt: '2026-12-01T02:00:00.000Z',
        departureAirportCode: 'LAX',
        departureAirportLabel: 'LAX',
        arrivalAirportCode: 'JFK',
        arrivalAirportLabel: 'JFK',
        departureTimeZone: 'America/Los_Angeles',
        arrivalTimeZone: 'America/New_York',
        status: null,
      },
      {
        flightNumber: 'CI106',
        departureAt: '2026-12-01T00:00:00.000Z',
        arrivalAt: '2026-12-01T04:00:00.000Z',
        departureAirportCode: 'TPE',
        departureAirportLabel: 'TPE 桃園國際機場',
        arrivalAirportCode: 'NRT',
        arrivalAirportLabel: 'NRT 成田國際機場',
        departureTimeZone: 'Asia/Taipei',
        arrivalTimeZone: 'Asia/Tokyo',
        status: null,
      },
    ]);
    expect(picked?.departureAirportCode).toBe('TPE');
  });

  it('resolves lookup date from departure or today', () => {
    expect(resolveFlightLookupDate('2026-12-05T01:00:00.000Z')).toMatch(/^\d{4}-\d{2}-\d{2}$/);
    expect(resolveFlightLookupDate(null, new Date('2026-11-14T12:00:00+08:00'))).toBe('2026-11-14');
  });
});
