import { useCallback, useEffect, useState } from 'react';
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

  const refresh = useCallback(async () => {
    if (!isNotificationsModuleAvailable) return;
    const granted = await NotificationsBridge.isAccessEnabled();
    setAccessEnabled(granted);
    if (!granted) {
      setNotifications([]);
      setMedia(null);
      return;
    }
    const [notifs, session] = await Promise.all([
      NotificationsBridge.getActiveNotifications(),
      NotificationsBridge.getActiveMediaSession(),
    ]);
    setNotifications(notifs);
    setMedia(session);
  }, []);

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
          if (next?.artworkUri) setMedia(next);
        })
        .catch(() => {});
    }, 450);
    const t2 = setTimeout(() => {
      NotificationsBridge.getActiveMediaSession()
        .then((next) => {
          if (next?.artworkUri) setMedia(next);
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
          .then(setMedia)
          .catch(() => {});
      }
    });
    const appSub = AppState.addEventListener('change', (appState) => {
      if (appState === 'active' && active) {
        refresh();
      }
    });

    return () => {
      unsubNotifs();
      unsubMedia();
      appSub.remove();
    };
  }, [active, refresh]);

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
    return ok;
  }, []);

  const nextTrack = useCallback(async () => {
    const ok = await NotificationsBridge.mediaNext();
    if (ok) {
      setTimeout(() => {
        NotificationsBridge.getActiveMediaSession()
          .then(setMedia)
          .catch(() => {});
      }, 300);
    }
    return ok;
  }, []);

  const previousTrack = useCallback(async () => {
    const ok = await NotificationsBridge.mediaPrevious();
    if (ok) {
      setTimeout(() => {
        NotificationsBridge.getActiveMediaSession()
          .then(setMedia)
          .catch(() => {});
      }, 300);
    }
    return ok;
  }, []);

  const triggerCustomAction = useCallback(async (actionId: string) => {
    const ok = await NotificationsBridge.mediaCustomAction(actionId);
    if (ok) {
      setTimeout(() => {
        NotificationsBridge.getActiveMediaSession()
          .then(setMedia)
          .catch(() => {});
      }, 280);
    }
    return ok;
  }, []);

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
