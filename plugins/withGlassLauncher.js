const fs = require('fs');
const path = require('path');
const {
  withAndroidManifest,
  withAndroidStyles,
  withDangerousMod,
  withGradleProperties,
  AndroidConfig,
} = require('@expo/config-plugins');

const REQUIRED_PERMISSIONS = [
  'android.permission.QUERY_ALL_PACKAGES',
  'android.permission.ACCESS_NETWORK_STATE',
  'android.permission.ACCESS_WIFI_STATE',
  'android.permission.BLUETOOTH_CONNECT',
  'android.permission.WRITE_SETTINGS',
  'android.permission.ACCESS_NOTIFICATION_POLICY',
  'android.permission.SET_WALLPAPER',
  'android.permission.READ_CALENDAR',
  'android.permission.READ_CONTACTS',
  'android.permission.PACKAGE_USAGE_STATS',
  'android.permission.SYSTEM_ALERT_WINDOW',
  'android.permission.FOREGROUND_SERVICE',
  'android.permission.FOREGROUND_SERVICE_SPECIAL_USE',
];

const NOTIFICATION_SERVICE_NAME =
  'expo.modules.glasslauncher.GlassNotificationListenerService';

const ACCESSIBILITY_SERVICE_NAME =
  'expo.modules.glasslauncher.GlassAccessibilityService';

const OVERLAY_SERVICE_NAME =
  'expo.modules.glasslauncher.GlassSystemOverlayService';

/**
 * xyz (Project Glass) Expo Config Plugin
 *
 * Configures AndroidManifest.xml, Accessibility Service XML, AppTheme, and Gradle tuning:
 * - CATEGORY_HOME + CATEGORY_DEFAULT launcher intent filter on MainActivity
 * - Transparent live-wallpaper AppTheme
 * - Minimal system permissions for Control Centre, Widgets & Launcher
 * - GlassNotificationListenerService for Notifications & MediaSession controls
 * - Optional GlassAccessibilityService for Lock Screen, Recent Apps & Screenshot gestures
 */
function withGlassLauncherManifest(config) {
  return withAndroidManifest(config, (config) => {
    const manifest = config.modResults.manifest;

    // 1. Ensure required permissions exist (deduplicated)
    manifest['uses-permission'] = manifest['uses-permission'] || [];
    for (const perm of REQUIRED_PERMISSIONS) {
      const exists = manifest['uses-permission'].some(
        (p) => p.$?.['android:name'] === perm
      );
      if (!exists) {
        manifest['uses-permission'].push({
          $: { 'android:name': perm },
        });
      }
    }

    // 2. Add explicit <queries> for launchable apps
    manifest.queries = manifest.queries || [];
    const hasLauncherQuery = manifest.queries.some((q) =>
      q.intent?.some((i) =>
        i.category?.some(
          (c) => c.$?.['android:name'] === 'android.intent.category.LAUNCHER'
        )
      )
    );
    if (!hasLauncherQuery) {
      manifest.queries.push({
        intent: [
          {
            action: [{ $: { 'android:name': 'android.intent.action.MAIN' } }],
            category: [
              { $: { 'android:name': 'android.intent.category.LAUNCHER' } },
            ],
          },
        ],
      });
    }

    // 3. Configure MainActivity as an Android Home Launcher
    const mainActivity = AndroidConfig.Manifest.getMainActivityOrThrow(
      config.modResults
    );

    mainActivity.$['android:launchMode'] = 'singleTask';
    mainActivity.$['android:clearTaskOnLaunch'] = 'true';
    mainActivity.$['android:stateNotNeeded'] = 'true';
    mainActivity.$['android:excludeFromRecents'] = 'true';
    mainActivity.$['android:windowSoftInputMode'] = 'stateAlwaysHidden|adjustNothing';

    mainActivity['intent-filter'] = mainActivity['intent-filter'] || [];
    const mainIntentFilter = mainActivity['intent-filter'].find((filter) =>
      filter.action?.some(
        (a) => a.$?.['android:name'] === 'android.intent.action.MAIN'
      )
    );

    if (mainIntentFilter) {
      mainIntentFilter.category = mainIntentFilter.category || [];
      const categoriesToAdd = [
        'android.intent.category.HOME',
        'android.intent.category.DEFAULT',
      ];
      for (const cat of categoriesToAdd) {
        const exists = mainIntentFilter.category.some(
          (c) => c.$?.['android:name'] === cat
        );
        if (!exists) {
          mainIntentFilter.category.push({ $: { 'android:name': cat } });
        }
      }
    }

    // 4. Register GlassNotificationListenerService for Notifications & Active Media Sessions
    const application = AndroidConfig.Manifest.getMainApplicationOrThrow(
      config.modResults
    );
    application.service = application.service || [];
    const hasNotifService = application.service.some(
      (s) => s.$?.['android:name'] === NOTIFICATION_SERVICE_NAME
    );
    if (!hasNotifService) {
      application.service.push({
        $: {
          'android:name': NOTIFICATION_SERVICE_NAME,
          'android:label': 'xyz Notifications',
          'android:permission':
            'android.permission.BIND_NOTIFICATION_LISTENER_SERVICE',
          'android:exported': 'true',
        },
        'intent-filter': [
          {
            action: [
              {
                $: {
                  'android:name':
                    'android.service.notification.NotificationListenerService',
                },
              },
            ],
          },
        ],
      });
    }

    // 5. Register optional GlassAccessibilityService (Lock Screen, Recents, Screenshot)
    const hasAccService = application.service.some(
      (s) => s.$?.['android:name'] === ACCESSIBILITY_SERVICE_NAME
    );
    if (!hasAccService) {
      application.service.push({
        $: {
          'android:name': ACCESSIBILITY_SERVICE_NAME,
          'android:label': 'xyz Gestures',
          'android:permission': 'android.permission.BIND_ACCESSIBILITY_SERVICE',
          'android:exported': 'true',
        },
        'intent-filter': [
          {
            action: [
              {
                $: {
                  'android:name': 'android.accessibilityservice.AccessibilityService',
                },
              },
            ],
          },
        ],
        'meta-data': [
          {
            $: {
              'android:name': 'android.accessibilityservice',
              'android:resource': '@xml/glass_accessibility_config',
            },
          },
        ],
      });
    }

    // 6. Register GlassSystemOverlayService for system-wide Dynamic Island, Charging Ring & Edge Panel
    const hasOverlayService = application.service.some(
      (s) => s.$?.['android:name'] === OVERLAY_SERVICE_NAME
    );
    if (!hasOverlayService) {
      application.service.push({
        $: {
          'android:name': OVERLAY_SERVICE_NAME,
          'android:exported': 'false',
          'android:foregroundServiceType': 'specialUse',
        },
        property: [
          {
            $: {
              'android:name': 'android.app.PROPERTY_SPECIAL_USE_FGS_SUBTYPE',
              'android:value':
                'System-wide Dynamic Island, charging indicator, and edge shortcuts overlay',
            },
          },
        ],
      });
    }

    return config;
  });
}

