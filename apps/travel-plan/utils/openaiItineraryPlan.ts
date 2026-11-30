import type { PlaceRef } from '../types/place';
import type { Trip } from '../types/trip';
import { resolveApiKey } from './apiAccess';
import {
  assignPlacesToDayCorridors,
  planningDayAnchors,
} from './itineraryGeoAssign';
import type {
  ItineraryPlanDay,
  ItineraryPlanStop,
  MultiDayItineraryPlan,
} from './kmlItineraryPlan';
import { isReturnDepartureDay } from './returnAirport';
import { recordTripApiUsage } from './tripApiUsageStorage';
import { setTripApiUsageScope } from './tripApiUsageScope';

export type { ItineraryPlanDay, ItineraryPlanStop, MultiDayItineraryPlan };

const OPENAI_CHAT_URL = 'https://api.openai.com/v1/chat/completions';
const OPENAI_MODEL = 'gpt-4o-mini';

export class OpenAiItineraryError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'OpenAiItineraryError';
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function clampDwell(value: unknown): number {
  const n =
    typeof value === 'number'
      ? value
      : typeof value === 'string'
        ? Number.parseInt(value, 10)
        : NaN;
  if (!Number.isFinite(n)) return 60;
  return Math.min(240, Math.max(15, Math.round(n)));
}

function placeSummary(place: PlaceRef | null | undefined): string {
  if (!place) return 'none';
  const hasCoords =
    Number.isFinite(place.latitude) &&
    Number.isFinite(place.longitude) &&
    !(place.latitude === 0 && place.longitude === 0);
  return hasCoords
    ? `${place.label} (${place.latitude.toFixed(5)}, ${place.longitude.toFixed(5)})`
    : `${place.label} (coords unknown)`;
}

/**
 * Prompt: day membership is FIXED by geography; model only suggests dwell / notes
 * and may lightly reorder within a day.
 */
export function buildItineraryPlanPrompt(
  trip: Trip,
  places: readonly PlaceRef[],
  geoPlan: MultiDayItineraryPlan,
): { system: string; user: string } {
  const anchors = planningDayAnchors(trip);

  const dayLines = geoPlan.days.map((dayPlan) => {
    const anchor = anchors[dayPlan.dayIndex];
    const airportDay = isReturnDepartureDay(trip, dayPlan.dayIndex);
    const stopLines = dayPlan.stops.map((stop) => {
      const place = places[stop.placeIndex];
      return `  - placeIndex ${stop.placeIndex}: ${place ? placeSummary(place) : 'missing'}`;
    });
    return [
      `Day ${dayPlan.dayIndex} date=${anchor?.date ?? '?'}`,
      `corridorStart=${placeSummary(anchor?.start ?? null)}`,
      `corridorEnd=${placeSummary(anchor?.end ?? null)}`,
      airportDay
        ? 'endsAtAirport=true (lighter schedule, finish toward airport)'
        : 'endsAtAirport=false',
      'fixedPlaces (already ordered along corridor — keep on this day):',
      ...(stopLines.length > 0 ? stopLines : ['  - (no places)']),
    ].join('\n');
  });

  const system = [
    'You refine dwell times for a multi-day self-drive trip.',
    'Day assignment is FIXED by geography: each place already belongs to the day whose start→end corridor it fits (airport/pickup → lodging, or lodging A → lodging B, or lodging → return airport).',
    'Do NOT move a placeIndex to another day. Do NOT add or drop places.',
    'You may only reorder stops within the same day if needed for pacing.',
    'Suggest dwellMinutes (15–240) from typical visit length for that place type.',
    'Respond with JSON only.',
  ].join(' ');

  const user = [
    `Trip title: ${trip.title}`,
    `Travel mode default: ${trip.carRental.itineraryTravelMode}`,
    '',
    'Fixed geographic day plan:',
    ...dayLines,
    '',
    'Return JSON: {"days":[{"dayIndex":0,"stops":[{"placeIndex":0,"dwellMinutes":60,"notes":""}]}]}',
    'Every placeIndex from the fixed plan must appear exactly once, on the same dayIndex.',
  ].join('\n');

  return { system, user };
}

/**
 * Keep geo day membership and order; overlay AI dwell/notes (and optional same-day reorder).
 */
