import { planFromPlaceDayAssignments } from '../kmlItineraryPlan';

describe('planFromPlaceDayAssignments', () => {
  it('groups assigned places by day and skips discarded', () => {
    const plan = planFromPlaceDayAssignments(3, 4, [1, null, 0, 1], {
      dwellMinutes: 45,
    });
    expect(plan.days).toHaveLength(3);
    expect(plan.days[0]!.stops.map((s) => s.placeIndex)).toEqual([2]);
    expect(plan.days[1]!.stops.map((s) => s.placeIndex)).toEqual([0, 3]);
    expect(plan.days[2]!.stops).toEqual([]);
    expect(plan.days[0]!.stops[0]?.dwellMinutes).toBe(45);
  });

  it('skips pending assignments (handled as trip.pendingPlaces)', () => {
    const plan = planFromPlaceDayAssignments(2, 3, [0, 'pending', null]);
    expect(plan.days[0]!.stops.map((s) => s.placeIndex)).toEqual([0]);
    expect(plan.days[1]!.stops).toEqual([]);
  });
});
