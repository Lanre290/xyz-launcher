import { useCallback, useEffect, useState } from 'react';
import { AppState } from 'react-native';
import {
  getInstalledApps,
  InstalledApp,
  isDefaultLauncher,
  isNativeLauncherAvailable,
  subscribeAppsChanged,
} from '../native/launcherBridge';

export interface UseInstalledAppsResult {
  apps: InstalledApp[];
  loading: boolean;
  isDefault: boolean;
  nativeAvailable: boolean;
  refresh: () => Promise<void>;
}

export function useInstalledApps(): UseInstalledAppsResult {
  const [apps, setApps] = useState<InstalledApp[]>([]);
  const [loading, setLoading] = useState(true);
  const [isDefault, setIsDefault] = useState(false);

  const refresh = useCallback(async () => {
    if (!isNativeLauncherAvailable) {
      setLoading(false);
      return;
    }
    try {
      const [installed, defaultStatus] = await Promise.all([
        getInstalledApps(),
        isDefaultLauncher(),
      ]);
      setApps(installed);
      setIsDefault(defaultStatus);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    refresh();
  }, [refresh]);

  useEffect(() => {
    if (!isNativeLauncherAvailable) return;

    const unsubscribeApps = subscribeAppsChanged(() => {
      refresh();
    });

    const appStateSub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        isDefaultLauncher().then(setIsDefault).catch(() => {});
      }
    });

    return () => {
      unsubscribeApps();
      appStateSub.remove();
    };
  }, [refresh]);

  return {
    apps,
    loading,
    isDefault,
    nativeAvailable: isNativeLauncherAvailable,
    refresh,
  };
}
