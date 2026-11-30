import { createTrip } from '../tripFactory';
import {
  kmlPlaceToPlaceRef,
  kmlPlacesToPlaceRefs,
  parseKmlPlaces,
  progressAlongAxis,
  sortKmlPlacesAlongAxis,
  sortKmlPlacesEastToWestSouthToNorth,
  sortKmlPlacesForTrip,
  KmlParseError,
} from '../kmlPlaces';

const MINIMAL_KML = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <Placemark>
      <name>札幌時計台</name>
      <description>經典景點</description>
      <Point>
        <coordinates>141.3535,43.0621,0</coordinates>
      </Point>
    </Placemark>
    <Placemark>
      <name><![CDATA[小樽運河]]></name>
      <Point>
        <coordinates>
          140.9976,43.1907
        </coordinates>
      </Point>
    </Placemark>
  </Document>
</kml>`;

const MY_MAPS_STYLE = `<?xml version="1.0" encoding="UTF-8"?>
<kml xmlns="http://www.opengis.net/kml/2.2">
  <Document>
    <name>北海道</name>
    <Folder>
      <Placemark>
        <name>白い恋人パーク</name>
        <description><![CDATA[巧克力工廠]]></description>
        <styleUrl>#icon-1899</styleUrl>
        <Point>
          <coordinates>141.2708,43.0889,0</coordinates>
        </Point>
      </Placemark>
      <Placemark>
        <name>路線</name>
        <LineString>
          <coordinates>141.0,43.0 141.1,43.1</coordinates>
        </LineString>
      </Placemark>
    </Folder>
  </Document>
</kml>`;

describe('kmlPlaces', () => {
  it('parses placemarks with names and coordinates in document order', () => {
    const places = parseKmlPlaces(MINIMAL_KML);
    expect(places).toHaveLength(2);
    expect(places[0]).toMatchObject({
      name: '札幌時計台',
      description: '經典景點',
      latitude: 43.0621,
      longitude: 141.3535,
    });
    expect(places[1]?.name).toBe('小樽運河');
    expect(places[1]?.latitude).toBeCloseTo(43.1907, 4);
  });

  it('parses My Maps style KML and skips LineString-only placemarks', () => {
    const places = parseKmlPlaces(MY_MAPS_STYLE);
    expect(places).toHaveLength(1);
    expect(places[0]?.name).toBe('白い恋人パーク');
  });

  it('dedupes near-identical coordinates', () => {
    const xml = `<?xml version="1.0"?><kml><Document>
      <Placemark><name>A</name><Point><coordinates>141.0,43.0,0</coordinates></Point></Placemark>
      <Placemark><name>B</name><Point><coordinates>141.0000001,43.0000001,0</coordinates></Point></Placemark>
    </Document></kml>`;
    expect(parseKmlPlaces(xml)).toHaveLength(1);
  });

  it('throws on empty or invalid input', () => {
    expect(() => parseKmlPlaces('')).toThrow(KmlParseError);
    expect(() => parseKmlPlaces('<html></html>')).toThrow(KmlParseError);
    expect(() =>
      parseKmlPlaces('<?xml version="1.0"?><kml><Document></Document></kml>'),
    ).toThrow(/沒有可匯入/);
  });

  it('converts to PlaceRef with synthetic kml placeId', () => {
    const places = parseKmlPlaces(MINIMAL_KML);
    const refs = kmlPlacesToPlaceRefs(places);
    expect(refs[0]?.placeId.startsWith('kml:')).toBe(true);
    expect(refs[0]?.label).toBe('札幌時計台');
    expect(kmlPlaceToPlaceRef(places[0]!).formattedAddress).toBe('經典景點');
  });

  it('sorts east→west then south→north', () => {
    const sorted = sortKmlPlacesEastToWestSouthToNorth([
      { name: '西邊偏北', description: null, latitude: 44, longitude: 140 },
      { name: '東邊偏南', description: null, latitude: 42, longitude: 142 },
      { name: '東邊偏北', description: null, latitude: 43, longitude: 142 },
    ]);
    expect(sorted.map((place) => place.name)).toEqual([
      '東邊偏南',
      '東邊偏北',
      '西邊偏北',
    ]);
  });

  it('sorts along outbound arrival → return departure airport axis', () => {
    // CTS (southeast) → AKJ Asahikawa (northwest-ish of CTS? AKJ is north-northeast)
    // CTS: 42.7752, 141.6925 — AKJ: 43.6708, 142.4475
    const trip = createTrip();
    trip.flight.arrivalAirportCode = 'CTS';
    trip.flight.arrivalAirportLabel = '新千歲';
    trip.returnFlight.departureAirportCode = 'AKJ';
    trip.returnFlight.departureAirportLabel = '旭川';

    const nearCts = {
      name: '近新千歲',
      description: null,
      latitude: 42.9,
      longitude: 141.75,
    };
    const nearAkj = {
      name: '近旭川',
      description: null,
      latitude: 43.5,
      longitude: 142.3,
    };
    const mid = {
      name: '中段',
      description: null,
      latitude: 43.2,
      longitude: 142.0,
    };

    const sorted = sortKmlPlacesForTrip([nearAkj, mid, nearCts], trip);
    expect(sorted.map((place) => place.name)).toEqual([
      '近新千歲',
      '中段',
      '近旭川',
    ]);

    const axisStart = { latitude: 42.7752, longitude: 141.6925 };
    const axisEnd = { latitude: 43.6708, longitude: 142.4475 };
    expect(progressAlongAxis(nearCts, axisStart, axisEnd)).toBeLessThan(
      progressAlongAxis(mid, axisStart, axisEnd),
    );
  });

  it('falls back to east→west when outbound/return airports are the same', () => {
    const trip = createTrip();
    trip.flight.arrivalAirportCode = 'CTS';
    trip.returnFlight.departureAirportCode = 'CTS';
    const sorted = sortKmlPlacesForTrip(
      [
        { name: '西', description: null, latitude: 43, longitude: 140 },
        { name: '東', description: null, latitude: 43, longitude: 142 },
      ],
      trip,
    );
    expect(sorted.map((place) => place.name)).toEqual(['東', '西']);
  });

  it('sortKmlPlacesAlongAxis matches progress order', () => {
    const from = { latitude: 35.0, longitude: 135.0 };
    const to = { latitude: 35.0, longitude: 140.0 };
    const sorted = sortKmlPlacesAlongAxis(
      [
        { name: '遠', description: null, latitude: 35, longitude: 139 },
        { name: '近', description: null, latitude: 35, longitude: 136 },
      ],
      from,
      to,
    );
    expect(sorted.map((place) => place.name)).toEqual(['近', '遠']);
  });
});
