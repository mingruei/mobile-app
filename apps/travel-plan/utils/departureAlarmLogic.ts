import type { Trip } from '../types/trip';
import { parseIsoDate } from './formatTime';

export type DepartureAlarmPlan = {
  identifier: string;
  tripId: string;
  title: string;
  body: string;
  date: Date;
};

export function buildDepartureAlarmPlans(
  trips: readonly Trip[],
  now = new Date(),
): DepartureAlarmPlan[] {
  const plans: DepartureAlarmPlan[] = [];

  for (const trip of trips) {
    if (trip.flight.reminderEnabled) {
      const remindAt = parseIsoDate(trip.flight.remindDepartAt);
      if (remindAt && remindAt.getTime() > now.getTime()) {
        const flightLabel = trip.flight.flightNumber.trim() || '去程航班';
        plans.push({
          identifier: `travel-plan.depart.${trip.id}`,
          tripId: trip.id,
          title: '出發提醒',
          body: `${trip.title}｜${flightLabel} 該出發前往機場了`,
          date: remindAt,
        });
      }
    }

    if (trip.returnFlight.reminderEnabled) {
      const remindAt = parseIsoDate(trip.returnFlight.remindDepartAt);
      if (remindAt && remindAt.getTime() > now.getTime()) {
        const flightLabel = trip.returnFlight.flightNumber.trim() || '回航航班';
        plans.push({
          identifier: `travel-plan.return-depart.${trip.id}`,
          tripId: trip.id,
          title: '回航出發提醒',
          body: `${trip.title}｜${flightLabel} 該出發前往機場了`,
          date: remindAt,
        });
      }
    }
  }

  return plans;
}
