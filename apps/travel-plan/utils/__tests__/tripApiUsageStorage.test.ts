import { openaiTokenCostUsd } from '../tripApiUsagePricing';
import { summarizeTripApiUsage } from '../tripApiUsageStorage';

describe('tripApiUsageStorage', () => {
  it('estimates costs without applying free monthly caps', () => {
    const summary = summarizeTripApiUsage('trip-1', {
      updatedAt: '2026-11-18T00:00:00.000Z',
      counts: {
        openai_requests: 2,
        openai_input_tokens: 2000,
        openai_output_tokens: 3000,
        places_autocomplete: 10,
        places_text_search_ids: 20,
        places_details_essentials: 20,
        routes_compute_essentials: 40,
        aerodatabox_flight_lookup: 2,
      },
    });

    expect(summary.lines.length).toBeGreaterThan(0);
    const placesDetails = summary.lines.find(
      (line) => line.meter === 'places_details_essentials',
    );
    expect(placesDetails?.costUsd).toBeCloseTo(20 * (5 / 1000), 6);
    const textSearch = summary.lines.find(
      (line) => line.meter === 'places_text_search_ids',
    );
    expect(textSearch?.costUsd).toBe(0);
    const routes = summary.lines.find(
      (line) => line.meter === 'routes_compute_essentials',
    );
    expect(routes?.costUsd).toBeCloseTo(40 * (5 / 1000), 6);
    expect(summary.totalUsd).toBeGreaterThan(0.2);
  });

  it('prices openai tokens at gpt-4o-mini list rates', () => {
    expect(openaiTokenCostUsd(1_000_000, 0)).toBeCloseTo(0.15, 6);
    expect(openaiTokenCostUsd(0, 1_000_000)).toBeCloseTo(0.6, 6);
  });
});
