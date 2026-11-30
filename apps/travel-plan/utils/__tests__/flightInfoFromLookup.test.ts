import { emptyFlight } from '../tripFactory';
import { applyFlightLookupToInfo, suggestRemindDepartAt } from '../flightInfoFromLookup';

describe('flightInfoFromLookup', () => {
  it('suggests remind time 3 hours before departure', () => {
    expect(suggestRemindDepartAt('2026-12-01T10:00:00.000Z')).toBe('2026-12-01T07:00:00.000Z');
  });

  it('merges lookup fields and keeps existing remind when set', () => {
    const current = emptyFlight();
    current.remindDepartAt = '2026-12-01T05:00:00.000Z';
    const next = applyFlightLookupToInfo(current, {
      flightNumber: 'CI106',
      departureAt: '2026-12-01T10:00:00.000Z',
      arrivalAt: '2026-12-01T14:00:00.000Z',
      departureAirportCode: 'TPE',
      departureAirportLabel: 'TPE 桃園',
      arrivalAirportCode: 'NRT',
      arrivalAirportLabel: 'NRT 成田',
      departureTimeZone: 'Asia/Taipei',
      arrivalTimeZone: 'Asia/Tokyo',
      status: 'Expected',
    });
    expect(next.flightNumber).toBe('CI106');
    expect(next.departureAirportCode).toBe('TPE');
    expect(next.arrivalAirportCode).toBe('NRT');
    expect(next.remindDepartAt).toBe('2026-12-01T05:00:00.000Z');
  });
});
