import { EventSubscription } from 'expo-modules-core';

export interface ScreenWokeEvent {
  isLocked: boolean;
}

export interface GlassLockScreenNativeModule {
  setShowWhenLocked(enabled: boolean): Promise<boolean>;
  requestUnlock(): Promise<boolean>;
  applyWallpaperToLockScreen(imageUri: string): Promise<boolean>;
  addListener(
    eventName: 'onScreenWoke',
    listener: (event: ScreenWokeEvent) => void
  ): EventSubscription;
}
