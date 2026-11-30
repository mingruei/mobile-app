import { createTrip } from '../tripFactory';
import { buildDepartureAlarmPlans } from '../departureAlarmLogic';

describe('buildDepartureAlarmPlans', () => {
  it('schedules future enabled reminders', () => {
    const trip = createTrip('北海道');
    trip.flight.flightNumber = 'CI106';
    trip.flight.reminderEnabled = true;
    trip.flight.remindDepartAt = '2099-01-01T05:30:00.000Z';

    const plans = buildDepartureAlarmPlans([trip], new Date('2026-11-12T00:00:00.000Z'));
    expect(plans).toHaveLength(1);
    expect(plans[0]?.identifier).toBe(`travel-plan.depart.${trip.id}`);
    expect(plans[0]?.body).toContain('CI106');
  });

  it('skips past or disabled reminders', () => {
    const past = createTrip('past');
    past.flight.remindDepartAt = '2020-01-01T00:00:00.000Z';
    past.flight.reminderEnabled = true;

    const disabled = createTrip('off');
    disabled.flight.remindDepartAt = '2099-01-01T00:00:00.000Z';
    disabled.flight.reminderEnabled = false;

    expect(buildDepartureAlarmPlans([past, disabled], new Date('2026-11-12T00:00:00.000Z'))).toEqual(
      [],
    );
  });

  it('schedules return-flight departure reminders', () => {
    const trip = createTrip('回航');
    trip.returnFlight.flightNumber = 'CI105';
    trip.returnFlight.reminderEnabled = true;
    trip.returnFlight.remindDepartAt = '2099-02-01T08:00:00.000Z';

    const plans = buildDepartureAlarmPlans([trip], new Date('2026-11-12T00:00:00.000Z'));
    expect(plans).toHaveLength(1);
    expect(plans[0]?.identifier).toBe(`travel-plan.return-depart.${trip.id}`);
    expect(plans[0]?.body).toContain('CI105');
  });
});
