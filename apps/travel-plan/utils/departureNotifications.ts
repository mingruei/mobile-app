import * as Notifications from 'expo-notifications';

import type { Trip } from '../types/trip';
import { buildDepartureAlarmPlans } from './departureAlarmLogic';

Notifications.setNotificationHandler({
  handleNotification: async () => ({
    shouldShowAlert: true,
    shouldShowBanner: true,
    shouldShowList: true,
    shouldPlaySound: true,
    shouldSetBadge: false,
  }),
});

export async function requestDeparturePermission(): Promise<boolean> {
  const current = await Notifications.getPermissionsAsync();
  if (current.status === 'granted') return true;
  const next = await Notifications.requestPermissionsAsync({
    ios: {
      allowAlert: true,
      allowSound: true,
      allowBadge: false,
    },
  });
  return next.status === 'granted';
}

export async function syncDepartureNotifications(
  trips: readonly Trip[],
  now = new Date(),
): Promise<void> {
  await Notifications.cancelAllScheduledNotificationsAsync();

  for (const plan of buildDepartureAlarmPlans(trips, now)) {
    await Notifications.scheduleNotificationAsync({
      identifier: plan.identifier,
      content: {
        title: plan.title,
        body: plan.body,
        sound: 'alarm.wav',
        data: { tripId: plan.tripId },
        interruptionLevel: 'timeSensitive',
      },
      trigger: {
        type: Notifications.SchedulableTriggerInputTypes.DATE,
        date: plan.date,
      },
    });
  }
}
