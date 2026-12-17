import { Platform } from 'react-native';
import GlassLauncher, {
  AppCategory,
  AppsChangedEvent,
  DisplayCutoutInfo,
  InstalledApp,
} from '../../modules/glass-launcher/src';

export type { AppCategory, InstalledApp, AppsChangedEvent, DisplayCutoutInfo };

/**
 * Checks whether the native Kotlin GlassLauncher module is linked and available.
 * Will be true in an Expo Development Build / Preview APK on Android,
 * and false on web/iOS/Expo Go.
 */
export const isNativeLauncherAvailable =
  Platform.OS === 'android' && GlassLauncher != null;

export async function getInstalledApps(): Promise<InstalledApp[]> {
  if (!GlassLauncher) {
    return [];
  }
  return GlassLauncher.getInstalledApps();
}

export async function launchApp(
  packageName: string,
  activityName?: string | null
): Promise<boolean> {
  if (!GlassLauncher) {
    return false;
  }
  return GlassLauncher.launchApp(packageName, activityName ?? null);
}

export async function openAppInfo(packageName: string): Promise<boolean> {
  if (!GlassLauncher) return false;
  return GlassLauncher.openAppInfo(packageName);
}

export async function requestUninstallApp(packageName: string): Promise<boolean> {
  if (!GlassLauncher) return false;
  return GlassLauncher.requestUninstallApp(packageName);
}

export async function isDefaultLauncher(): Promise<boolean> {
  if (!GlassLauncher) return false;
  return GlassLauncher.isDefaultLauncher();
}

export async function openDefaultLauncherSettings(): Promise<boolean> {
  if (!GlassLauncher) return false;
  return GlassLauncher.openDefaultLauncherSettings();
}

export async function openWallpaperSettings(): Promise<boolean> {
  if (!GlassLauncher) return false;
  return GlassLauncher.openWallpaperSettings();
}

export async function getDisplayCutoutInfo(): Promise<DisplayCutoutInfo | null> {
  if (!GlassLauncher || typeof GlassLauncher.getDisplayCutoutInfo !== 'function') {
    return null;
  }
  try {
    return await GlassLauncher.getDisplayCutoutInfo();
  } catch {
    return null;
  }
}

export function subscribeAppsChanged(
  listener: (event: AppsChangedEvent) => void
): () => void {
  if (!GlassLauncher) {
    return () => {};
  }
  const sub = GlassLauncher.addListener('onAppsChanged', listener);
  return () => sub.remove();
}
