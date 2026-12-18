import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import {
  ActiveMediaSession,
  GlassNotificationItem,
  isNotificationsModuleAvailable,
  NotificationsBridge,
} from '../native/systemBridge';

export function useNotificationsAndMedia(active: boolean) {
  const [accessEnabled, setAccessEnabled] = useState(false);
  const [notifications, setNotifications] = useState<GlassNotificationItem[]>(
    []
  );
  const [media, setMedia] = useState<ActiveMediaSession | null>(null);
  const optimisticPlayRef = useRef<{
    expected: boolean;
    expiresAt: number;
  } | null>(null);
  const reconcileTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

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

  const refresh = useCallback(async () => {
    if (!isNotificationsModuleAvailable) return;
    const granted = await NotificationsBridge.isAccessEnabled();
    setAccessEnabled(granted);
    if (!granted) {
      setNotifications([]);
      applyMediaSession(null);
      return;
    }
    const [notifs, session] = await Promise.all([
      NotificationsBridge.getActiveNotifications(),
      NotificationsBridge.getActiveMediaSession(),
    ]);
    setNotifications(notifs);
    applyMediaSession(session);
  }, [applyMediaSession]);

  useEffect(() => {
    if (!active) return;
    // Defer native IPC by one beat so the entrance spring starts on frame 1 with zero hitch
    const timer = setTimeout(() => {
      refresh();
    }, 60);
    return () => clearTimeout(timer);
  }, [active, refresh]);

  // If track metadata arrived before Spotify/YouTube finished fetching artwork, auto-retry cleanly
  useEffect(() => {
    if (!active || !accessEnabled || !media?.title || media.artworkUri) return;
    const t1 = setTimeout(() => {
      NotificationsBridge.getActiveMediaSession()
        .then((next) => {
          if (next?.artworkUri) applyMediaSession(next);
        })
        .catch(() => {});
    }, 450);
    const t2 = setTimeout(() => {
      NotificationsBridge.getActiveMediaSession()
        .then((next) => {
          if (next?.artworkUri) applyMediaSession(next);
        })
        .catch(() => {});
    }, 1300);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [active, accessEnabled, media?.title, media?.artworkUri]);

  useEffect(() => {
    if (!isNotificationsModuleAvailable) return;

    const unsubNotifs = NotificationsBridge.subscribeNotificationsChanged(() => {
      if (active) refresh();
    });
    const unsubMedia = NotificationsBridge.subscribeMediaSessionChanged(() => {
      if (active) {
        NotificationsBridge.getActiveMediaSession()
          .then(applyMediaSession)
          .catch(() => {});
      }
    });
    const appSub = AppState.addEventListener('change', (appState) => {
      if (appState === 'active' && active) {
        refresh();
      }
    });

    return () => {
      if (reconcileTimerRef.current) clearTimeout(reconcileTimerRef.current);
      unsubNotifs();
      unsubMedia();
      appSub.remove();
    };
  }, [active, refresh, applyMediaSession]);

  const dismissNotification = useCallback(async (key: string) => {
    setNotifications((prev) => prev.filter((n) => n.key !== key));
    await NotificationsBridge.dismissNotification(key);
  }, []);

  const dismissAll = useCallback(async () => {
    setNotifications((prev) => prev.filter((n) => !n.isClearable));
    await NotificationsBridge.dismissAllNotifications();
  }, []);

  const openNotification = useCallback(async (key: string) => {
    return NotificationsBridge.openNotification(key);
  }, []);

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
      return false;
    }

    if (reconcileTimerRef.current) clearTimeout(reconcileTimerRef.current);
    reconcileTimerRef.current = setTimeout(() => {
      optimisticPlayRef.current = null;
      NotificationsBridge.getActiveMediaSession()
        .then(applyMediaSession)
        .catch(() => {});
    }, 1450);
    return true;
  }, [applyMediaSession]);

  const nextTrack = useCallback(async () => {
    optimisticPlayRef.current = null;
    const ok = await NotificationsBridge.mediaNext();
    if (ok) {
      setTimeout(() => {
        NotificationsBridge.getActiveMediaSession()
          .then(applyMediaSession)
          .catch(() => {});
      }, 300);
    }
    return ok;
  }, [applyMediaSession]);

  const previousTrack = useCallback(async () => {
    optimisticPlayRef.current = null;
    const ok = await NotificationsBridge.mediaPrevious();
    if (ok) {
      setTimeout(() => {
        NotificationsBridge.getActiveMediaSession()
          .then(applyMediaSession)
          .catch(() => {});
      }, 300);
    }
    return ok;
  }, [applyMediaSession]);

  const triggerCustomAction = useCallback(
    async (actionId: string) => {
      const ok = await NotificationsBridge.mediaCustomAction(actionId);
      if (ok) {
        setTimeout(() => {
          NotificationsBridge.getActiveMediaSession()
            .then(applyMediaSession)
            .catch(() => {});
        }, 280);
      }
      return ok;
    },
    [applyMediaSession]
  );

  return {
    available: isNotificationsModuleAvailable,
    accessEnabled,
    notifications,
    media,
    refresh,
    openAccessSettings: NotificationsBridge.openAccessSettings,
    dismissNotification,
    dismissAll,
    openNotification,
    playPause,
    nextTrack,
    previousTrack,
    triggerCustomAction,
  };
}
