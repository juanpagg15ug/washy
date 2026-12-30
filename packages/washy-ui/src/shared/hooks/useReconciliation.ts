import { useEffect } from 'react';
import { Platform } from 'react-native';
import * as Notifications from 'expo-notifications';
import { triggerReconciliation } from '../lib/api';

if (Platform.OS !== 'web') {
  Notifications.setNotificationHandler({
    handleNotification: async () => ({
      shouldShowAlert: true,
      shouldPlaySound: true,
      shouldSetBadge: false,
      shouldShowBanner: true,
      shouldShowList: true,
    }),
  });
}

export function useReconciliation(enabled = true) {
  useEffect(() => {
    if (!enabled) return;
    let lastRunAt = 0;

    async function reconcileTimers() {
      const now = Date.now();
      if (now - lastRunAt < 15_000) return;
      lastRunAt = now;

      try {
        let finalStatus = 'undetermined';
        if (Platform.OS !== 'web') {
          const { status: existingStatus } = await Notifications.getPermissionsAsync();
          finalStatus = existingStatus;
          if (existingStatus !== 'granted') {
            const { status } = await Notifications.requestPermissionsAsync();
            finalStatus = status;
          }
        }

        const result = await triggerReconciliation();

        if (Platform.OS !== 'web' && finalStatus === 'granted') {
          for (const notif of result.notifications) {
            await Notifications.scheduleNotificationAsync({
              content: {
                title: notif.title,
                body: notif.body,
                sound: true,
                data: { batchId: notif.batchId, action: notif.action },
              },
              trigger: null,
            });
          }
        }
      } catch (error) {
        console.error('Error en reconciliación:', error);
      }
    }

    reconcileTimers();

    if (Platform.OS === 'web' && typeof document !== 'undefined') {
      const onVisibilityChange = () => {
        if (document.visibilityState === 'visible') {
          reconcileTimers();
        }
      };
      document.addEventListener('visibilitychange', onVisibilityChange);
      return () => document.removeEventListener('visibilitychange', onVisibilityChange);
    }
    return undefined;
  }, [enabled]);
}