export function mergeGeoPlanWithAiDwells(
  geoPlan: MultiDayItineraryPlan,
  raw: unknown,
  placeCount: number,
): MultiDayItineraryPlan {
  const dwellByPlace = new Map<number, { dwellMinutes: number; notes: string }>();
  const orderByDay = new Map<number, number[]>();

  const record = asRecord(raw);
  const daysRaw = Array.isArray(record?.days) ? record.days : [];
  for (const entry of daysRaw) {
    const dayRec = asRecord(entry);
    if (!dayRec) continue;
    const dayIndex =
      typeof dayRec.dayIndex === 'number'
        ? dayRec.dayIndex
        : Number.parseInt(String(dayRec.dayIndex ?? ''), 10);
    if (!Number.isInteger(dayIndex)) continue;
    const stopsRaw = Array.isArray(dayRec.stops) ? dayRec.stops : [];
    const order: number[] = [];
    for (const stopRaw of stopsRaw) {
      const stopRec = asRecord(stopRaw);
      if (!stopRec) continue;
      const placeIndex =
        typeof stopRec.placeIndex === 'number'
          ? stopRec.placeIndex
          : Number.parseInt(String(stopRec.placeIndex ?? ''), 10);
      if (!Number.isInteger(placeIndex) || placeIndex < 0 || placeIndex >= placeCount) {
        continue;
      }
      dwellByPlace.set(placeIndex, {
        dwellMinutes: clampDwell(stopRec.dwellMinutes),
        notes:
          typeof stopRec.notes === 'string' ? stopRec.notes.trim().slice(0, 200) : '',
      });
      order.push(placeIndex);
    }
    if (order.length > 0) {
      orderByDay.set(dayIndex, order);
    }
  }

  return {
    days: geoPlan.days.map((day) => {
      const geoIndexes = day.stops.map((stop) => stop.placeIndex);
      const geoSet = new Set(geoIndexes);
      const aiOrder = orderByDay.get(day.dayIndex) ?? [];
      const reordered = [
        ...aiOrder.filter((index) => geoSet.has(index)),
        ...geoIndexes.filter((index) => !aiOrder.includes(index)),
      ];
      return {
        dayIndex: day.dayIndex,
        stops: reordered.map((placeIndex) => {
          const ai = dwellByPlace.get(placeIndex);
          return {
            placeIndex,
            dwellMinutes: ai?.dwellMinutes ?? 60,
            notes: ai?.notes ?? '',
          };
        }),
      };
    }),
  };
}

/** @deprecated Prefer mergeGeoPlanWithAiDwells; kept for unit tests of clamp/fill behavior. */
export function normalizeMultiDayItineraryPlan(
  raw: unknown,
  placeCount: number,
  dayCount: number,
): MultiDayItineraryPlan {
  if (placeCount <= 0 || dayCount <= 0) {
    return { days: [] };
  }

  const emptyGeo: MultiDayItineraryPlan = {
    days: Array.from({ length: dayCount }, (_, dayIndex) => ({
      dayIndex,
      stops: [],
    })),
  };

  // Treat AI output as if it also defined membership (legacy tests).
  const record = asRecord(raw);
  const daysRaw = Array.isArray(record?.days) ? record.days : [];
  const used = new Set<number>();
  const byDay = new Map<number, ItineraryPlanStop[]>();
  for (let i = 0; i < dayCount; i += 1) byDay.set(i, []);

  for (const entry of daysRaw) {
    const dayRec = asRecord(entry);
    if (!dayRec) continue;
    const dayIndex =
      typeof dayRec.dayIndex === 'number'
        ? dayRec.dayIndex
        : Number.parseInt(String(dayRec.dayIndex ?? ''), 10);
    if (!Number.isInteger(dayIndex) || dayIndex < 0 || dayIndex >= dayCount) continue;
    const stopsRaw = Array.isArray(dayRec.stops) ? dayRec.stops : [];
    for (const stopRaw of stopsRaw) {
      const stopRec = asRecord(stopRaw);
      if (!stopRec) continue;
      const placeIndex =
        typeof stopRec.placeIndex === 'number'
          ? stopRec.placeIndex
          : Number.parseInt(String(stopRec.placeIndex ?? ''), 10);
      if (
        !Number.isInteger(placeIndex) ||
        placeIndex < 0 ||
        placeIndex >= placeCount ||
        used.has(placeIndex)
      ) {
        continue;
      }
      used.add(placeIndex);
      byDay.get(dayIndex)!.push({
        placeIndex,
        dwellMinutes: clampDwell(stopRec.dwellMinutes),
        notes:
          typeof stopRec.notes === 'string' ? stopRec.notes.trim().slice(0, 200) : '',
      });
    }
  }

  for (let placeIndex = 0; placeIndex < placeCount; placeIndex += 1) {
    if (used.has(placeIndex)) continue;
    let bestDay = 0;
    let bestCount = byDay.get(0)?.length ?? 0;
    for (let dayIndex = 1; dayIndex < dayCount; dayIndex += 1) {
      const count = byDay.get(dayIndex)?.length ?? 0;
      if (count < bestCount) {
        bestCount = count;
        bestDay = dayIndex;
      }
    }
    byDay.get(bestDay)!.push({ placeIndex, dwellMinutes: 60, notes: '' });
  }

  void emptyGeo;
  return {
    days: Array.from({ length: dayCount }, (_, dayIndex) => ({
      dayIndex,
      stops: byDay.get(dayIndex) ?? [],
    })),
  };
}

