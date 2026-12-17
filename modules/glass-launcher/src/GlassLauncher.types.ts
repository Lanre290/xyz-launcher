import { EventSubscription } from 'expo-modules-core';

export type AppCategory =
  | 'Social'
  | 'Entertainment'
  | 'Creativity'
  | 'Games'
  | 'Productivity'
  | 'Information'
  | 'Travel'
  | 'Utilities'
  | 'Other';

export interface InstalledApp {
  id: string;
  packageName: string;
  activityName: string;
  label: string;
  iconUri: string;
  category: AppCategory;
  firstInstallTime: number;
  isSystemApp: boolean;
}

export interface AppsChangedEvent {
  action: string;
  packageName: string;
}

export interface DisplayCutoutInfo {
  hasTopCutout: boolean;
  top: number;
  bottom: number;
  left: number;
  right: number;
  centerX: number;
  width: number;
  height: number;
  safeInsetTop: number;
}

export interface GlassLauncherNativeModule {
  getInstalledApps(): Promise<InstalledApp[]>;
  launchApp(packageName: string, activityName?: string | null): Promise<boolean>;
  openAppInfo(packageName: string): Promise<boolean>;
  requestUninstallApp(packageName: string): Promise<boolean>;
  isDefaultLauncher(): Promise<boolean>;
  openDefaultLauncherSettings(): Promise<boolean>;
  openWallpaperSettings(): Promise<boolean>;
  getDisplayCutoutInfo(): Promise<DisplayCutoutInfo>;
  addListener(
    eventName: 'onAppsChanged',
    listener: (event: AppsChangedEvent) => void
  ): EventSubscription;
}
