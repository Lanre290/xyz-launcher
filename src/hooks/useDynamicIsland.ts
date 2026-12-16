import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import {
  ActiveMediaSession,
  ChargingType,
  GlassNotificationItem,
  isNotificationsModuleAvailable,
  isSystemControlAvailable,
  NotificationsBridge,
  SystemControlBridge,
} from '../native/systemBridge';
import { hapticMedium } from '../animations/springs';

export type IslandActivityKind =
  | 'notification-toast'
  | 'call'
  | 'charging'
  | 'low-battery'
  | 'quick-timer'
  | 'timer'
  | 'media'
  | 'ongoing';

export interface IslandActivity {
  id: string;
  kind: IslandActivityKind;
  title: string;
  subtitle: string;
  accentColor: string;
  notificationKey?: string;
  packageName?: string;
  artworkUri?: string;
  isPlaying?: boolean;
  durationMs?: number;
  positionMs?: number;
  batteryPercent?: number;
  chargingType?: ChargingType;
  whenTime?: number;
  usesChronometer?: boolean;
  countdownEndMs?: number;
}

export function useDynamicIsland(enabled: boolean) {
  const [batteryPercent, setBatteryPercent] = useState<number>(-1);
  const [isCharging, setIsCharging] = useState<boolean>(false);
  const [chargingType, setChargingType] = useState<ChargingType>('none');
  const [chargingFlash, setChargingFlash] = useState<boolean>(false);
  const [chargingToastNonce, setChargingToastNonce] = useState<number>(0);

  const [media, setMedia] = useState<ActiveMediaSession | null>(null);
  const [notifications, setNotifications] = useState<GlassNotificationItem[]>([]);

  // Incoming Notification Pop-Out toast (2.6s transient preview banner)
  const [incomingToast, setIncomingToast] = useState<GlassNotificationItem | null>(
    null
  );
  const seenNotifKeysRef = useRef<Set<string> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Built-in Quick Timer (no need to open Clock app)
  const [quickTimerEndMs, setQuickTimerEndMs] = useState<number | null>(null);
  const [quickTimerDoneFlash, setQuickTimerDoneFlash] = useState<boolean>(false);
  const timerDoneFlashRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const prevChargingRef = useRef<boolean | null>(null);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const notifDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const triggerChargingFlash = useCallback(() => {
    setChargingFlash(true);
    setChargingToastNonce((n) => n + 1);
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    flashTimerRef.current = setTimeout(() => {
      setChargingFlash(false);
    }, 4500);
  }, []);

  const handleIncomingNotifications = useCallback(
    (nextList: GlassNotificationItem[]) => {
      setNotifications(nextList);

      // Seed seen keys on first load so startup never spams old notifications
      if (seenNotifKeysRef.current === null) {
        seenNotifKeysRef.current = new Set(nextList.map((n) => n.key));
        return;
      }

      const seen = seenNotifKeysRef.current;
      const brandNew = nextList.find(
        (n) =>
          !seen.has(n.key) &&
          !n.isOngoing &&
          n.category !== 'transport' &&
          (n.title.length > 0 || n.text.length > 0)
      );

      for (const n of nextList) {
        seen.add(n.key);
      }

      if (brandNew) {
        setIncomingToast(brandNew);
        if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
        toastTimerRef.current = setTimeout(() => {
          setIncomingToast(null);
        }, 2600);
      }
    },
    []
  );

  // Watch built-in Quick Timer completion
  useEffect(() => {
    if (!quickTimerEndMs) return;
    const remaining = quickTimerEndMs - Date.now();
    if (remaining <= 0) {
      setQuickTimerEndMs(null);
      return;
    }
    const timeout = setTimeout(() => {
      setQuickTimerEndMs(null);
      setQuickTimerDoneFlash(true);
      hapticMedium();
      if (timerDoneFlashRef.current) clearTimeout(timerDoneFlashRef.current);
      timerDoneFlashRef.current = setTimeout(() => {
        setQuickTimerDoneFlash(false);
      }, 4000);
    }, remaining);
    return () => clearTimeout(timeout);
  }, [quickTimerEndMs]);

  const startQuickTimer = useCallback((minutes: number) => {
    const mins = Math.max(0.5, minutes);
    setQuickTimerDoneFlash(false);
    setQuickTimerEndMs(Date.now() + Math.round(mins * 60_000));
  }, []);

  const addQuickTimerMinute = useCallback(() => {
    setQuickTimerEndMs((prev) =>
      prev && prev > Date.now() ? prev + 60_000 : Date.now() + 60_000
    );
  }, []);

  const cancelQuickTimer = useCallback(() => {
    setQuickTimerEndMs(null);
    setQuickTimerDoneFlash(false);
  }, []);

  const refreshAll = useCallback(async () => {
    if (!enabled) return;

    if (isSystemControlAvailable) {
      try {
        const state = await SystemControlBridge.getSystemState();
        if (state) {
          setBatteryPercent(state.batteryPercent);
          setIsCharging(state.isCharging);
          setChargingType(state.chargingType ?? (state.isCharging ? 'ac' : 'none'));
          prevChargingRef.current = state.isCharging;
        }
      } catch {
        // Non-fatal
      }
    }

    if (isNotificationsModuleAvailable) {
      try {
        const granted = await NotificationsBridge.isAccessEnabled();
        if (!granted) {
          setMedia(null);
          setNotifications([]);
          return;
        }
        const [session, notifs] = await Promise.all([
          NotificationsBridge.getActiveMediaSession(),
          NotificationsBridge.getActiveNotifications(),
        ]);
        setMedia(session);
        handleIncomingNotifications(notifs);
      } catch {
        // Non-fatal
      }
    }
  }, [enabled, handleIncomingNotifications]);

  useEffect(() => {
    if (!enabled) return;
    refreshAll();

    const unsubBattery = isSystemControlAvailable
      ? SystemControlBridge.subscribeBatteryChanged((e) => {
          setBatteryPercent(e.batteryPercent);
          setIsCharging(e.isCharging);
          setChargingType(e.chargingType);
          if (
            prevChargingRef.current !== null &&
            e.isCharging &&
            !prevChargingRef.current
          ) {
            triggerChargingFlash();
          }
          prevChargingRef.current = e.isCharging;
        })
      : () => {};

    const unsubMedia = isNotificationsModuleAvailable
      ? NotificationsBridge.subscribeMediaSessionChanged(() => {
          NotificationsBridge.getActiveMediaSession()
            .then(setMedia)
            .catch(() => {});
        })
      : () => {};

    const unsubNotifs = isNotificationsModuleAvailable
      ? NotificationsBridge.subscribeNotificationsChanged(() => {
          if (notifDebounceRef.current) clearTimeout(notifDebounceRef.current);
          notifDebounceRef.current = setTimeout(() => {
            NotificationsBridge.getActiveNotifications()
              .then(handleIncomingNotifications)
              .catch(() => {});
          }, 220);
        })
      : () => {};

    const appSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        refreshAll();
      }
    });

    return () => {
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
      if (toastTimerRef.current) clearTimeout(toastTimerRef.current);
      if (timerDoneFlashRef.current) clearTimeout(timerDoneFlashRef.current);
      if (notifDebounceRef.current) clearTimeout(notifDebounceRef.current);
      unsubBattery();
      unsubMedia();
      unsubNotifs();
      appSub.remove();
    };
  }, [enabled, refreshAll, triggerChargingFlash, handleIncomingNotifications]);

  const activities = useMemo<IslandActivity[]>(() => {
    const list: IslandActivity[] = [];

    // 0. Incoming Notification Pop-Out Toast (transient 2.6s spotlight)
    if (incomingToast) {
      list.push({
        id: `toast:${incomingToast.key}`,
        kind: 'notification-toast',
        title: incomingToast.title
          ? `${incomingToast.appName} · ${incomingToast.title}`
          : incomingToast.appName,
        subtitle: incomingToast.text || incomingToast.subText || 'New notification',
        accentColor: '#60A5FA',
        notificationKey: incomingToast.key,
        packageName: incomingToast.packageName,
      });
    }

    // 1. Incoming / Active Call
    const callNotif = notifications.find(
      (n) =>
        n.category === 'call' ||
        (n.isOngoing &&
          (n.packageName.includes('dialer') ||
            n.packageName.includes('incallui') ||
            n.title.toLowerCase().includes('incoming call') ||
            n.text.toLowerCase().includes('ongoing call')))
    );
    if (callNotif) {
      list.push({
        id: `call:${callNotif.key}`,
        kind: 'call',
        title: callNotif.title || 'Active Call',
        subtitle: callNotif.text || callNotif.appName,
        accentColor: '#34D399',
        notificationKey: callNotif.key,
        packageName: callNotif.packageName,
        whenTime: callNotif.whenTime,
        usesChronometer: callNotif.usesChronometer,
      });
    }

    // 2. Built-in Quick Timer (or Timer Done flash)
    if (quickTimerEndMs && quickTimerEndMs > Date.now()) {
      list.push({
        id: 'quick-timer',
        kind: 'quick-timer',
        title: 'Quick Timer',
        subtitle: 'Tap to add +1m or stop',
        accentColor: '#FB923C',
        countdownEndMs: quickTimerEndMs,
      });
    } else if (quickTimerDoneFlash) {
      list.push({
        id: 'quick-timer-done',
        kind: 'quick-timer',
        title: 'Timer Complete',
        subtitle: 'Countdown finished',
        accentColor: '#4ADE80',
      });
    }

    // 3. Charging Spotlight (just plugged in)
    if (chargingFlash && isCharging) {
      const label =
        chargingType === 'wireless'
          ? 'Wireless Charging'
          : chargingType === 'usb'
            ? 'USB Charging'
            : 'Charging';
      list.push({
        id: 'charging-flash',
        kind: 'charging',
        title: label,
        subtitle: batteryPercent >= 0 ? `${batteryPercent}%` : 'Connected',
        accentColor: '#4ADE80',
        batteryPercent,
        chargingType,
      });
    }

    // 4. System Active Timer / Stopwatch notification
    const timerNotif = notifications.find((n) => {
      const hay = `${n.packageName} ${n.title} ${n.text}`.toLowerCase();
      return (
        n.isOngoing &&
        (n.category === 'alarm' ||
          hay.includes('timer') ||
          hay.includes('stopwatch') ||
          (n.usesChronometer && hay.includes('clock')))
      );
    });
    if (timerNotif) {
      list.push({
        id: `timer:${timerNotif.key}`,
        kind: 'timer',
        title: timerNotif.title || 'Timer',
        subtitle: timerNotif.text || timerNotif.appName,
        accentColor: '#FB923C',
        notificationKey: timerNotif.key,
        packageName: timerNotif.packageName,
        whenTime: timerNotif.whenTime,
        usesChronometer: timerNotif.usesChronometer,
      });
    }

    // 5. Now Playing Media
    if (media && (media.title || media.artist)) {
      list.push({
        id: `media:${media.packageName}`,
        kind: 'media',
        title: media.title || 'Now Playing',
        subtitle: media.artist || media.album || 'Media',
        accentColor: '#38BDF8',
        packageName: media.packageName,
        artworkUri: media.artworkUri,
        isPlaying: media.isPlaying,
        durationMs: media.durationMs,
        positionMs: media.positionMs,
      });
    }

    // 6. Ongoing System Activities (Hotspot, Navigation, Screen/Voice Recording)
    const ongoingNotif = notifications.find((n) => {
      if (!n.isOngoing) return false;
      if (callNotif && n.key === callNotif.key) return false;
      if (timerNotif && n.key === timerNotif.key) return false;
      const hay = `${n.title} ${n.text} ${n.appName}`.toLowerCase();
      return (
        n.category === 'navigation' ||
        n.category === 'progress' ||
        hay.includes('hotspot') ||
        hay.includes('recording') ||
        hay.includes('navigation') ||
        hay.includes('tethering') ||
        hay.includes('casting')
      );
    });
    if (ongoingNotif) {
      list.push({
        id: `ongoing:${ongoingNotif.key}`,
        kind: 'ongoing',
        title: ongoingNotif.title || ongoingNotif.appName,
        subtitle: ongoingNotif.text || ongoingNotif.appName,
        accentColor: '#A78BFA',
        notificationKey: ongoingNotif.key,
        packageName: ongoingNotif.packageName,
      });
    }

    // 7. Low Battery Alert (<= 15% and not charging) or Persistent Charging Status
    if (!isCharging && batteryPercent > 0 && batteryPercent <= 15) {
      list.push({
        id: 'low-battery',
        kind: 'low-battery',
        title: 'Low Battery',
        subtitle: `${batteryPercent}% remaining`,
        accentColor: '#F87171',
        batteryPercent,
      });
    } else if (isCharging && !chargingFlash) {
      list.push({
        id: 'charging-steady',
        kind: 'charging',
        title:
          chargingType === 'wireless' ? 'Wireless Charging' : 'Charging',
        subtitle: batteryPercent >= 0 ? `${batteryPercent}%` : 'Connected',
        accentColor: '#4ADE80',
        batteryPercent,
        chargingType,
      });
    }

    return list;
  }, [
    incomingToast,
    notifications,
    media,
    quickTimerEndMs,
    quickTimerDoneFlash,
    isCharging,
    chargingType,
    batteryPercent,
    chargingFlash,
  ]);

  const playPause = useCallback(async () => {
    const ok = await NotificationsBridge.mediaPlayPause();
    if (ok) {
      setMedia((prev) =>
        prev ? { ...prev, isPlaying: !prev.isPlaying } : prev
      );
      setTimeout(() => {
        NotificationsBridge.getActiveMediaSession()
          .then(setMedia)
          .catch(() => {});
      }, 250);
    }
  }, []);

  const nextTrack = useCallback(async () => {
    await NotificationsBridge.mediaNext();
    setTimeout(() => {
      NotificationsBridge.getActiveMediaSession().then(setMedia).catch(() => {});
    }, 300);
  }, []);

  const previousTrack = useCallback(async () => {
    await NotificationsBridge.mediaPrevious();
    setTimeout(() => {
      NotificationsBridge.getActiveMediaSession().then(setMedia).catch(() => {});
    }, 300);
  }, []);

  const seekTo = useCallback(async (positionMs: number) => {
    setMedia((prev) => (prev ? { ...prev, positionMs } : prev));
    await NotificationsBridge.mediaSeekTo(positionMs);
  }, []);

  const openActivity = useCallback(async (activity: IslandActivity) => {
    if (activity.kind === 'notification-toast') {
      setIncomingToast(null);
    }
    if (activity.notificationKey) {
      await NotificationsBridge.openNotification(activity.notificationKey);
      return true;
    }
    return false;
  }, []);

  return {
    activities,
    batteryPercent,
    isCharging,
    chargingType,
    chargingToastNonce,
    hasQuickTimer: Boolean(quickTimerEndMs && quickTimerEndMs > Date.now()),
    startQuickTimer,
    addQuickTimerMinute,
    cancelQuickTimer,
    playPause,
    nextTrack,
    previousTrack,
    seekTo,
    openActivity,
  };
}
