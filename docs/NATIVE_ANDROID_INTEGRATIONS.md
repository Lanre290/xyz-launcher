# xyz (Project Glass) — Native Android Integrations & Permissions

This document records every native Kotlin module, Android system service, and manifest permission used by **xyz**, along with real Android 14/15 / Samsung One UI constraints.

## Native Kotlin Modules (`modules/glass-launcher`)

| Module | Responsibilities |
|---|---|
| **`GlassLauncherModule`** | Installed app discovery (`PackageManager`), disk-cached 192×192 PNG icons, app launch, App Info, Uninstall request, Default Home App check/settings, Wallpaper Picker, `ACTION_PACKAGE_*` live updates. |
| **`GlassSystemControlModule`** | Real Control Centre controls: Flashlight (`CameraManager.TorchCallback`), Brightness & Auto-Brightness (`WRITE_SETTINGS`), Screen Timeout cycle, Media/Ring/Alarm Volume, Ringer Mode, exact Bluetooth/Wired Audio Output name (`AudioManager.getDevices`), Auto-Rotate, DND (`NotificationManager`), live `ACTION_BATTERY_CHANGED` events (`batteryPercent`, `isCharging`, `chargingType`), and real Android Settings Panels (Wi-Fi/Internet, Bluetooth, Airplane, Location, Power Saving, NFC, Hotspot, Smart View, Display, Camera, Timer, Alarms, Calculator). |
| **`GlassNotificationsModule` & `GlassNotificationListenerService`** | Real `NotificationListenerService`: grouped active notifications, rolling 80-item Notification History buffer, Android 14+ BAL-compliant `PendingIntent` open, individual & clear-all dismiss, per-app Sound & Vibration settings (`ACTION_APP_NOTIFICATION_SETTINGS`), `MediaSessionManager` playback controls, Spotify/YouTube `customActions`, and atomic artwork disk caching. |
| **`GlassWidgetsModule` & `GlassAppWidgetView`** | Real Android widget data: Next Alarm (`AlarmManager.getNextAlarmClock`), Bluetooth device battery % (`BluetoothDevice.getBatteryLevel`), live network speed & mobile bytes (`TrafficStats` + `ConnectivityManager`), Calendar events (`CalendarContract`), Contacts search (`ContactsContract`), Daily Screen Time (`UsageStatsManager`), Clipboard read/write (`ClipboardManager`), Voice Recorder & Screen Recorder launchers, and native `AppWidgetHost` / `AppWidgetHostView` hosting for third-party Android widgets. |
| **`GlassGesturesModule` & `GlassAccessibilityService`** | Optional privacy-first Accessibility Service (`canRetrieveWindowContent="false"`) executing real OS global actions: Lock Screen (`GLOBAL_ACTION_LOCK_SCREEN`), Recent Apps (`GLOBAL_ACTION_RECENTS`), and Screenshot (`GLOBAL_ACTION_TAKE_SCREENSHOT`), plus direct shortcuts to Samsung Motions & Gestures (Double-Tap to Wake) and One-Handed Mode. |

## Manifest Permissions (`plugins/withGlassLauncher.js`)

| Permission | Purpose | User Control |
|---|---|---|
| `QUERY_ALL_PACKAGES` | Discover installed launchable apps | Granted at install (launcher) |
| `ACCESS_NETWORK_STATE`, `ACCESS_WIFI_STATE` | Live Wi-Fi / Cellular status & network monitor | Standard |
| `BLUETOOTH_CONNECT` | Read Bluetooth state & connected device battery % | Runtime / Android 12+ |
| `WRITE_SETTINGS` | Instant brightness, auto-brightness, rotation & screen timeout | Special access (Settings) |
| `ACCESS_NOTIFICATION_POLICY` | Instant Do Not Disturb & Focus Mode DND pairing | Special access (Settings) |
| `SET_WALLPAPER` | System live wallpaper integration | Standard |
| `READ_CALENDAR` | Upcoming Calendar Events widget | Optional runtime prompt |
| `READ_CONTACTS` | Universal Search contact lookup (Call/SMS) | Optional runtime prompt |
| `PACKAGE_USAGE_STATS` | Real Daily Screen Time dashboard & widget | Optional Usage Access |
| `BIND_NOTIFICATION_LISTENER_SERVICE` | Notification Center, Badges, History, Media & Dynamic Island | Optional Notification Access |
| `BIND_ACCESSIBILITY_SERVICE` | Double-Tap Lock, Recent Apps, 3-Finger Screenshot | Optional Accessibility toggle |
