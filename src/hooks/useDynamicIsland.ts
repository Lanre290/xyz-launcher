import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState } from 'react-native';
import {
  ActiveMediaSession,
  AudioOutputType,
  ChargingType,
  GlassNotificationItem,
  isNotificationsModuleAvailable,
  isSystemControlAvailable,
  NotificationsBridge,
  RingerMode,
  SystemControlBridge,
} from '../native/systemBridge';
import {
  isWidgetsModuleAvailable,
  WidgetsBridge,
} from '../native/widgetsBridge';
import { hapticMedium } from '../animations/springs';

export type IslandActivityKind =
  | 'notification-toast'
  | 'call'
  | 'screen-recording'
  | 'navigation'
  | 'quick-timer'
  | 'timer'
  | 'media'
  | 'bluetooth'
  | 'dnd'
  | 'silent'
  | 'charging'
  | 'low-battery'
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
  pausedRemainingMs?: number;
  deviceName?: string;
}

export function useDynamicIsland(enabled: boolean) {
  const [batteryPercent, setBatteryPercent] = useState<number>(-1);
  const [isCharging, setIsCharging] = useState<boolean>(false);
  const [chargingType, setChargingType] = useState<ChargingType>('none');
  const [chargingFlash, setChargingFlash] = useState<boolean>(false);
  const [chargingToastNonce, setChargingToastNonce] = useState<number>(0);

  const [dndEnabled, setDndEnabled] = useState<boolean>(false);
  const [ringerMode, setRingerMode] = useState<RingerMode>('normal');
  const [audioOutputType, setAudioOutputType] =
    useState<AudioOutputType>('speaker');
  const [audioOutputName, setAudioOutputName] = useState<string>('');
  const [btDeviceBattery, setBtDeviceBattery] = useState<number>(-1);

  const [media, setMedia] = useState<ActiveMediaSession | null>(null);
  const [notifications, setNotifications] = useState<GlassNotificationItem[]>([]);

  // Incoming Notification Pop-Out toast (2.6s transient preview banner)
  const [incomingToast, setIncomingToast] =
    useState<GlassNotificationItem | null>(null);
  const seenNotifKeysRef = useRef<Set<string> | null>(null);
  const toastTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // Built-in Quick Timer with Pause / Resume support
  const [quickTimerEndMs, setQuickTimerEndMs] = useState<number | null>(null);
  const [quickTimerPausedMs, setQuickTimerPausedMs] = useState<number | null>(
    null
  );
  const [quickTimerDoneFlash, setQuickTimerDoneFlash] =
    useState<boolean>(false);
  const timerDoneFlashRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const prevChargingRef = useRef<boolean | null>(null);
  const flashTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const notifDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const optimisticPlayRef = useRef<{
    expected: boolean;
    expiresAt: number;
  } | null>(null);
  const reconcilePlayTimerRef = useRef<ReturnType<typeof setTimeout> | null>(
    null
  );

  const applyMediaSession = useCallback((next: ActiveMediaSession | null) => {
    if (!next) {
      optimisticPlayRef.current = null;
      setMedia(null);
      return;
    }
    const hold = optimisticPlayRef.current;
    if (hold) {
      if (Date.now() < hold.expiresAt) {
        if (next.isPlaying === hold.expected) {
          optimisticPlayRef.current = null;
          setMedia(next);
        } else {
          setMedia({ ...next, isPlaying: hold.expected });
        }
        return;
      }
      optimisticPlayRef.current = null;
    }
    setMedia(next);
  }, []);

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
    if (!quickTimerEndMs || quickTimerPausedMs !== null) return;
    const remaining = quickTimerEndMs - Date.now();
    if (remaining <= 0) {
      setQuickTimerEndMs(null);
      return;
    }
    const timeout = setTimeout(() => {
      setQuickTimerEndMs(null);
      setQuickTimerPausedMs(null);
      setQuickTimerDoneFlash(true);
      hapticMedium();
      if (timerDoneFlashRef.current) clearTimeout(timerDoneFlashRef.current);
      timerDoneFlashRef.current = setTimeout(() => {
        setQuickTimerDoneFlash(false);
      }, 4000);
    }, remaining);
    return () => clearTimeout(timeout);
  }, [quickTimerEndMs, quickTimerPausedMs]);

  const startQuickTimer = useCallback((minutes: number) => {
    const mins = Math.max(0.5, minutes);
    setQuickTimerDoneFlash(false);
    setQuickTimerPausedMs(null);
    setQuickTimerEndMs(Date.now() + Math.round(mins * 60_000));
  }, []);

  const togglePauseQuickTimer = useCallback(() => {
    if (quickTimerPausedMs !== null) {
      setQuickTimerEndMs(Date.now() + Math.max(1000, quickTimerPausedMs));
      setQuickTimerPausedMs(null);
    } else if (quickTimerEndMs && quickTimerEndMs > Date.now()) {
      setQuickTimerPausedMs(Math.max(1000, quickTimerEndMs - Date.now()));
      setQuickTimerEndMs(null);
    }
  }, [quickTimerEndMs, quickTimerPausedMs]);

  const addQuickTimerMinute = useCallback(() => {
    if (quickTimerPausedMs !== null) {
      setQuickTimerPausedMs((p) => (p ?? 0) + 60_000);
      return;
    }
    setQuickTimerEndMs((prev) =>
      prev && prev > Date.now() ? prev + 60_000 : Date.now() + 60_000
    );
  }, [quickTimerPausedMs]);

  const cancelQuickTimer = useCallback(() => {
    setQuickTimerEndMs(null);
    setQuickTimerPausedMs(null);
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
          setChargingType(
            state.chargingType ?? (state.isCharging ? 'ac' : 'none')
          );
          setDndEnabled(Boolean(state.dndEnabled));
          setRingerMode(state.ringerMode ?? 'normal');
          setAudioOutputType(state.audioOutputType ?? 'speaker');
          setAudioOutputName(state.audioOutputName ?? '');
          prevChargingRef.current = state.isCharging;
        }
      } catch {
        // Non-fatal
      }
    }

    if (isWidgetsModuleAvailable) {
      try {
        const btList = await WidgetsBridge.getBluetoothDeviceBatteries();
        const connected = btList.find((d) => d.connected) ?? btList[0];
        if (connected && connected.batteryPercent >= 0) {
          setBtDeviceBattery(connected.batteryPercent);
        } else {
          setBtDeviceBattery(-1);
        }
      } catch {
        // Non-fatal
      }
    }

    if (isNotificationsModuleAvailable) {
      try {
        const granted = await NotificationsBridge.isAccessEnabled();
        if (!granted) {
          applyMediaSession(null);
          setNotifications([]);
          return;
        }
        const [session, notifs] = await Promise.all([
          NotificationsBridge.getActiveMediaSession(),
          NotificationsBridge.getActiveNotifications(),
        ]);
        applyMediaSession(session);
        handleIncomingNotifications(notifs);
      } catch {
        // Non-fatal
      }
    }
  }, [enabled, handleIncomingNotifications, applyMediaSession]);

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
            .then(applyMediaSession)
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
      if (reconcilePlayTimerRef.current)
        clearTimeout(reconcilePlayTimerRef.current);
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
        subtitle:
          incomingToast.text || incomingToast.subText || 'New notification',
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
        subtitle: callNotif.text || 'mobile',
        accentColor: '#30D158',
        notificationKey: callNotif.key,
        packageName: callNotif.packageName,
        whenTime: callNotif.whenTime,
        usesChronometer: callNotif.usesChronometer,
      });
    }

    // 2. Screen Recording / Voice Recording
    const recordingNotif = notifications.find((n) => {
      if (!n.isOngoing) return false;
      if (callNotif && n.key === callNotif.key) return false;
      const hay = `${n.title} ${n.text} ${n.appName} ${n.packageName}`.toLowerCase();
      return (
        hay.includes('screen record') ||
        hay.includes('recording screen') ||
        hay.includes('voice record') ||
        hay.includes('recorder')
      );
    });
    if (recordingNotif) {
      list.push({
        id: `rec:${recordingNotif.key}`,
        kind: 'screen-recording',
        title: recordingNotif.title || 'Screen Recording',
        subtitle: recordingNotif.text || 'Recording',
        accentColor: '#FF453A',
        notificationKey: recordingNotif.key,
        packageName: recordingNotif.packageName,
        whenTime: recordingNotif.whenTime || recordingNotif.postTime,
        usesChronometer: true,
      });
    }

    // 3. Built-in Quick Timer (running, paused, or done flash)
    if (
      (quickTimerEndMs && quickTimerEndMs > Date.now()) ||
      quickTimerPausedMs !== null
    ) {
      list.push({
        id: 'quick-timer',
        kind: 'quick-timer',
        title: 'Timer',
        subtitle: quickTimerPausedMs !== null ? 'Paused' : 'Running',
        accentColor: '#FF9F0A',
        countdownEndMs: quickTimerEndMs ?? undefined,
        pausedRemainingMs: quickTimerPausedMs ?? undefined,
      });
    } else if (quickTimerDoneFlash) {
      list.push({
        id: 'quick-timer-done',
        kind: 'quick-timer',
        title: 'Timer',
        subtitle: 'Done',
        accentColor: '#30D158',
      });
    }

    // 4. Charging Spotlight (just plugged in)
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
        accentColor: '#30D158',
        batteryPercent,
        chargingType,
      });
    }

    // 5. System Active Timer / Stopwatch notification
    const timerNotif = notifications.find((n) => {
      if (callNotif && n.key === callNotif.key) return false;
      if (recordingNotif && n.key === recordingNotif.key) return false;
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
        accentColor: '#FF9F0A',
        notificationKey: timerNotif.key,
        packageName: timerNotif.packageName,
        whenTime: timerNotif.whenTime,
        usesChronometer: timerNotif.usesChronometer,
      });
    }

    // 6. Now Playing Media
    if (media && (media.title || media.artist)) {
      list.push({
        id: `media:${media.packageName}`,
        kind: 'media',
        title: media.title || 'Now Playing',
        subtitle: media.artist || media.album || 'Media',
        accentColor: '#FF6B9D',
        packageName: media.packageName,
        artworkUri: media.artworkUri,
        isPlaying: media.isPlaying,
        durationMs: media.durationMs,
        positionMs: media.positionMs,
      });
    }

    // 7. Turn-by-Turn Navigation (Google Maps / Waze)
    const navNotif = notifications.find((n) => {
      if (!n.isOngoing) return false;
      if (callNotif && n.key === callNotif.key) return false;
      if (recordingNotif && n.key === recordingNotif.key) return false;
      if (timerNotif && n.key === timerNotif.key) return false;
      const hay = `${n.packageName} ${n.title} ${n.text}`.toLowerCase();
      return (
        n.category === 'navigation' ||
        hay.includes('maps') ||
        hay.includes('waze') ||
        hay.includes('navigation')
      );
    });
    if (navNotif) {
      list.push({
        id: `nav:${navNotif.key}`,
        kind: 'navigation',
        title: navNotif.title || 'Navigation',
        subtitle: navNotif.text || navNotif.appName,
        accentColor: '#38BDF8',
        notificationKey: navNotif.key,
        packageName: navNotif.packageName,
      });
    }

    // 8. Connected Bluetooth Audio Accessory (Earbuds / Headphones)
    if (audioOutputType === 'bluetooth' && audioOutputName) {
      list.push({
        id: `bt:${audioOutputName}`,
        kind: 'bluetooth',
        title: 'Connected',
        subtitle: audioOutputName,
        deviceName: audioOutputName,
        batteryPercent: btDeviceBattery >= 0 ? btDeviceBattery : undefined,
        accentColor: '#30D158',
      });
    }

    // 9. Do Not Disturb active pill
    if (dndEnabled) {
      list.push({
        id: 'dnd-active',
        kind: 'dnd',
        title: 'Do Not Disturb',
        subtitle: 'On',
        accentColor: '#818CF8',
      });
    }

    // 10. Silent Mode indicator (when not in DND)
    if (!dndEnabled && ringerMode === 'silent') {
      list.push({
        id: 'silent-mode',
        kind: 'silent',
        title: 'Silent',
        subtitle: 'Ringer muted',
        accentColor: '#FF453A',
      });
    }

    // 11. Other Ongoing System Activities (Hotspot, Casting, Progress)
    const ongoingNotif = notifications.find((n) => {
      if (!n.isOngoing) return false;
      if (callNotif && n.key === callNotif.key) return false;
      if (recordingNotif && n.key === recordingNotif.key) return false;
      if (timerNotif && n.key === timerNotif.key) return false;
      if (navNotif && n.key === navNotif.key) return false;
      const hay = `${n.title} ${n.text} ${n.appName}`.toLowerCase();
      return (
        n.category === 'progress' ||
        hay.includes('hotspot') ||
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

    // 12. Low Battery Alert (<= 20% and not charging) or Persistent Charging Status
    if (!isCharging && batteryPercent > 0 && batteryPercent <= 20) {
      list.push({
        id: 'low-battery',
        kind: 'low-battery',
        title: 'Low Battery',
        subtitle: `${batteryPercent}%`,
        accentColor: '#FF453A',
        batteryPercent,
      });
    } else if (isCharging && !chargingFlash) {
      list.push({
        id: 'charging-steady',
        kind: 'charging',
        title:
          chargingType === 'wireless' ? 'Wireless Charging' : 'Charging',
        subtitle: batteryPercent >= 0 ? `${batteryPercent}%` : 'Connected',
        accentColor: '#30D158',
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
    quickTimerPausedMs,
    quickTimerDoneFlash,
    isCharging,
    chargingType,
    batteryPercent,
    chargingFlash,
    audioOutputType,
    audioOutputName,
    btDeviceBattery,
    dndEnabled,
    ringerMode,
  ]);

  const playPause = useCallback(async () => {
    setMedia((prev) => {
      if (!prev) return prev;
      const target = !prev.isPlaying;
      optimisticPlayRef.current = {
        expected: target,
        expiresAt: Date.now() + 1400,
      };
      return { ...prev, isPlaying: target };
    });

    const ok = await NotificationsBridge.mediaPlayPause();
    if (!ok) {
      optimisticPlayRef.current = null;
      NotificationsBridge.getActiveMediaSession()
        .then(applyMediaSession)
        .catch(() => {});
      return;
    }

    if (reconcilePlayTimerRef.current)
      clearTimeout(reconcilePlayTimerRef.current);
    reconcilePlayTimerRef.current = setTimeout(() => {
      optimisticPlayRef.current = null;
      NotificationsBridge.getActiveMediaSession()
        .then(applyMediaSession)
        .catch(() => {});
    }, 1450);
  }, [applyMediaSession]);

  const nextTrack = useCallback(async () => {
    optimisticPlayRef.current = null;
    await NotificationsBridge.mediaNext();
    setTimeout(() => {
      NotificationsBridge.getActiveMediaSession()
        .then(applyMediaSession)
        .catch(() => {});
    }, 300);
  }, [applyMediaSession]);

  const previousTrack = useCallback(async () => {
    optimisticPlayRef.current = null;
    await NotificationsBridge.mediaPrevious();
    setTimeout(() => {
      NotificationsBridge.getActiveMediaSession()
        .then(applyMediaSession)
        .catch(() => {});
    }, 300);
  }, [applyMediaSession]);

  const seekTo = useCallback(async (positionMs: number) => {
    setMedia((prev) => (prev ? { ...prev, positionMs } : prev));
    await NotificationsBridge.mediaSeekTo(positionMs);
  }, []);

  const toggleDnd = useCallback(async () => {
    const next = !dndEnabled;
    const ok = await SystemControlBridge.setDndEnabled(next);
    if (ok) {
      setDndEnabled(next);
    } else {
      await SystemControlBridge.openDndPermissionSettings();
    }
  }, [dndEnabled]);

  const cycleRingerMode = useCallback(async () => {
    const next = await SystemControlBridge.cycleRingerMode();
    if (next) setRingerMode(next);
  }, []);

  const openAudioOutput = useCallback(async () => {
    await SystemControlBridge.openBluetoothSettings();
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
    hasQuickTimer: Boolean(
      (quickTimerEndMs && quickTimerEndMs > Date.now()) ||
        quickTimerPausedMs !== null
    ),
    quickTimerPaused: quickTimerPausedMs !== null,
    startQuickTimer,
    togglePauseQuickTimer,
    addQuickTimerMinute,
    cancelQuickTimer,
    playPause,
    nextTrack,
    previousTrack,
    seekTo,
    toggleDnd,
    cycleRingerMode,
    openAudioOutput,
    openActivity,
  };
}
