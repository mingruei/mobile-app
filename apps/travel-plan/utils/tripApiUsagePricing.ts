import type { TripApiMeter } from './tripApiUsageStorage';

/** First paid-tier list prices; free monthly caps intentionally ignored. */
export const TRIP_API_UNIT_USD: Record<
  Exclude<TripApiMeter, 'openai_input_tokens' | 'openai_output_tokens'>,
  number
> = {
  /** Per request (token cost added separately). */
  openai_requests: 0,
  /** Per request — Places Autocomplete Requests SKU. */
  places_autocomplete: 2.83 / 1000,
  /** Text Search Essentials (IDs Only) is $0 even without free caps. */
  places_text_search_ids: 0,
  /** Place Details Essentials. */
  places_details_essentials: 5 / 1000,
  /** Routes: Compute Routes Essentials. */
  routes_compute_essentials: 5 / 1000,
  /**
   * RapidAPI AeroDataBox varies by plan; use a conservative per-lookup estimate.
   */
  aerodatabox_flight_lookup: 0.01,
};

/** gpt-4o-mini default rates ($ / 1M tokens). */
export const OPENAI_TOKEN_USD_PER_MILLION = {
  input: 0.15,
  output: 0.6,
};

export function openaiTokenCostUsd(inputTokens: number, outputTokens: number): number {
  return (
    (Math.max(0, inputTokens) / 1_000_000) * OPENAI_TOKEN_USD_PER_MILLION.input +
    (Math.max(0, outputTokens) / 1_000_000) * OPENAI_TOKEN_USD_PER_MILLION.output
  );
}

export function formatUsd(amount: number): string {
  if (!Number.isFinite(amount) || amount <= 0) return '$0.00';
  if (amount < 0.01) return `$${amount.toFixed(4)}`;
  return `$${amount.toFixed(2)}`;
}
