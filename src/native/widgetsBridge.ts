import { PermissionsAndroid, Platform } from 'react-native';
import {
  AndroidWidgetProviderInfo,
  AppUsageEntry,
  BluetoothBatteryDevice,
  CalendarEventItem,
  ContactSearchResult,
  DailyAppUsageReport,
  GlassAppWidgetNativeView,
  GlassWidgets,
  NetworkSnapshot,
  NextAlarmInfo,
} from '../../modules/glass-launcher/src';

export type {
  NextAlarmInfo,
  BluetoothBatteryDevice,
  NetworkSnapshot,
  CalendarEventItem,
  ContactSearchResult,
  AppUsageEntry,
  DailyAppUsageReport,
  AndroidWidgetProviderInfo,
};

export { GlassAppWidgetNativeView };

export const isWidgetsModuleAvailable =
  Platform.OS === 'android' && GlassWidgets != null;

export const WidgetsBridge = {
  getNextAlarm: () => GlassWidgets?.getNextAlarm() ?? Promise.resolve(null),
  getBluetoothDeviceBatteries: () =>
    GlassWidgets?.getBluetoothDeviceBatteries() ?? Promise.resolve([]),
  getNetworkSnapshot: () =>
    GlassWidgets?.getNetworkSnapshot() ??
    Promise.resolve<NetworkSnapshot>({
      transport: 'Offline',
      totalRxBytes: 0,
      totalTxBytes: 0,
      mobileTotalBytes: 0,
      timestampMs: Date.now(),
    }),
  hasCalendarPermission: () =>
    GlassWidgets?.hasCalendarPermission() ?? Promise.resolve(false),
  requestCalendarPermission: async (): Promise<boolean> => {
    if (Platform.OS !== 'android') return false;
    try {
      const res = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.READ_CALENDAR
      );
      return res === PermissionsAndroid.RESULTS.GRANTED;
    } catch {
      return false;
    }
  },
  getUpcomingCalendarEvents: (limit = 5) =>
    GlassWidgets?.getUpcomingCalendarEvents(limit) ?? Promise.resolve([]),
  openVoiceRecorder: () =>
    GlassWidgets?.openVoiceRecorder() ?? Promise.resolve(false),
  openScreenRecorder: () =>
    GlassWidgets?.openScreenRecorder() ?? Promise.resolve(false),
  hasContactsPermission: () =>
    GlassWidgets?.hasContactsPermission() ?? Promise.resolve(false),
  requestContactsPermission: async (): Promise<boolean> => {
    if (Platform.OS !== 'android') return false;
    try {
      const res = await PermissionsAndroid.request(
        PermissionsAndroid.PERMISSIONS.READ_CONTACTS
      );
      return res === PermissionsAndroid.RESULTS.GRANTED;
    } catch {
      return false;
    }
  },
  searchContacts: (query: string) =>
    GlassWidgets?.searchContacts(query) ?? Promise.resolve([]),
  getInstalledAndroidWidgets: () =>
    GlassWidgets?.getInstalledAndroidWidgets() ?? Promise.resolve([]),
  bindAndroidWidget: (providerComponent: string) =>
    GlassWidgets?.bindAndroidWidget(providerComponent) ??
    Promise.resolve({ appWidgetId: -1, bound: false }),
  deleteAndroidWidget: (appWidgetId: number) =>
    GlassWidgets?.deleteAndroidWidget(appWidgetId) ?? Promise.resolve(false),
  hasUsageStatsPermission: () =>
    GlassWidgets?.hasUsageStatsPermission() ?? Promise.resolve(false),
  openUsageStatsSettings: () =>
    GlassWidgets?.openUsageStatsSettings() ?? Promise.resolve(false),
  getDailyAppUsage: () =>
    GlassWidgets?.getDailyAppUsage() ??
    Promise.resolve<DailyAppUsageReport>({
      granted: false,
      totalScreenTimeMs: 0,
      apps: [],
    }),
  getClipboardText: () =>
    GlassWidgets?.getClipboardText() ?? Promise.resolve(''),
  setClipboardText: (text: string) =>
    GlassWidgets?.setClipboardText(text) ?? Promise.resolve(false),
};