function withGlassAccessibilityXml(config) {
  return withDangerousMod(config, [
    'android',
    async (modConfig) => {
      const xmlDir = path.join(
        modConfig.modRequest.platformProjectRoot,
        'app',
        'src',
        'main',
        'res',
        'xml'
      );
      fs.mkdirSync(xmlDir, { recursive: true });
      const xmlPath = path.join(xmlDir, 'glass_accessibility_config.xml');
      const xmlContent = `<?xml version="1.0" encoding="utf-8"?>
<accessibility-service xmlns:android="http://schemas.android.com/apk/res/android"
    android:accessibilityFeedbackType="feedbackGeneric"
    android:canRetrieveWindowContent="false"
    android:notificationTimeout="100" />
`;
      fs.writeFileSync(xmlPath, xmlContent, 'utf8');
      return modConfig;
    },
  ]);
}

function withGlassLauncherTheme(config) {
  return withAndroidStyles(config, (config) => {
    const styles = config.modResults.resources.style || [];
    const appTheme = styles.find((s) => s.$?.name === 'AppTheme');

    if (appTheme) {
      appTheme.item = appTheme.item || [];
      const desiredItems = {
        'android:windowShowWallpaper': 'true',
        'android:windowBackground': '@android:color/transparent',
        'android:statusBarColor': '@android:color/transparent',
        'android:navigationBarColor': '@android:color/transparent',
        'android:enforceNavigationBarContrast': 'false',
        'android:enforceStatusBarContrast': 'false',
        'android:windowLayoutInDisplayCutoutMode': 'shortEdges',
      };

      for (const [name, value] of Object.entries(desiredItems)) {
        const existing = appTheme.item.find((i) => i.$?.name === name);
        if (existing) {
          existing._ = value;
        } else {
          appTheme.item.push({ $: { name }, _: value });
        }
      }
    }

    return config;
  });
}

function withGlassGradleTuning(config) {
  return withGradleProperties(config, (config) => {
    const props = config.modResults;
    const desired = {
      reactNativeArchitectures: 'arm64-v8a',
      'org.gradle.jvmargs': '-Xmx3072m -XX:MaxMetaspaceSize=512m',
      'org.gradle.workers.max': '2',
    };

    for (const [key, value] of Object.entries(desired)) {
      const existing = props.find(
        (p) => p.type === 'property' && p.key === key
      );
      if (existing) {
        existing.value = value;
      } else {
        props.push({ type: 'property', key, value });
      }
    }

    return config;
  });
}

module.exports = function withGlassLauncher(config) {
  config = withGlassLauncherManifest(config);
  config = withGlassAccessibilityXml(config);
  config = withGlassLauncherTheme(config);
  config = withGlassGradleTuning(config);
  return config;
};
