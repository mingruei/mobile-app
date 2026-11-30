import {
  extractShareCandidateUrls,
  isGoogleMapsPlaceShare,
  resolveGoogleMapsShareToPlace,
} from '../googleMapsSharePlace';

describe('googleMapsSharePlace', () => {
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
    const place = await resolveGoogleMapsShareToPlace({
      title: '海之中道海濱公園',
      text: 'https://www.google.com/maps/@33.66,130.35,15z',
    });
    expect(place.label).toBe('海之中道海濱公園');
    expect(place.latitude).toBeCloseTo(33.66, 2);
  });
});
