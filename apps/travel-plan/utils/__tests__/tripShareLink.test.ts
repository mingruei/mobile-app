import {
  buildTripShareDeepLink,
  buildTripShareMailtoUrl,
  isTripShareDeepLink,
  parseTripShareChecksumFromInput,
} from '../tripShareLink';

const CHECKSUM = 'abcdef0123456789'.repeat(4);

describe('tripShareLink', () => {
  it('builds a triplo://share deep link', () => {
    expect(buildTripShareDeepLink(CHECKSUM)).toBe(
      `triplo://share?c=${CHECKSUM}`,
    );
  });

  it('parses bare checksum and deep link', () => {
    expect(parseTripShareChecksumFromInput(CHECKSUM)).toBe(CHECKSUM);
    expect(
      parseTripShareChecksumFromInput(`triplo://share?c=${CHECKSUM}`),
    ).toBe(CHECKSUM);
    expect(
      parseTripShareChecksumFromInput(
        `  triplo://share?checksum=${CHECKSUM.toUpperCase()}  `,
      ),
    ).toBe(CHECKSUM);
  });

  it('rejects unrelated urls and legacy schemes', () => {
    expect(parseTripShareChecksumFromInput('https://example.com/?c=' + CHECKSUM)).toBeNull();
    expect(parseTripShareChecksumFromInput(`travel-plan://share?c=${CHECKSUM}`)).toBeNull();
    expect(parseTripShareChecksumFromInput('triplo://share?c=abc')).toBeNull();
    expect(isTripShareDeepLink(`triplo://share?c=${CHECKSUM}`)).toBe(true);
    expect(isTripShareDeepLink(`travel-plan://share?c=${CHECKSUM}`)).toBe(false);
    expect(isTripShareDeepLink(CHECKSUM)).toBe(false);
  });

  it('builds a mailto url with the deep link in the body', () => {
    const deepLink = buildTripShareDeepLink(CHECKSUM);
    const mail = buildTripShareMailtoUrl({
      deepLink,
      tripTitle: '北海道',
      expiredDt: '2026-11-25T00:00:00.000Z',
    });
    expect(mail.startsWith('mailto:?subject=')).toBe(true);
    expect(decodeURIComponent(mail)).toContain(deepLink);
    expect(decodeURIComponent(mail)).toContain('北海道');
  });
});
