import { EventSubscription } from 'expo-modules-core';

export type RingerMode = 'normal' | 'vibrate' | 'silent';

export type AudioOutputType = 'speaker' | 'bluetooth' | 'headphones';

export type ChargingType = 'ac' | 'usb' | 'wireless' | 'none';

export interface BatteryChangedEvent {
  batteryPercent: number;
  isCharging: boolean;
  chargingType: ChargingType;
}

export interface SystemControlState {
  torchEnabled: boolean;
  brightness: number;
  autoBrightness: boolean;
  screenTimeoutMs: number;
  volume: number;
  ringerMode: RingerMode;
  audioOutputName: string;
  audioOutputType: AudioOutputType;
  rotationLocked: boolean;
  airplaneMode: boolean;
  wifiEnabled: boolean;
  wifiConnected: boolean;
  cellularConnected: boolean;
  bluetoothEnabled: boolean;
  locationEnabled: boolean;
  powerSaveMode: boolean;
  nfcEnabled: boolean;
  darkModeEnabled: boolean;
  dndEnabled: boolean;
  canWriteSettings: boolean;
  canAccessDnd: boolean;
  batteryPercent: number;
  isCharging: boolean;
  chargingType?: ChargingType;
}

export interface TorchChangedEvent {
  enabled: boolean;
}

export interface GlassSystemControlNativeModule {
  getSystemState(): Promise<SystemControlState>;
  setTorchEnabled(enabled: boolean): Promise<boolean>;
  setBrightness(normalized: number): Promise<boolean>;
  setAutoBrightness(enabled: boolean): Promise<boolean>;
  cycleScreenTimeout(): Promise<number>;
  setVolume(normalized: number, streamType?: 'music' | 'ring' | 'alarm'): Promise<boolean>;
  cycleRingerMode(): Promise<RingerMode>;
  setRotationLocked(locked: boolean): Promise<boolean>;
  setDndEnabled(enabled: boolean): Promise<boolean>;
  openWriteSettingsPermission(): Promise<boolean>;
  openDndPermissionSettings(): Promise<boolean>;
  openInternetPanel(): Promise<boolean>;
  openBluetoothSettings(): Promise<boolean>;
  openAirplaneModeSettings(): Promise<boolean>;
  openLocationSettings(): Promise<boolean>;
  openPowerSaveSettings(): Promise<boolean>;
  openNfcSettings(): Promise<boolean>;
  openHotspotSettings(): Promise<boolean>;
  openCastSettings(): Promise<boolean>;
  openDisplaySettings(): Promise<boolean>;
  openSystemSettings(): Promise<boolean>;
  openCamera(): Promise<boolean>;
  openTimer(): Promise<boolean>;
  openAlarms(): Promise<boolean>;
  openCalculator(): Promise<boolean>;
  addListener(
    eventName: 'onTorchChanged',
    listener: (event: TorchChangedEvent) => void
  ): EventSubscription;
  addListener(
    eventName: 'onBatteryChanged',
    listener: (event: BatteryChangedEvent) => void
  ): EventSubscription;
}

export interface GlassNotificationItem {
  key: string;
  packageName: string;
  appName: string;
  title: string;
  text: string;
  subText: string;
  postTime: number;
  whenTime?: number;
  usesChronometer?: boolean;
  groupKey: string;
  isClearable: boolean;
  isOngoing: boolean;
  category: string;
}

export interface MediaCustomAction {
  action: string;
  name: string;
}

export interface ActiveMediaSession {
  packageName: string;
  title: string;
  artist: string;
  album: string;
  durationMs: number;
  positionMs: number;
  isPlaying: boolean;
  artworkUri: string;
  customActions?: MediaCustomAction[];
}

export interface TimestampEvent {
  timestamp: number;
}

export interface GlassNotificationsNativeModule {
  isNotificationAccessEnabled(): Promise<boolean>;
  openNotificationAccessSettings(): Promise<boolean>;
  getActiveNotifications(): Promise<GlassNotificationItem[]>;
  getNotificationHistory(): Promise<GlassNotificationItem[]>;
  clearNotificationHistory(): Promise<boolean>;
  openAppNotificationSettings(packageName: string): Promise<boolean>;
  dismissNotification(key: string): Promise<boolean>;
  dismissAllNotifications(): Promise<boolean>;
  openNotification(key: string): Promise<boolean>;
  getActiveMediaSession(): Promise<ActiveMediaSession | null>;
  mediaPlayPause(): Promise<boolean>;
  mediaNext(): Promise<boolean>;
  mediaPrevious(): Promise<boolean>;
  mediaSeekTo(positionMs: number): Promise<boolean>;
  mediaCustomAction(actionId: string): Promise<boolean>;
  addListener(
    eventName: 'onNotificationsChanged' | 'onMediaSessionChanged',
    listener: (event: TimestampEvent) => void
  ): EventSubscription;
}
