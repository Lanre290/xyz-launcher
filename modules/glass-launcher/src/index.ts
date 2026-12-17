import { requireNativeViewManager, requireOptionalNativeModule } from 'expo-modules-core';
import type { ViewProps } from 'react-native';
import type { GlassLauncherNativeModule } from './GlassLauncher.types';
import type {
  GlassNotificationsNativeModule,
  GlassSystemControlNativeModule,
} from './GlassSystem.types';
import type { GlassWidgetsNativeModule } from './GlassWidgets.types';
import type { GlassGesturesNativeModule } from './GlassGestures.types';
import type { GlassLockScreenNativeModule } from './GlassLockScreen.types';
import type { GlassOverlayNativeModule } from './GlassOverlay.types';

export * from './GlassLauncher.types';
export * from './GlassSystem.types';
export * from './GlassWidgets.types';
export * from './GlassGestures.types';
export * from './GlassLockScreen.types';
export * from './GlassOverlay.types';

const GlassLauncher =
  requireOptionalNativeModule<GlassLauncherNativeModule>('GlassLauncher');

export const GlassSystemControl =
  requireOptionalNativeModule<GlassSystemControlNativeModule>(
    'GlassSystemControl'
  );

export const GlassNotifications =
  requireOptionalNativeModule<GlassNotificationsNativeModule>(
    'GlassNotifications'
  );

export const GlassWidgets =
  requireOptionalNativeModule<GlassWidgetsNativeModule>('GlassWidgets');

export const GlassGestures =
  requireOptionalNativeModule<GlassGesturesNativeModule>('GlassGestures');

export const GlassLockScreen =
  requireOptionalNativeModule<GlassLockScreenNativeModule>('GlassLockScreen');

export const GlassOverlay =
  requireOptionalNativeModule<GlassOverlayNativeModule>('GlassOverlay');

export interface GlassAppWidgetViewProps extends ViewProps {
  appWidgetId: number;
}

export const GlassAppWidgetNativeView = GlassWidgets
  ? requireNativeViewManager<GlassAppWidgetViewProps>('GlassWidgets')
  : null;

export default GlassLauncher;
