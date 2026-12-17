import { Platform } from 'react-native';
import {
  ActiveMediaSession,
  AudioOutputType,
  BatteryChangedEvent,
  ChargingType,
  GlassNotificationItem,
  GlassNotifications,
  GlassSystemControl,
  MediaCustomAction,
  RingerMode,
  SystemControlState,
} from '../../modules/glass-launcher/src';

export type {
  SystemControlState,
  AudioOutputType,
  RingerMode,
  BatteryChangedEvent,
  ChargingType,
  GlassNotificationItem,
  ActiveMediaSession,
  MediaCustomAction,
};

export const isSystemControlAvailable =
  Platform.OS === 'android' && GlassSystemControl != null;

export const isNotificationsModuleAvailable =
  Platform.OS === 'android' && GlassNotifications != null;

export const SystemControlBridge = {
  getSystemState: () => GlassSystemControl?.getSystemState() ?? Promise.resolve(null),
  setTorchEnabled: (enabled: boolean) =>
    GlassSystemControl?.setTorchEnabled(enabled) ?? Promise.resolve(false),
  setBrightness: (normalized: number) =>
    GlassSystemControl?.setBrightness(normalized) ?? Promise.resolve(false),
  setAutoBrightness: (enabled: boolean) =>
    GlassSystemControl?.setAutoBrightness(enabled) ?? Promise.resolve(false),
  cycleScreenTimeout: () =>
    GlassSystemControl?.cycleScreenTimeout() ?? Promise.resolve(-1),
  setVolume: (normalized: number, streamType: 'music' | 'ring' | 'alarm' = 'music') =>
    GlassSystemControl?.setVolume(normalized, streamType) ?? Promise.resolve(false),
  cycleRingerMode: () =>
    GlassSystemControl?.cycleRingerMode() ?? Promise.resolve('normal' as const),
  setRotationLocked: (locked: boolean) =>
    GlassSystemControl?.setRotationLocked(locked) ?? Promise.resolve(false),
  setDndEnabled: (enabled: boolean) =>
    GlassSystemControl?.setDndEnabled(enabled) ?? Promise.resolve(false),
  openWriteSettingsPermission: () =>
    GlassSystemControl?.openWriteSettingsPermission() ?? Promise.resolve(false),
  openDndPermissionSettings: () =>
    GlassSystemControl?.openDndPermissionSettings() ?? Promise.resolve(false),
  openInternetPanel: () =>
    GlassSystemControl?.openInternetPanel() ?? Promise.resolve(false),
  openBluetoothSettings: () =>
    GlassSystemControl?.openBluetoothSettings() ?? Promise.resolve(false),
  openAirplaneModeSettings: () =>
    GlassSystemControl?.openAirplaneModeSettings() ?? Promise.resolve(false),
  openLocationSettings: () =>
    GlassSystemControl?.openLocationSettings() ?? Promise.resolve(false),
  openPowerSaveSettings: () =>
    GlassSystemControl?.openPowerSaveSettings() ?? Promise.resolve(false),
  openNfcSettings: () =>
    GlassSystemControl?.openNfcSettings() ?? Promise.resolve(false),
  openHotspotSettings: () =>
    GlassSystemControl?.openHotspotSettings() ?? Promise.resolve(false),
  openCastSettings: () =>
    GlassSystemControl?.openCastSettings() ?? Promise.resolve(false),
  openDisplaySettings: () =>
    GlassSystemControl?.openDisplaySettings() ?? Promise.resolve(false),
  openSystemSettings: () =>
    GlassSystemControl?.openSystemSettings() ?? Promise.resolve(false),
  openCamera: () =>
    GlassSystemControl?.openCamera() ?? Promise.resolve(false),
  openTimer: () =>
    GlassSystemControl?.openTimer() ?? Promise.resolve(false),
  openAlarms: () =>
    GlassSystemControl?.openAlarms() ?? Promise.resolve(false),
  openCalculator: () =>
    GlassSystemControl?.openCalculator() ?? Promise.resolve(false),
  subscribeTorchChanged: (listener: (enabled: boolean) => void) => {
    if (!GlassSystemControl) return () => {};
    const sub = GlassSystemControl.addListener('onTorchChanged', (e) =>
      listener(e.enabled)
    );
    return () => sub.remove();
  },
  subscribeBatteryChanged: (listener: (event: BatteryChangedEvent) => void) => {
    if (!GlassSystemControl) return () => {};
    const sub = GlassSystemControl.addListener('onBatteryChanged', listener);
    return () => sub.remove();
  },
};

export const NotificationsBridge = {
  isAccessEnabled: () =>
    GlassNotifications?.isNotificationAccessEnabled() ?? Promise.resolve(false),
  openAccessSettings: () =>
    GlassNotifications?.openNotificationAccessSettings() ?? Promise.resolve(false),
  getActiveNotifications: () =>
    GlassNotifications?.getActiveNotifications() ?? Promise.resolve([]),
  getNotificationHistory: () =>
    GlassNotifications?.getNotificationHistory() ?? Promise.resolve([]),
  clearNotificationHistory: () =>
    GlassNotifications?.clearNotificationHistory() ?? Promise.resolve(false),
  openAppNotificationSettings: (packageName: string) =>
    GlassNotifications?.openAppNotificationSettings(packageName) ??
    Promise.resolve(false),
  dismissNotification: (key: string) =>
    GlassNotifications?.dismissNotification(key) ?? Promise.resolve(false),
  dismissAllNotifications: () =>
    GlassNotifications?.dismissAllNotifications() ?? Promise.resolve(false),
  openNotification: (key: string) =>
    GlassNotifications?.openNotification(key) ?? Promise.resolve(false),
  getActiveMediaSession: () =>
    GlassNotifications?.getActiveMediaSession() ?? Promise.resolve(null),
  mediaPlayPause: () =>
    GlassNotifications?.mediaPlayPause() ?? Promise.resolve(false),
  mediaNext: () =>
    GlassNotifications?.mediaNext() ?? Promise.resolve(false),
  mediaPrevious: () =>
    GlassNotifications?.mediaPrevious() ?? Promise.resolve(false),
  mediaSeekTo: (positionMs: number) =>
    GlassNotifications?.mediaSeekTo(positionMs) ?? Promise.resolve(false),
  mediaCustomAction: (actionId: string) =>
    GlassNotifications?.mediaCustomAction(actionId) ?? Promise.resolve(false),
  subscribeNotificationsChanged: (listener: () => void) => {
    if (!GlassNotifications) return () => {};
    const sub = GlassNotifications.addListener('onNotificationsChanged', listener);
    return () => sub.remove();
  },
  subscribeMediaSessionChanged: (listener: () => void) => {
    if (!GlassNotifications) return () => {};
    const sub = GlassNotifications.addListener('onMediaSessionChanged', listener);
    return () => sub.remove();
  },
};
