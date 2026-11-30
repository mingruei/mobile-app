import { createDayStop, createTripDay } from '../tripFactory';
import { rebuildDayLegsPreservingModes } from '../preserveDayLegModes';

const place = (id: string, label: string) => ({
  placeId: id,
  label,
  latitude: Number(id.charCodeAt(0)),
  longitude: 1,
});

describe('rebuildDayLegsPreservingModes', () => {
  it('keeps modes for unchanged place pairs when appending a stop', () => {
    const a = place('a', 'A');
    const b = place('b', 'B');
    const c = place('c', 'C');
    const previous = createTripDay('2026-11-20', {
      stops: [createDayStop(a), createDayStop(b)],
      lodgingPlace: null,
      legs: [null],
      legTravelModes: ['walk'],
    });

    const next = rebuildDayLegsPreservingModes(
      previous,
      undefined,
      {
        ...previous,
        stops: [...previous.stops, createDayStop(c)],
      },
      undefined,
      'drive',
    );

    expect(next.legTravelModes).toEqual(['walk', 'drive']);
  });

  it('keeps modes for surviving pairs after removing a middle stop', () => {
    const a = place('a', 'A');
    const b = place('b', 'B');
    const c = place('c', 'C');
    const previous = createTripDay('2026-11-20', {
      stops: [createDayStop(a), createDayStop(b), createDayStop(c)],
      lodgingPlace: null,
      legs: [null, null],
      legTravelModes: ['walk', 'transit'],
    });

    const next = rebuildDayLegsPreservingModes(
      previous,
      undefined,
      {
        ...previous,
        stops: [previous.stops[0]!, previous.stops[2]!],
      },
      undefined,
      'drive',
    );

    // A→C is a new connection → default; no A→B or B→C left.
    expect(next.legTravelModes).toEqual(['drive']);
  });

  it('preserves A→B and B→hotel when reordering only later stops', () => {
    const a = place('a', 'A');
    const b = place('b', 'B');
    const c = place('c', 'C');
    const hotel = place('h', 'Hotel');
    const previous = createTripDay('2026-11-20', {
      stops: [createDayStop(a), createDayStop(b), createDayStop(c)],
      lodgingPlace: hotel,
      legs: [null, null, null],
      legTravelModes: ['walk', 'transit', 'drive'],
    });

    // Swap B and C: A→C new, C→B new, B→hotel was C→hotel mode? C→hotel was drive, B→hotel is new.
    const next = rebuildDayLegsPreservingModes(
      previous,
      undefined,
      {
        ...previous,
        stops: [previous.stops[0]!, previous.stops[2]!, previous.stops[1]!],
      },
      undefined,
      'drive',
    );

    expect(next.legTravelModes).toEqual(['drive', 'drive', 'drive']);
  });

  it('keeps A→B walk when only lodging endpoint changes', () => {
    const a = place('a', 'A');
    const b = place('b', 'B');
    const hotel1 = place('h1', 'H1');
    const hotel2 = place('h2', 'H2');
    const previous = createTripDay('2026-11-20', {
      stops: [createDayStop(a), createDayStop(b)],
      lodgingPlace: hotel1,
      legs: [null, null],
      legTravelModes: ['walk', 'transit'],
    });

    const next = rebuildDayLegsPreservingModes(
      previous,
      undefined,
      { ...previous, lodgingPlace: hotel2 },
      undefined,
      'drive',
    );

    expect(next.legTravelModes).toEqual(['walk', 'drive']);
  });
});
