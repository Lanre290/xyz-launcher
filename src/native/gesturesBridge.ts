import { Platform } from 'react-native';
import { GlassGestures } from '../../modules/glass-launcher/src';

export const isGesturesModuleAvailable =
  Platform.OS === 'android' && GlassGestures != null;

export const GesturesBridge = {
  isAccessibilityEnabled: () =>
    GlassGestures?.isAccessibilityEnabled() ?? Promise.resolve(false),
  openAccessibilitySettings: () =>
    GlassGestures?.openAccessibilitySettings() ?? Promise.resolve(false),
  openOneHandedModeSettings: () =>
    GlassGestures?.openOneHandedModeSettings() ?? Promise.resolve(false),
  openDoubleTapWakeSettings: () =>
    GlassGestures?.openDoubleTapWakeSettings() ?? Promise.resolve(false),
  performLockScreen: () =>
    GlassGestures?.performLockScreen() ?? Promise.resolve(false),
  performRecents: () =>
    GlassGestures?.performRecents() ?? Promise.resolve(false),
  performScreenshot: () =>
    GlassGestures?.performScreenshot() ?? Promise.resolve(false),
  performPowerDialog: () =>
    GlassGestures?.performPowerDialog() ?? Promise.resolve(false),
};
