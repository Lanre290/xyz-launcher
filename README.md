# xyz

An iOS Liquid Glass-inspired Android Home Launcher built with **React Native (Expo)**, **TypeScript**, **React Native Reanimated**, **Gesture Handler**, **React Native Skia**, **EAS Update (OTA)**, and **native Kotlin Expo Modules**, engineered for Samsung Galaxy S21 and Android tablets.

## Features

- **Liquid Glass Design System (`src/design-system`):** Skia-rendered frosted glass surfaces with backdrop blur, directional translucent tints, inner top-edge sheen, and 1px specular rim highlights. Supports **Standard** and **Clear Glass** icon finishes.
- **Multi-Page Home Screen & Parallax (`src/screens/HomeScreen.tsx`):** Horizontal 4-column pages, Reanimated wallpaper parallax, floating Liquid Glass Dock, Search pill, and custom expandable **App Folders** (`AppFolderTile` + `FolderOverlayModal`).
- **iOS-Style App Library (`src/screens/AppLibraryScreen.tsx`):** Automatically organises installed Android apps into 2×2 Liquid Glass category clusters (`Suggestions`, `Recently Added`, `Social`, `Entertainment`, `Creativity`, `Productivity`, `Utilities`, `Games`, `Travel`, `Information`, `Other`) with instant search.
- **Real Control Centre (`src/screens/ControlCentreOverlay.tsx`):** Swipe down on the right half of the screen (or tap **Control Centre**). Features real Flashlight (`CameraManager`), Brightness & Rotation Lock (`Settings.System`), Volume (`AudioManager`), Do Not Disturb (`NotificationManager`), live Wi-Fi / Cellular / Bluetooth / Airplane / Battery state with native Android Settings Panels, Active Media Card, and Camera / Timer / Calculator shortcuts.
- **Notification Center & Lock Cover (`src/screens/LockCoverOverlay.tsx`):** Swipe down on the left half of the screen (or tap the **Clock widget**). Features a tall Liquid Glass clock, full-width live Media Player (`MediaSessionManager`), real grouped notifications (`NotificationListenerService`) with tap-to-open & dismiss, and Flashlight / Camera shortcuts. Respects Android's secure biometric/PIN lock screen.

## Build & Run on Samsung Galaxy S21 (One-Time EAS Cloud Build)

Because Project Glass uses custom Kotlin launcher modules and Skia, it runs in an **Expo Development Build** (not Expo Go). You only need to build once:

```powershell
cd "c:\react native\project-glass"
eas login
eas build --profile development --platform android
```

1. Scan the EAS QR code on your **Samsung Galaxy S21** and install the APK.
2. Start Metro for instant Wi-Fi live reload:
   ```powershell
   npx expo start --dev-client
   ```
3. To build a standalone daily-driver APK (no Metro needed, with OTA updates enabled):
   ```powershell
   eas build --profile preview --platform android
   ```
4. To push instant **Over-The-Air (OTA)** UI / animation / shader updates to everyone who has the APK installed (no Google Play Store or APK reinstall needed!):
   ```powershell
   eas update --branch preview --message "Describe your update"
   ```
   *(Note: Only native Kotlin or `AndroidManifest.xml` changes require a new `eas build` + bumping `version` in `app.config.ts`.)*

## Native Documentation

See [docs/NATIVE_ANDROID_INTEGRATIONS.md](./docs/NATIVE_ANDROID_INTEGRATIONS.md) for the full list of Kotlin modules, Android APIs, and permissions.
