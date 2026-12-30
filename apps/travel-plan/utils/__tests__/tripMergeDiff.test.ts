import type { PlaceRef } from '../../types/place';
import { createDayStop, createTrip, createTripDay } from '../tripFactory';
import {
  applyTripMergeChoices,
  buildTripMergeDiffs,
  defaultMergeChoices,
} from '../tripMergeDiff';

const place = (label: string, lat: number, lng: number): PlaceRef => ({
  placeId: `p:${label}`,
  label,
  latitude: lat,
  longitude: lng,
});

describe('tripMergeDiff', () => {
  it('lists differing fields with summaries', () => {
    const local = createTrip('本機行程');
    local.flight.flightNumber = 'CI100';
    local.days = [
      createTripDay('2026-11-28', {
        stops: [createDayStop(place('舊景點', 43, 141))],
      }),
    ];

    const remote = createTrip('雲端行程');
    remote.id = local.id;
    remote.flight.flightNumber = 'CI101';
    remote.days = [
      createTripDay('2026-11-28', {
        stops: [createDayStop(place('新景點', 43.1, 141.1))],
        lodgingPlace: place('飯店', 43.2, 141.2),
      }),
    ];

    const diffs = buildTripMergeDiffs(local, remote);
    const ids = diffs.map((diff) => diff.id);
    expect(ids).toEqual(
      expect.arrayContaining(['title', 'flight', 'day:0:stops', 'day:0:lodging']),
    );
    expect(diffs.find((diff) => diff.id === 'title')?.localSummary).toContain('本機');
    expect(diffs.find((diff) => diff.id === 'flight')?.remoteSummary).toContain('CI101');
  });

  it('returns empty when share-relevant fields match', () => {
    const local = createTrip('相同');
    const remote = {
      ...local,
      journeyActive: true,
      preTripChecklist: createTrip('其他').preTripChecklist,
    };
    expect(buildTripMergeDiffs(local, remote)).toEqual([]);
  });

  it('summarizes only differing stops instead of identical truncated blurbs', () => {
    const shared = [
      createDayStop(place('小倉碑文', 33.88, 130.87), { dwellMinutes: 40 }),
      createDayStop(place('多賀神社', 33.59, 130.41), { dwellMinutes: 30 }),
      createDayStop(place('元寇防壘', 33.59, 130.31), { dwellMinutes: 45 }),
      createDayStop(place('福岡城跡', 33.58, 130.38), { dwellMinutes: 60 }),
      createDayStop(place('大濠公園', 33.58, 130.37), { dwellMinutes: 40 }),
    ];
    const local = createTrip('本機');
    local.days = [
      createTripDay('2026-11-28', {
        stops: [
          ...shared,
          createDayStop(place('天神', 33.59, 130.4), {
            dwellMinutes: 60,
            notes: '本機備註',
          }),
        ],
      }),
    ];
    const remote = createTrip('雲端');
    remote.id = local.id;
    remote.days = [
      createTripDay('2026-11-28', {
        stops: [
          ...shared.map((stop) => ({ ...stop })),
          createDayStop(place('天神', 33.59, 130.4), {
            dwellMinutes: 90,
            notes: '雲端備註',
          }),
        ],
      }),
    ];

    const diff = buildTripMergeDiffs(local, remote).find(
      (item) => item.id === 'day:0:stops',
    );
    expect(diff).toBeTruthy();
    expect(diff?.localSummary).toContain('不同處');
    expect(diff?.localSummary).toContain('天神');
    expect(diff?.localSummary).toContain('本機備註');
    expect(diff?.localSummary).toContain('60 分');
    expect(diff?.remoteSummary).toContain('雲端備註');
    expect(diff?.remoteSummary).toContain('90 分');
    expect(diff?.localSummary).not.toEqual(diff?.remoteSummary);
    // Unchanged early stops should not dominate the blurb.
    expect(diff?.localSummary).not.toContain('小倉碑文');
  });

  it('applies per-field choices', () => {
    const local = createTrip('本機');
    local.flight.flightNumber = 'CI100';
    local.carRental.company = '本機車行';

    const remote = createTrip('雲端');
    remote.id = local.id;
    remote.flight.flightNumber = 'NH800';
    remote.carRental.company = '雲端車行';

    const diffs = buildTripMergeDiffs(local, remote);
    const choices = defaultMergeChoices(diffs, 'local');
    choices.title = 'remote';
    choices.flight = 'remote';
    choices.carRental = 'local';

    const merged = applyTripMergeChoices(local, remote, choices);
    expect(merged.title).toBe('雲端');
    expect(merged.flight.flightNumber).toBe('NH800');
    expect(merged.carRental.company).toBe('本機車行');
    expect(merged.journeyActive).toBe(local.journeyActive);
  });

  it('keeps cloud-only days when push defaults prefer local', () => {
    const local = createTrip('本機');
    local.days = [
      createTripDay('2026-11-28', {
        stops: [createDayStop(place('本機景點', 43, 141))],
      }),
    ];
    local.startDate = '2026-11-28';
    local.endDate = '2026-11-28';

    const remote = createTrip('雲端');
    remote.id = local.id;
    remote.days = [
      createTripDay('2026-11-28', {
        stops: [createDayStop(place('本機景點', 43, 141))],
      }),
      createTripDay('2026-11-29', {
        stops: [createDayStop(place('雲端加的一天', 43.1, 141.1))],
        lodgingPlace: place('雲端飯店', 43.2, 141.2),
      }),
    ];
    remote.startDate = '2026-11-28';
    remote.endDate = '2026-11-29';

    const diffs = buildTripMergeDiffs(local, remote);
    expect(diffs.some((diff) => diff.id === 'day:1:whole')).toBe(true);

    const choices = defaultMergeChoices(diffs, 'local', { local, remote });
    expect(choices['day:1:whole']).toBe('remote');

    const merged = applyTripMergeChoices(local, remote, choices, 'local');
    expect(merged.days).toHaveLength(2);
    expect(merged.days[1]?.date).toBe('2026-11-29');
    expect(merged.days[1]?.stops[0]?.place?.label).toBe('雲端加的一天');
    expect(merged.days[1]?.lodgingPlace?.label).toBe('雲端飯店');
    expect(merged.endDate).toBe('2026-11-29');
  });

  it('keeps local-only days when pull defaults prefer remote', () => {
    const local = createTrip('本機');
    local.days = [
      createTripDay('2026-11-28'),
      createTripDay('2026-11-29', {
        stops: [createDayStop(place('本機加的一天', 35, 139))],
      }),
    ];

    const remote = createTrip('雲端');
    remote.id = local.id;
    remote.days = [createTripDay('2026-11-28')];

    const diffs = buildTripMergeDiffs(local, remote);
    const choices = defaultMergeChoices(diffs, 'remote', { local, remote });
    expect(choices['day:1:whole']).toBe('local');

    const merged = applyTripMergeChoices(local, remote, choices, 'remote');
    expect(merged.days).toHaveLength(2);
    expect(merged.days[1]?.stops[0]?.place?.label).toBe('本機加的一天');
    expect(merged.endDate >= '2026-11-29').toBe(true);
  });
});
