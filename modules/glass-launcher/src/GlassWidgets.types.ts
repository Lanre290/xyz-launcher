export interface NextAlarmInfo {
  triggerTimeMs: number;
}

export interface BluetoothBatteryDevice {
  name: string;
  batteryPercent: number;
  connected: boolean;
}

export interface NetworkSnapshot {
  transport: 'Wi-Fi' | 'Mobile Data' | 'Ethernet' | 'Connected' | 'Offline';
  totalRxBytes: number;
  totalTxBytes: number;
  mobileTotalBytes: number;
  timestampMs: number;
}

export interface CalendarEventItem {
  id: string;
  title: string;
  startMs: number;
  endMs: number;
  allDay: boolean;
}

export interface AndroidWidgetProviderInfo {
  component: string;
  packageName: string;
  appName: string;
  label: string;
  minWidth: number;
  minHeight: number;
}

export interface BindWidgetResult {
  appWidgetId: number;
  bound: boolean;
}

export interface ContactSearchResult {
  id: string;
  name: string;
  phone: string;
}

export interface AppUsageEntry {
  packageName: string;
  appName: string;
  totalTimeMs: number;
}

export interface DailyAppUsageReport {
  granted: boolean;
  totalScreenTimeMs: number;
  apps: AppUsageEntry[];
}

export interface GlassWidgetsNativeModule {
  getNextAlarm(): Promise<NextAlarmInfo | null>;
  getBluetoothDeviceBatteries(): Promise<BluetoothBatteryDevice[]>;
  getNetworkSnapshot(): Promise<NetworkSnapshot>;
  hasCalendarPermission(): Promise<boolean>;
  getUpcomingCalendarEvents(limit?: number): Promise<CalendarEventItem[]>;
  openVoiceRecorder(): Promise<boolean>;
  openScreenRecorder(): Promise<boolean>;
  hasContactsPermission(): Promise<boolean>;
  searchContacts(query: string): Promise<ContactSearchResult[]>;
  getInstalledAndroidWidgets(): Promise<AndroidWidgetProviderInfo[]>;
  bindAndroidWidget(providerComponent: string): Promise<BindWidgetResult>;
  deleteAndroidWidget(appWidgetId: number): Promise<boolean>;
  hasUsageStatsPermission(): Promise<boolean>;
  openUsageStatsSettings(): Promise<boolean>;
  getDailyAppUsage(): Promise<DailyAppUsageReport>;
  getClipboardText(): Promise<string>;
  setClipboardText(text: string): Promise<boolean>;
}
