import {
  extractGetlistUrlFromHtml,
  extractShareCandidateUrls,
  isGoogleMapsPlaceShare,
  isMapsListImport,
  parseMapsListGetlistResponse,
  resolveGoogleMapsShareToPlace,
  resolveGoogleMapsShareToPlaces,
  stripGoogleXssi,
} from '../googleMapsSharePlace';

describe('googleMapsSharePlace', () => {
  const originalFetch = global.fetch;

  afterEach(() => {
    global.fetch = originalFetch;
  });

  it('detects maps.app.goo.gl and google.com/maps shares without files', () => {
    expect(
      isGoogleMapsPlaceShare({
        text: '福岡城跡\nhttps://maps.app.goo.gl/abc123',
        files: [],
      }),
    ).toBe(true);
    expect(
      isGoogleMapsPlaceShare({
        webUrl: 'https://www.google.com/maps/place/Test/@33.5,130.4,17z',
      }),
    ).toBe(true);
    expect(
      isGoogleMapsPlaceShare({
        text: 'https://maps.app.goo.gl/abc',
        files: [{ path: 'file://shot.png', mimeType: 'image/png', fileName: 'shot.png' }],
      }),
    ).toBe(false);
  });

  it('extracts maps URLs from mixed share text', () => {
    const urls = extractShareCandidateUrls({
      title: '大濠公園',
      text: '大濠公園\nhttps://maps.app.goo.gl/xyz789\n看看這個',
    });
    expect(urls).toEqual(['https://maps.app.goo.gl/xyz789']);
  });

  it('resolves long place URLs into PlaceRef without network short-link expand', async () => {
    global.fetch = jest.fn() as unknown as typeof fetch;
    const place = await resolveGoogleMapsShareToPlace({
      title: 'Statue Of Unity',
      webUrl:
        'https://www.google.com/maps/place/Statue+Of+Unity/@21.8384759,73.7167201,17z',
    });
    expect(place.label).toContain('Statue');
    expect(place.latitude).toBeCloseTo(21.8384759, 5);
    expect(place.longitude).toBeCloseTo(73.7167201, 5);
  });

  it('uses share title when URL has coordinates only', async () => {
    global.fetch = jest.fn() as unknown as typeof fetch;
    const place = await resolveGoogleMapsShareToPlace({
      title: '海之中道海濱公園',
      text: 'https://www.google.com/maps/@33.66,130.35,15z',
    });
    expect(place.label).toBe('海之中道海濱公園');
    expect(place.latitude).toBeCloseTo(33.66, 2);
  });

  it('strips Google XSSI prefix', () => {
    expect(stripGoogleXssi(")]}'\n[1,2,3]")).toBe('[1,2,3]');
  });

  it('extracts entitylist/getlist preload URL from HTML', () => {
    const html =
      '<link rel="preload" href="/maps/preview/entitylist/getlist?authuser=0&amp;pb=!1m1!1sLIST123" />';
    expect(extractGetlistUrlFromHtml(html)).toBe(
      'https://www.google.com/maps/preview/entitylist/getlist?authuser=0&pb=!1m1!1sLIST123',
    );
  });

  it('parses all places from a getlist response', () => {
    const payload = [
      [
        null,
        null,
        null,
        ['Owner'],
        '週末候選',
        null,
        null,
        null,
        [
          [
            null,
            [null, null, '福岡城跡, Japan', null, '福岡市', [null, null, 33.585, 130.383], null, 'ChIJPlaceA'],
            '福岡城跡',
          ],
          [
            null,
            [null, null, '大濠公園', null, '福岡市', [null, null, 33.586, 130.376], null, 'ChIJPlaceB'],
            '大濠公園',
          ],
        ],
      ],
    ];
    const parsed = parseMapsListGetlistResponse(`)]}'\n${JSON.stringify(payload)}`);
    expect(parsed.listName).toBe('週末候選');
    expect(parsed.places).toHaveLength(2);
    expect(parsed.places.map((p) => p.label)).toEqual(['福岡城跡', '大濠公園']);
    expect(parsed.places[0]?.placeId).toBe('ChIJPlaceA');
    expect(parsed.places[0]?.latitude).toBeCloseTo(33.585, 3);
    expect(parsed.places[1]?.longitude).toBeCloseTo(130.376, 3);
  });

  it('resolves a shared list URL into every contained place', async () => {
    const listPageUrl =
      'https://www.google.com/maps/placelists/list/-mup0V4zyZUEpvJl_Tvf2UMziCBMGg?token=abc';
    const getlistUrl =
      'https://www.google.com/maps/preview/entitylist/getlist?authuser=0&pb=!1m1!1sLIST';
    const listPayload = [
      [
        null,
        null,
        null,
        null,
        '美食清單',
        null,
        null,
        null,
        [
          [
            null,
            [null, null, null, null, '地址A', [null, null, 35.1, 139.1], null, 'ChIJAAA'],
            '店A',
          ],
          [
            null,
            [null, null, null, null, '地址B', [null, null, 35.2, 139.2], null, 'ChIJBBB'],
            '店B',
          ],
          [
            null,
            [null, null, null, null, '地址C', [null, null, 35.3, 139.3], null, 'ChIJCCC'],
            '店C',
          ],
        ],
      ],
    ];

    global.fetch = jest.fn(async (input: RequestInfo | URL) => {
      const requestUrl = String(input);
      if (requestUrl.includes('maps.app.goo.gl')) {
        return {
          ok: true,
          url: listPageUrl,
          text: async () =>
            `<html><a href="${getlistUrl.replace(/&/g, '&amp;')}">preload</a></html>`,
        } as Response;
      }
      if (requestUrl.includes('entitylist/getlist')) {
        return {
          ok: true,
          url: requestUrl,
          text: async () => `)]}'\n${JSON.stringify(listPayload)}`,
        } as Response;
      }
      throw new Error(`Unexpected fetch: ${requestUrl}`);
    }) as unknown as typeof fetch;

    const resolved = await resolveGoogleMapsShareToPlaces({
      title: '美食清單',
      text: '美食清單\nhttps://maps.app.goo.gl/sharedList1',
    });

    expect(resolved.listName).toBe('美食清單');
    expect(resolved.places).toHaveLength(3);
    expect(resolved.places.map((p) => p.label)).toEqual(['店A', '店B', '店C']);
    expect(isMapsListImport(resolved)).toBe(true);
  });

  it('treats single place shares as non-list imports', () => {
    expect(
      isMapsListImport({
        places: [
          {
            placeId: 'ChIJ',
            label: '獨一景點',
            latitude: 1,
            longitude: 2,
          },
        ],
      }),
    ).toBe(false);
    expect(
      isMapsListImport({
        listName: '只有一點',
        places: [
          {
            placeId: 'ChIJ',
            label: '獨一景點',
            latitude: 1,
            longitude: 2,
          },
        ],
      }),
    ).toBe(true);
  });
});