function extractJsonObject(text: string): unknown {
  const trimmed = text.trim();
  try {
    return JSON.parse(trimmed) as unknown;
  } catch {
    const start = trimmed.indexOf('{');
    const end = trimmed.lastIndexOf('}');
    if (start >= 0 && end > start) {
      return JSON.parse(trimmed.slice(start, end + 1)) as unknown;
    }
    throw new OpenAiItineraryError('OpenAI 回傳不是有效 JSON');
  }
}

export async function planMultiDayItinerary(
  trip: Trip,
  places: readonly PlaceRef[],
): Promise<MultiDayItineraryPlan> {
  if (places.length === 0) {
    throw new OpenAiItineraryError('沒有可排程的地點');
  }
  if (trip.days.length === 0) {
    throw new OpenAiItineraryError('行程尚未建立日期');
  }

  const geoPlan = assignPlacesToDayCorridors(trip, places);

  const apiKey = resolveApiKey('openAi');
  if (!apiKey) {
    throw new OpenAiItineraryError('尚未設定 OpenAI API Key（請到設定貼上 sk-… 金鑰）');
  }

  const { system, user } = buildItineraryPlanPrompt(trip, places, geoPlan);

  setTripApiUsageScope(trip.id);
  const response = await fetch(OPENAI_CHAT_URL, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model: OPENAI_MODEL,
      temperature: 0.2,
      response_format: { type: 'json_object' },
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
  });

  const payload = (await response.json().catch(() => null)) as unknown;
  if (!response.ok) {
    const errRec = asRecord(payload);
    const errObj = asRecord(errRec?.error);
    const message =
      (typeof errObj?.message === 'string' && errObj.message) ||
      `OpenAI 請求失敗（HTTP ${response.status}）`;
    throw new OpenAiItineraryError(message);
  }

  const root = asRecord(payload);
  const usage = asRecord(root?.usage);
  const promptTokens =
    typeof usage?.prompt_tokens === 'number' ? usage.prompt_tokens : 0;
  const completionTokens =
    typeof usage?.completion_tokens === 'number' ? usage.completion_tokens : 0;
  await recordTripApiUsage('openai_requests', 1, trip.id);
  if (promptTokens > 0) {
    await recordTripApiUsage('openai_input_tokens', promptTokens, trip.id);
  }
  if (completionTokens > 0) {
    await recordTripApiUsage('openai_output_tokens', completionTokens, trip.id);
  }

  const choices = Array.isArray(root?.choices) ? root.choices : [];
  const first = asRecord(choices[0]);
  const message = asRecord(first?.message);
  const content = typeof message?.content === 'string' ? message.content : '';
  if (!content.trim()) {
    // Geo plan alone is still usable.
    return geoPlan;
  }

  try {
    const parsed = extractJsonObject(content);
    return mergeGeoPlanWithAiDwells(geoPlan, parsed, places.length);
  } catch {
    return geoPlan;
  }
}
