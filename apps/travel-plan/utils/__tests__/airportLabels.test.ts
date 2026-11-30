import { formatAirportLabel, timeZoneLabelZh } from '../airportLabels';
import { formatDisplayDateTimeInZone } from '../formatTime';

describe('airportLabels', () => {
  it('formats IATA with Traditional Chinese name', () => {
    expect(
      formatAirportLabel({
        iata: 'TPE',
        shortName: 'Taiwan Taoyuan',
      }),
    ).toBe('TPE 桃園國際機場');
    expect(formatAirportLabel({ iata: 'NRT', shortName: 'Narita' })).toBe('NRT 成田國際機場');
    expect(formatAirportLabel({ iata: 'HSG', shortName: 'Saga' })).toBe('HSG 佐賀機場');
  });

  it('falls back to English when Chinese is unknown', () => {
    expect(formatAirportLabel({ iata: 'ZZZ', shortName: 'Somewhere' })).toBe('ZZZ Somewhere');
  });

  it('maps common time zones to Chinese labels', () => {
    expect(timeZoneLabelZh('Asia/Tokyo')).toBe('日本時間');
    expect(timeZoneLabelZh('Asia/Taipei')).toBe('台北時間');
  });
});

describe('formatDisplayDateTimeInZone', () => {
  it('shows airport-local wall clock with GMT+N marker only', () => {
    // 2026-11-21 11:30Z = 20:30 in Asia/Tokyo (GMT+9)
    const tokyo = formatDisplayDateTimeInZone(
      '2026-11-21T11:30:00.000Z',
      'Asia/Tokyo',
    );
    expect(tokyo).toContain('20:30');
    expect(tokyo).toContain('GMT+9');
    expect(tokyo).not.toContain('日本時間');

    // Same instant = 19:30 in Asia/Taipei (GMT+8)
    const taipei = formatDisplayDateTimeInZone(
      '2026-11-21T11:30:00.000Z',
      'Asia/Taipei',
    );
    expect(taipei).toContain('19:30');
    expect(taipei).toContain('GMT+8');
    expect(taipei).not.toContain('台北時間');
  });
});
