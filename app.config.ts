import { ExpoConfig, ConfigContext } from 'expo/config';

const EAS_PROJECT_ID = '597bf095-75d7-459f-92a3-4e32a7a8af9c';

export default ({ config }: ConfigContext): ExpoConfig => ({
  ...config,
  name: 'xyz',
  slug: 'project-glass',
  version: '0.1.0',
  orientation: 'default',
  icon: './assets/icon.png',
  userInterfaceStyle: 'automatic',
  runtimeVersion: {
    policy: 'appVersion',
  },
  updates: {
    enabled: true,
    url: `https://u.expo.dev/${EAS_PROJECT_ID}`,
    requestHeaders: {
      'expo-channel-name': 'preview',
    },
    checkAutomatically: 'ON_LOAD',
    fallbackToCacheTimeout: 0,
  },
  extra: {
    ...config.extra,
    eas: {
      projectId: EAS_PROJECT_ID,
    },
  },
  android: {
    package: 'com.projectglass.launcher',
    adaptiveIcon: {
      backgroundColor: '#0A192F',
      foregroundImage: './assets/android-icon-foreground.png',
      backgroundImage: './assets/android-icon-background.png',
      monochromeImage: './assets/android-icon-monochrome.png',
    },
    predictiveBackGestureEnabled: false,
  },
  ios: {
    supportsTablet: true,
    bundleIdentifier: 'com.projectglass.launcher',
  },
  plugins: ['./plugins/withGlassLauncher'],
});
