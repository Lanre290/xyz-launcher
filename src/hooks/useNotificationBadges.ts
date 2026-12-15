import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import {
  isNotificationsModuleAvailable,
  NotificationsBridge,
} from '../native/systemBridge';

/**
 * Lightweight badge counter map (packageName -> active notification count)
 * backed by the existing GlassNotificationListenerService.
 */
export function useNotificationBadges(enabled: boolean): Record<string, number> {
  const [counts, setCounts] = useState<Record<string, number>>({});
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const refresh = useCallback(async () => {
    if (!enabled || !isNotificationsModuleAvailable) {
      setCounts({});
      return;
    }
    try {
      const granted = await NotificationsBridge.isAccessEnabled();
      if (!granted) {
        setCounts({});
        return;
      }
      const list = await NotificationsBridge.getActiveNotifications();
      const map: Record<string, number> = {};
      for (const item of list) {
        if (!item.packageName || item.isOngoing) continue;
        map[item.packageName] = (map[item.packageName] ?? 0) + 1;
      }
      setCounts(map);
    } catch {
      // Non-fatal
    }
  }, [enabled]);

  useEffect(() => {
    if (!enabled) {
      setCounts({});
      return;
    }
    refresh();

    if (!isNotificationsModuleAvailable) return;

    const scheduleRefresh = () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      timerRef.current = setTimeout(() => {
        refresh();
      }, 280);
    };

    const unsub = NotificationsBridge.subscribeNotificationsChanged(scheduleRefresh);
    const appSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') refresh();
    });

    return () => {
      if (timerRef.current) clearTimeout(timerRef.current);
      unsub();
      appSub.remove();
    };
  }, [enabled, refresh]);

  return counts;
}
