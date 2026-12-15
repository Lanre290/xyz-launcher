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

export type IslandActivityKind =
  | 'call'
  | 'charging'
  | 'low-battery'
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
  batteryPercent?: number;
  chargingType?: ChargingType;
  whenTime?: number;
  usesChronometer?: boolean;
}

export function useDynamicIsland(enabled: boolean) {
  const [batteryPercent, setBatteryPercent] = useState<number>(-1);
  const [isCharging, setIsCharging] = useState<boolean>(false);
  const [chargingType, setChargingType] = useState<ChargingType>('none');
  const [chargingFlash, setChargingFlash] = useState<boolean>(false);

  const [media, setMedia] = useState<ActiveMediaSession | null>(null);
  const [notifications, setNotifications] = useState<GlassNotificationItem[]>([]);

  const prevChargingRef = useRef<boolean | null>(null);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const notifDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const triggerChargingFlash = useCallback(() => {
    setChargingFlash(true);
    if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
    flashTimerRef.current = setTimeout(() => {
      setChargingFlash(false);
    }, 4500);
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
        setNotifications(notifs);
      } catch {
        // Non-fatal
      }
    }
  }, [enabled]);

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
              .then(setNotifications)
              .catch(() => {});
          }, 260);
        })
      : () => {};

    const appSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        refreshAll();
      }
    });

    return () => {
      if (flashTimerRef.current) clearTimeout(flashTimerRef.current);
      if (notifDebounceRef.current) clearTimeout(notifDebounceRef.current);
      unsubBattery();
      unsubMedia();
      unsubNotifs();
      appSub.remove();
    };
  }, [enabled, refreshAll, triggerChargingFlash]);

  const activities = useMemo<IslandActivity[]>(() => {
    const list: IslandActivity[] = [];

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

    // 2. Charging Spotlight (just plugged in)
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

    // 3. Active Timer / Stopwatch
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

    // 4. Now Playing Media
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
      });
    }

    // 5. Ongoing System Activities (Hotspot, Navigation, Screen/Voice Recording)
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

    // 6. Low Battery Alert (<= 15% and not charging) or Persistent Charging Status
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
  }, [notifications, media, isCharging, chargingType, batteryPercent, chargingFlash]);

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

  const openActivity = useCallback(async (activity: IslandActivity) => {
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
    playPause,
    nextTrack,
    previousTrack,
    openActivity,
  };
}
