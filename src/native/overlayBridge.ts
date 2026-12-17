import { Platform } from 'react-native';
import { GlassOverlay } from '../../modules/glass-launcher/src';

export const isOverlayModuleAvailable =
  Platform.OS === 'android' && GlassOverlay != null;

export const OverlayBridge = {
  canDrawOverlays: () =>
    GlassOverlay?.canDrawOverlays() ?? Promise.resolve(false),
  openOverlayPermissionSettings: () =>
    GlassOverlay?.openOverlayPermissionSettings() ?? Promise.resolve(false),
  startSystemOverlay: (
    pinnedPackages: string[],
    edgeSide: 'left' | 'right' = 'right'
  ) =>
    GlassOverlay?.startSystemOverlay(pinnedPackages, edgeSide) ??
    Promise.resolve(false),
  stopSystemOverlay: () =>
    GlassOverlay?.stopSystemOverlay() ?? Promise.resolve(false),
  isSystemOverlayRunning: () =>
    GlassOverlay?.isSystemOverlayRunning() ?? Promise.resolve(false),
  setLauncherForeground: (inForeground: boolean) =>
    GlassOverlay?.setLauncherForeground(inForeground) ?? Promise.resolve(false),
};
