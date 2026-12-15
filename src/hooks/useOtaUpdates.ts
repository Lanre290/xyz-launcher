import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';
import * as Updates from 'expo-updates';

export type OtaStatus =
  | 'idle'
  | 'checking'
  | 'downloading'
  | 'ready'
  | 'up-to-date'
  | 'error';

const AUTO_CHECK_COOLDOWN_MS = 30 * 60 * 1000; // 30 minutes

export function useOtaUpdates() {
  const [status, setStatus] = useState<OtaStatus>('idle');
  const lastCheckRef = useRef(0);

  const checkForUpdate = useCallback(async (manual: boolean = false) => {
    if (__DEV__ || !Updates.isEnabled) {
      if (manual) setStatus('up-to-date');
      return;
    }

    const now = Date.now();
    if (!manual && now - lastCheckRef.current < AUTO_CHECK_COOLDOWN_MS) {
      return;
    }
    lastCheckRef.current = now;

    try {
      setStatus('checking');
      const result = await Updates.checkForUpdateAsync();
      if (result.isAvailable) {
        setStatus('downloading');
        await Updates.fetchUpdateAsync();
        setStatus('ready');
      } else {
        setStatus(manual ? 'up-to-date' : 'idle');
      }
    } catch {
      setStatus(manual ? 'error' : 'idle');
    }
  }, []);

  const applyUpdate = useCallback(async () => {
    try {
      await Updates.reloadAsync();
    } catch {
      // Ignore if reload unavailable
    }
  }, []);

  useEffect(() => {
    // Check quietly shortly after launch so initial render stays instant
    const t = setTimeout(() => {
      checkForUpdate(false);
    }, 3500);

    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        checkForUpdate(false);
      }
    });

    return () => {
      clearTimeout(t);
      sub.remove();
    };
  }, [checkForUpdate]);

  return {
    status,
    updateReady: status === 'ready',
    checkNow: () => checkForUpdate(true),
    applyUpdate,
  };
}
