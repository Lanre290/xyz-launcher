import { Platform } from 'react-native';
import { GlassLockScreen } from '../../modules/glass-launcher/src';

export const isLockScreenModuleAvailable =
  Platform.OS === 'android' && GlassLockScreen != null;

export const LockScreenBridge = {
  setShowWhenLocked: (enabled: boolean) =>
    GlassLockScreen?.setShowWhenLocked(enabled) ?? Promise.resolve(false),
  requestUnlock: () =>
    GlassLockScreen?.requestUnlock() ?? Promise.resolve(false),
  applyWallpaperToLockScreen: (imageUri: string) =>
    GlassLockScreen?.applyWallpaperToLockScreen(imageUri) ??
    Promise.resolve(false),
  subscribeScreenWoke: (listener: (isLocked: boolean) => void) => {
    if (!GlassLockScreen) return () => {};
    const sub = GlassLockScreen.addListener('onScreenWoke', (e) =>
      listener(e.isLocked)
    );
    return () => sub.remove();
  },
};
