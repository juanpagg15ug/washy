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

    async function reconcileTimers() {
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
  }, [enabled]);
}
