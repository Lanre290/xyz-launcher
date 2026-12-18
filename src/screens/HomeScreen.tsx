import React, { ComponentRef, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ActivityIndicator,
  AppState,
  BackHandler,
  FlatList,
  Keyboard,
  Modal,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from 'react-native';
import { BlurTargetView, BlurView } from 'expo-blur';
import * as ImagePicker from 'expo-image-picker';
import { useImage } from '@shopify/react-native-skia';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { useInstalledApps } from '../hooks/useInstalledApps';
import { useBatterySaverMotion } from '../hooks/useBatterySaverMotion';
import { useDynamicIsland } from '../hooks/useDynamicIsland';
import { useNotificationBadges } from '../hooks/useNotificationBadges';
import { useOtaUpdates } from '../hooks/useOtaUpdates';
import {
  DisplayCutoutInfo,
  getDisplayCutoutInfo,
  InstalledApp,
  launchApp,
  openAppInfo,
  openDefaultLauncherSettings,
  openWallpaperSettings,
  requestUninstallApp,
} from '../native/launcherBridge';
import {
  AppFolder,
  BackdropMode,
  DEFAULT_PREFS,
  hasSeenGuide,
  ICON_SIZE_MAP,
  LauncherPrefs,
  LibraryCategoryGroup,
  loadDockPackages,
  loadFolders,
  loadHomeOrder,
  loadLauncherPrefs,
  markGuideSeen,
  resolveAccentColor,
  resolveDefaultDockApps,
  resolveEffectiveTheme,
  resolveFontFamily,
  saveDockPackages,
  saveFolders,
  saveHomeOrder,
  saveLauncherPrefs,
} from '../services/layoutService';
import {
  COLORS,
  GlassEnvironmentProvider,
  HOME_LAYOUT,
  LiquidGlassSurface,
  RADII,
  SPACING,
  TYPOGRAPHY,
} from '../design-system';
import { AppIconTile } from '../components/AppIconTile';
import { AppFolderTile } from '../components/AppFolderTile';
import { AnimatedHomePage } from '../components/AnimatedHomePage';
import { DraggableHomeTile } from '../components/DraggableHomeTile';
import { DynamicIslandPill } from '../components/DynamicIslandPill';
import { ChargingRingToast } from '../components/ChargingRingToast';
import { EdgeShortcutsPanel } from '../components/EdgeShortcutsPanel';
import { FocusUsageHubModal } from '../components/FocusUsageHubModal';
import { GestureSettingsModal } from '../components/GestureSettingsModal';
import { UniversalSearchOverlay } from '../components/UniversalSearchOverlay';
import {
  exportLauncherBackupJson,
  importLauncherBackupJson,
} from '../services/backupService';
import {
  ClipboardItem,
  FocusModeId,
  getFocusProfile,
  loadClipboardHistory,
  loadFocusMode,
  saveClipboardHistory,
  saveFocusMode,
} from '../services/focusAndClipboardService';
import {
  DEFAULT_GESTURE_CONFIG,
  GestureAction,
  GestureConfig,
  loadGestureConfig,
  saveGestureConfig,
} from '../services/gestureService';
import { GesturesBridge } from '../native/gesturesBridge';
import { LockScreenBridge } from '../native/lockScreenBridge';
import {
  isOverlayModuleAvailable,
  OverlayBridge,
} from '../native/overlayBridge';
import { loadLockClockConfig } from '../services/lockClockService';
import { SystemControlBridge } from '../native/systemBridge';
import {
  nextWidgetGlassStyle,
  nextWidgetSize,
  SmartStackCard,
} from '../components/widgets/SmartStackCard';
import { WidgetGalleryModal } from '../components/widgets/WidgetGalleryModal';
import {
  loadWidgetDeck,
  saveWidgetDeck,
  WIDGET_CATALOG,
  WidgetSlotConfig,
  WidgetType,
} from '../services/widgetService';
import {
  AndroidWidgetProviderInfo,
  WidgetsBridge,
} from '../native/widgetsBridge';
import {
  FolderOverlayModal,
  OriginRect,
} from '../components/FolderOverlayModal';
import { GlassDock } from '../components/GlassDock';
import { GlassClockWidget } from '../components/GlassClockWidget';
import { LiquidBackdrop } from '../components/LiquidBackdrop';
import { PageDots } from '../components/PageDots';
import { WallpaperSheetModal } from '../components/WallpaperSheetModal';
import { OnboardingGuideModal } from '../components/OnboardingGuideModal';
import { AppLibraryScreen } from './AppLibraryScreen';
import { ControlCentreOverlay } from './ControlCentreOverlay';
import { LockCoverOverlay } from './LockCoverOverlay';
import {
  GLASS_SPRING_FLUID,
  hapticLight,
  hapticMedium,
  hapticSelection,
  scaleSpring,
  setAnimationSpeed,
  setHapticsEnabled,
} from '../animations/springs';

type HomeGridEntry =
  | { id: string; kind: 'app'; app: InstalledApp }
  | { id: string; kind: 'folder'; folder: AppFolder; apps: InstalledApp[] };

export const HomeScreen: React.FC = () => {
  const insets = useSafeAreaInsets();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const isTablet = screenWidth >= 600;
  const { apps, loading, isDefault, nativeAvailable } = useInstalledApps();
  const ota = useOtaUpdates();

  const [prefs, setPrefs] = useState<LauncherPrefs>(DEFAULT_PREFS);
  const [dockPackages, setDockPackages] = useState<string[] | null>(null);
  const [folders, setFolders] = useState<AppFolder[]>([]);
  const [homeOrder, setHomeOrder] = useState<string[]>([]);
  const [activePage, setActivePage] = useState(0);
  const [focusMode, setFocusMode] = useState<FocusModeId>('off');
  const [focusHubVisible, setFocusHubVisible] = useState(false);
  const [clipboardItems, setClipboardItems] = useState<ClipboardItem[]>([]);
  const [editMode, setEditMode] = useState(false);

  const focusProfile = getFocusProfile(focusMode);
  useBatterySaverMotion(prefs.animationSpeed);
  const badgeCounts = useNotificationBadges(
    prefs.showBadges && !focusProfile.muteBadges
  );
  const island = useDynamicIsland(prefs.dynamicIslandEnabled);
  const gridColumns = isTablet ? 6 : prefs.gridColumnsPhone;
  const cellWidthPct = `${100 / gridColumns}%` as `${number}%`;
  const cellWidthPx =
    (screenWidth - HOME_LAYOUT.horizontalPadding * 2) / gridColumns;
  const iconMetrics = ICON_SIZE_MAP[prefs.iconSizePreset] ?? ICON_SIZE_MAP.default;
  const cellHeightPx = iconMetrics.home + 24 + HOME_LAYOUT.gridRowGap;
  const fontFamily = resolveFontFamily(prefs.fontPreset);
  const activeAccent = resolveAccentColor(prefs);
  const effectiveTheme =
    prefs.themeMode === 'auto' && !prefs.scheduledDarkEnabled
      ? undefined
      : resolveEffectiveTheme(prefs);

  const [searchVisible, setSearchVisible] = useState(false);
  const [recentPackages, setRecentPackages] = useState<string[]>([]);
  const [selectedApp, setSelectedApp] = useState<InstalledApp | null>(null);
  const [renamingApp, setRenamingApp] = useState(false);
  const [renameDraft, setRenameDraft] = useState('');
  const [openFolderId, setOpenFolderId] = useState<string | null>(null);
  const [expandedLibraryCluster, setExpandedLibraryCluster] = useState<{
    group: LibraryCategoryGroup;
    origin: OriginRect | null;
  } | null>(null);
  const [wallpaperSheetVisible, setWallpaperSheetVisible] = useState(false);
  const [widgetGalleryVisible, setWidgetGalleryVisible] = useState(false);
  const [gestureSettingsVisible, setGestureSettingsVisible] = useState(false);
  const [edgePanelOpen, setEdgePanelOpen] = useState(false);
  const [gestureConfig, setGestureConfig] = useState<GestureConfig>(
    DEFAULT_GESTURE_CONFIG
  );
  const [widgetDeck, setWidgetDeck] = useState<WidgetSlotConfig[]>([]);
  const [guideVisible, setGuideVisible] = useState(false);
  const [controlCentreVisible, setControlCentreVisible] = useState(false);
  const [lockCoverVisible, setLockCoverVisible] = useState(false);
  const [displayCutout, setDisplayCutout] = useState<DisplayCutoutInfo | null>(
    null
  );

  // Query exact physical camera cutout bounding rect (dp) so phones tuck the
  // Dynamic Island directly underneath the punch-hole camera while tablets stay normal.
  useEffect(() => {
    let active = true;
    const fetchCutout = () => {
      getDisplayCutoutInfo().then((info) => {
        if (active && info) setDisplayCutout(info);
      });
    };
    fetchCutout();
    const timer = setTimeout(fetchCutout, 260);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [screenWidth, screenHeight]);

  // Keep native system-wide overlay service synced with launcher foreground state
  useEffect(() => {
    if (!isOverlayModuleAvailable) return;
    OverlayBridge.setLauncherForeground(AppState.currentState === 'active').catch(
      () => {}
    );
    const sub = AppState.addEventListener('change', (nextState) => {
      OverlayBridge.setLauncherForeground(nextState === 'active').catch(
        () => {}
      );
    });
    return () => sub.remove();
  }, []);

  // Start / update / stop system-wide Dynamic Island, Charging Ring & Edge Panel service
  useEffect(() => {
    if (!isOverlayModuleAvailable) return;
    if (!prefs.systemOverlayEnabled) {
      OverlayBridge.stopSystemOverlay().catch(() => {});
      return;
    }
    const pinned = (dockPackages ?? []).slice(0, 4);
    OverlayBridge.canDrawOverlays()
      .then((granted) => {
        if (granted) {
          OverlayBridge.startSystemOverlay(
            pinned,
            gestureConfig.edgePanelSide
          ).catch(() => {});
        }
      })
      .catch(() => {});
  }, [
    prefs.systemOverlayEnabled,
    gestureConfig.edgePanelSide,
    dockPackages,
  ]);

  const dynamicIslandTopOffset = isTablet
    ? insets.top + 6
    : displayCutout?.hasTopCutout && displayCutout.bottom > 0
      ? Math.max(
          2,
          Math.round((displayCutout.top + displayCutout.bottom - 34) / 2)
        )
      : Math.max(2, Math.round((insets.top - 34) / 2));

  const scrollX = useSharedValue(0);
  const homeScale = useSharedValue(1);
  const pagerRef = useRef<Animated.ScrollView>(null);
  const wallpaperBlurRef = useRef<ComponentRef<typeof View>>(null);
  const blurTargetRef = useRef<ComponentRef<typeof View>>(null);
  const searchInputRef = useRef<ComponentRef<typeof TextInput>>(null);

  useEffect(() => {
    loadLauncherPrefs().then((loaded) => {
      setPrefs(loaded);
      setHapticsEnabled(loaded.hapticsEnabled);
      setAnimationSpeed(loaded.animationSpeed);
    });
    loadDockPackages().then(setDockPackages);
    loadFolders().then(setFolders);
    loadHomeOrder().then(setHomeOrder);
    loadWidgetDeck().then(setWidgetDeck);
    loadGestureConfig().then(setGestureConfig);
    loadFocusMode().then(setFocusMode);
    loadClipboardHistory().then(setClipboardItems);
    hasSeenGuide().then((seen) => {
      if (!seen) setGuideVisible(true);
    });
  }, []);

  useEffect(() => {
    setHapticsEnabled(prefs.hapticsEnabled);
    setAnimationSpeed(prefs.animationSpeed);
  }, [prefs.hapticsEnabled, prefs.animationSpeed]);

  // Focus Search input immediately when Search overlay opens (in-tree view avoids Android Modal IME quirks)
  useEffect(() => {
    if (!searchVisible) return;
    const raf = requestAnimationFrame(() => {
      searchInputRef.current?.focus();
    });
    const fallback = setTimeout(() => {
      searchInputRef.current?.focus();
    }, 60);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(fallback);
    };
  }, [searchVisible]);

  // Reset subtle launch zoom and ensure keyboard stays hidden when returning Home
  useEffect(() => {
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        homeScale.value = withSpring(1, GLASS_SPRING_FLUID);
        if (!searchVisible) {
          Keyboard.dismiss();
        }
        // Capture freshly copied text into Clipboard History when returning to xyz
        WidgetsBridge.getClipboardText()
          .then((txt) => {
            const clean = txt?.trim();
            if (!clean) return;
            setClipboardItems((prev) => {
              if (prev[0]?.text === clean) return prev;
              const next: ClipboardItem[] = [
                {
                  id: `clip-${Date.now()}`,
                  text: clean,
                  pinned: false,
                  createdAt: Date.now(),
                },
                ...prev.filter((c) => c.text !== clean),
              ].slice(0, 30);
              saveClipboardHistory(next);
              return next;
            });
          })
          .catch(() => {});
      }
    });
    return () => sub.remove();
  }, [homeScale, searchVisible]);

  // Real Wake-Over-Lock-Screen listener: when enabled, waking the phone shows xyz's Liquid Glass Lock Screen
  useEffect(() => {
    const unsub = LockScreenBridge.subscribeScreenWoke((isLocked) => {
      if (!isLocked) return;
      loadLockClockConfig()
        .then((cfg) => {
          if (cfg.showOnScreenWake) {
            setLockCoverVisible(true);
          }
        })
        .catch(() => {});
    });
    return unsub;
  }, []);

  // Android Home Launcher Back button handling: close overlays or return to Page 0, never exit launcher
  useEffect(() => {
    const sub = BackHandler.addEventListener('hardwareBackPress', () => {
      if (guideVisible) {
        markGuideSeen();
        setGuideVisible(false);
        return true;
      }
      if (controlCentreVisible) {
        setControlCentreVisible(false);
        return true;
      }
      if (lockCoverVisible) {
        setLockCoverVisible(false);
        return true;
      }
      if (searchVisible) {
        Keyboard.dismiss();
        setSearchVisible(false);
        return true;
      }
      if (expandedLibraryCluster) {
        setExpandedLibraryCluster(null);
        return true;
      }
      if (openFolderId) {
        setOpenFolderId(null);
        return true;
      }
      if (selectedApp) {
        setSelectedApp(null);
        return true;
      }
      if (wallpaperSheetVisible) {
        setWallpaperSheetVisible(false);
        return true;
      }
      if (widgetGalleryVisible) {
        setWidgetGalleryVisible(false);
        return true;
      }
      if (gestureSettingsVisible) {
        setGestureSettingsVisible(false);
        return true;
      }
      if (focusHubVisible) {
        setFocusHubVisible(false);
        return true;
      }
      if (edgePanelOpen) {
        setEdgePanelOpen(false);
        return true;
      }
      if (editMode) {
        setEditMode(false);
        return true;
      }
      if (activePage > 0) {
        pagerRef.current?.scrollTo({ x: 0, animated: true });
        return true;
      }
      return true;
    });
    return () => sub.remove();
  }, [
    guideVisible,
    controlCentreVisible,
    lockCoverVisible,
    searchVisible,
    expandedLibraryCluster,
    openFolderId,
    selectedApp,
    wallpaperSheetVisible,
    widgetGalleryVisible,
    gestureSettingsVisible,
    focusHubVisible,
    edgePanelOpen,
    editMode,
    activePage,
  ]);

  const homeScaleStyle = useAnimatedStyle(() => ({
    transform: [{ scale: homeScale.value }],
  }));

  const hiddenPackageSet = useMemo(
    () => new Set(prefs.hiddenPackages ?? []),
    [prefs.hiddenPackages]
  );

  const resolvedApps = useMemo(
    () =>
      apps.map((a) => {
        const custom = prefs.customLabels?.[a.packageName];
        return custom ? { ...a, label: custom } : a;
      }),
    [apps, prefs.customLabels]
  );

  const visibleApps = useMemo(
    () => resolvedApps.filter((a) => !hiddenPackageSet.has(a.packageName)),
    [resolvedApps, hiddenPackageSet]
  );

  const hiddenApps = useMemo(
    () => resolvedApps.filter((a) => hiddenPackageSet.has(a.packageName)),
    [resolvedApps, hiddenPackageSet]
  );

  const appByPackage = useMemo(() => {
    const map = new Map<string, InstalledApp>();
    for (const app of resolvedApps) {
      if (!map.has(app.packageName)) {
        map.set(app.packageName, app);
      }
    }
    return map;
  }, [resolvedApps]);

  const appIconsMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const app of resolvedApps) {
      const uri = prefs.customIcons?.[app.packageName] || app.iconUri;
      if (uri) map[app.packageName] = uri;
    }
    return map;
  }, [resolvedApps, prefs.customIcons]);

  const dockApps = useMemo(() => {
    if (visibleApps.length === 0) return [];
    if (dockPackages && dockPackages.length > 0) {
      const matched = dockPackages
        .filter((pkg) => !hiddenPackageSet.has(pkg))
        .map((pkg) => appByPackage.get(pkg))
        .filter((a): a is InstalledApp => Boolean(a));
      if (matched.length > 0) return matched.slice(0, prefs.dockMaxItems);
    }
    return resolveDefaultDockApps(visibleApps).slice(0, prefs.dockMaxItems);
  }, [visibleApps, dockPackages, hiddenPackageSet, appByPackage, prefs.dockMaxItems]);

  const dockPackageSet = useMemo(
    () => new Set(dockApps.map((a) => a.packageName)),
    [dockApps]
  );

  const folderedPackageSet = useMemo(() => {
    const set = new Set<string>();
    for (const f of folders) {
      for (const pkg of f.packageNames) set.add(pkg);
    }
    return set;
  }, [folders]);

  const homeEntries = useMemo<HomeGridEntry[]>(() => {
    const map = new Map<string, HomeGridEntry>();

    for (const folder of folders) {
      const resolved = folder.packageNames
        .filter((pkg) => !hiddenPackageSet.has(pkg))
        .map((pkg) => appByPackage.get(pkg))
        .filter((a): a is InstalledApp => Boolean(a));
      if (resolved.length > 0) {
        const id = `folder:${folder.id}`;
        map.set(id, { id, kind: 'folder', folder, apps: resolved });
      }
    }

    for (const app of visibleApps) {
      if (
        !dockPackageSet.has(app.packageName) &&
        !folderedPackageSet.has(app.packageName)
      ) {
        const id = `app:${app.packageName}`;
        map.set(id, { id, kind: 'app', app });
      }
    }

    const ordered: HomeGridEntry[] = [];
    const used = new Set<string>();
    for (const id of homeOrder) {
      const entry = map.get(id);
      if (entry) {
        ordered.push(entry);
        used.add(id);
      }
    }
    for (const [id, entry] of map.entries()) {
      if (!used.has(id)) {
        ordered.push(entry);
      }
    }

    return ordered;
  }, [
    visibleApps,
    folders,
    hiddenPackageSet,
    appByPackage,
    dockPackageSet,
    folderedPackageSet,
    homeOrder,
  ]);

  // Split entries into Page 0 (below widgets) + subsequent full pages
  const homePages = useMemo<HomeGridEntry[][]>(() => {
    if (homeEntries.length === 0) return [[]];
    const firstRows = Math.max(2, prefs.gridRows - 2);
    const firstCap = gridColumns * firstRows;
    const otherCap = gridColumns * prefs.gridRows;
    const pages: HomeGridEntry[][] = [];
    pages.push(homeEntries.slice(0, firstCap));
    let cursor = firstCap;
    while (cursor < homeEntries.length) {
      pages.push(homeEntries.slice(cursor, cursor + otherCap));
      cursor += otherCap;
    }
    return pages;
  }, [homeEntries, gridColumns, prefs.gridRows]);

  // Total horizontal pages = Home pages + 1 App Library page at the far right
  const totalPages = homePages.length + 1;
  const appLibraryIndex = homePages.length;

  const updateActivePage = useCallback((page: number) => {
    setActivePage(page);
  }, []);

  const scrollHandler = useAnimatedScrollHandler(
    {
      onScroll: (event) => {
        scrollX.value = event.contentOffset.x;
      },
      onMomentumEnd: (event) => {
        const page = Math.round(event.contentOffset.x / screenWidth);
        runOnJS(updateActivePage)(page);
      },
    },
    [screenWidth]
  );

  // Snappily glide & fade the Dock + Search Pill away across the first 62% of the swipe into App Library
  const dockContainerAnimStyle = useAnimatedStyle(() => {
    const libraryStart = (appLibraryIndex - 1) * screenWidth;
    const fastEnd = libraryStart + screenWidth * 0.62;
    const opacity = interpolate(
      scrollX.value,
      [libraryStart, fastEnd],
      [1, 0],
      Extrapolation.CLAMP
    );
    const translateY = interpolate(
      scrollX.value,
      [libraryStart, fastEnd],
      [0, 38],
      Extrapolation.CLAMP
    );
    return {
      opacity,
      transform: [{ translateY }],
    };
  }, [appLibraryIndex, screenWidth]);

  // Subtle GPU-composited entrance polish for the App Library page
  const appLibraryAnimStyle = useAnimatedStyle(() => {
    const libraryStart = (appLibraryIndex - 1) * screenWidth;
    const libraryEnd = appLibraryIndex * screenWidth;
    const opacity = interpolate(
      scrollX.value,
      [libraryStart + screenWidth * 0.12, libraryEnd],
      [0.72, 1],
      Extrapolation.CLAMP
    );
    const scale = interpolate(
      scrollX.value,
      [libraryStart + screenWidth * 0.12, libraryEnd],
      [0.965, 1],
      Extrapolation.CLAMP
    );
    return {
      opacity,
      transform: [{ scale }],
    };
  }, [appLibraryIndex, screenWidth]);

  const recentApps = useMemo(
    () =>
      recentPackages
        .map((pkg) => appByPackage.get(pkg))
        .filter((a): a is InstalledApp => Boolean(a)),
    [recentPackages, appByPackage]
  );

  const activeOpenFolder = useMemo(() => {
    if (!openFolderId) return null;
    const folder = folders.find((f) => f.id === openFolderId);
    if (!folder) return null;
    const resolved = folder.packageNames
      .map((pkg) => appByPackage.get(pkg))
      .filter((a): a is InstalledApp => Boolean(a));
    return { folder, apps: resolved };
  }, [openFolderId, folders, appByPackage]);

  const handleLaunchApp = useCallback(
    (app: InstalledApp) => {
      Keyboard.dismiss();
      homeScale.value = withSpring(0.96, scaleSpring(GLASS_SPRING_FLUID));
      setRecentPackages((prev) => [
        app.packageName,
        ...prev.filter((p) => p !== app.packageName),
      ].slice(0, 8));
      launchApp(app.packageName, app.activityName);
      setSearchVisible(false);
      setTimeout(() => {
        homeScale.value = withSpring(1, scaleSpring(GLASS_SPRING_FLUID));
      }, 450);
    },
    [homeScale]
  );

  const handleLongPressApp = useCallback((app: InstalledApp) => {
    setRenamingApp(false);
    setRenameDraft(app.label);
    setSelectedApp(app);
  }, []);

  const handleUpdatePrefs = useCallback((patch: Partial<LauncherPrefs>) => {
    setPrefs((prev) => {
      const next = { ...prev, ...patch };
      saveLauncherPrefs(next);
      return next;
    });
    if (patch.backdropMode === 'custom-photo' && patch.customWallpaperUri) {
      LockScreenBridge.applyWallpaperToLockScreen(patch.customWallpaperUri).catch(
        () => {}
      );
    }
  }, []);

  const handleSaveCustomLabel = useCallback(
    (app: InstalledApp, rawLabel: string) => {
      const cleaned = rawLabel.trim();
      const nextLabels = { ...(prefs.customLabels ?? {}) };
      if (cleaned.length > 0) {
        nextLabels[app.packageName] = cleaned;
      } else {
        delete nextLabels[app.packageName];
      }
      hapticSelection();
      handleUpdatePrefs({ customLabels: nextLabels });
      setRenamingApp(false);
      setSelectedApp(null);
    },
    [prefs.customLabels, handleUpdatePrefs]
  );

  const handleResetCustomLabel = useCallback(
    (app: InstalledApp) => {
      const nextLabels = { ...(prefs.customLabels ?? {}) };
      delete nextLabels[app.packageName];
      hapticSelection();
      handleUpdatePrefs({ customLabels: nextLabels });
      setRenamingApp(false);
      setSelectedApp(null);
    },
    [prefs.customLabels, handleUpdatePrefs]
  );

  const targetWidgetPage =
    activePage >= homePages.length
      ? 0
      : Math.max(0, Math.min(homePages.length - 1, activePage));

  const handleAddWidget = useCallback(
    (type: WidgetType) => {
      const meta = WIDGET_CATALOG.find((w) => w.type === type);
      const newSlot: WidgetSlotConfig = {
        id: `slot-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        size: meta?.defaultSize ?? '2x2',
        glassStyle: 'clear',
        items: [{ id: `item-${Date.now()}`, type }],
        pageIndex: targetWidgetPage,
      };
      setWidgetDeck((prev) => {
        const next = [...prev, newSlot];
        saveWidgetDeck(next);
        return next;
      });
    },
    [targetWidgetPage]
  );

  const handleAddSmartStack = useCallback(() => {
    const now = Date.now();
    const newSlot: WidgetSlotConfig = {
      id: `stack-${now}`,
      size: '2x2',
      glassStyle: 'clear',
      items: [
        { id: `item-${now}-1`, type: 'weather' },
        { id: `item-${now}-2`, type: 'battery' },
        { id: `item-${now}-3`, type: 'alarm' },
      ],
      pageIndex: targetWidgetPage,
    };
    setWidgetDeck((prev) => {
      const next = [...prev, newSlot];
      saveWidgetDeck(next);
      return next;
    });
  }, [targetWidgetPage]);

  const handleStackOntoSlot = useCallback((slotId: string, type: WidgetType) => {
    setWidgetDeck((prev) => {
      const next = prev.map((slot) =>
        slot.id === slotId
          ? {
              ...slot,
              items: [...slot.items, { id: `item-${Date.now()}`, type }],
            }
          : slot
      );
      saveWidgetDeck(next);
      return next;
    });
  }, []);

  const handleAddAndroidWidget = useCallback(
    async (provider: AndroidWidgetProviderInfo) => {
      const res = await WidgetsBridge.bindAndroidWidget(provider.component);
      if (res.appWidgetId > 0) {
        const newSlot: WidgetSlotConfig = {
          id: `android-slot-${Date.now()}`,
          size: '4x2',
          glassStyle: 'clear',
          items: [
            {
              id: `android-item-${res.appWidgetId}`,
              type: 'android-widget',
              androidWidgetId: res.appWidgetId,
              androidWidgetLabel: provider.label,
            },
          ],
          pageIndex: targetWidgetPage,
        };
        setWidgetDeck((prev) => {
          const next = [...prev, newSlot];
          saveWidgetDeck(next);
          return next;
        });
      }
    },
    [targetWidgetPage]
  );

  const handleCycleWidgetSize = useCallback((slotId: string) => {
    setWidgetDeck((prev) => {
      const next = prev.map((s) =>
        s.id === slotId ? { ...s, size: nextWidgetSize(s.size) } : s
      );
      saveWidgetDeck(next);
      return next;
    });
  }, []);

  const handleCycleWidgetGlassStyle = useCallback((slotId: string) => {
    setWidgetDeck((prev) => {
      const next = prev.map((s) =>
        s.id === slotId
          ? { ...s, glassStyle: nextWidgetGlassStyle(s.glassStyle) }
          : s
      );
      saveWidgetDeck(next);
      return next;
    });
  }, []);

  const handleRemoveWidgetSlot = useCallback((slotId: string) => {
    setWidgetDeck((prev) => {
      const removed = prev.find((s) => s.id === slotId);
      if (removed) {
        for (const item of removed.items) {
          if (item.androidWidgetId && item.androidWidgetId > 0) {
            WidgetsBridge.deleteAndroidWidget(item.androidWidgetId).catch(
              () => {}
            );
          }
        }
      }
      const next = prev.filter((s) => s.id !== slotId);
      saveWidgetDeck(next);
      return next;
    });
  }, []);

  const widgetRenderCtx = useMemo(
    () => ({
      batteryPercent: island.batteryPercent,
      isCharging: island.isCharging,
      media:
        island.activities.find((a) => a.kind === 'media') != null
          ? {
              packageName:
                island.activities.find((a) => a.kind === 'media')?.packageName ??
                '',
              title:
                island.activities.find((a) => a.kind === 'media')?.title ?? '',
              artist:
                island.activities.find((a) => a.kind === 'media')?.subtitle ??
                '',
              album: '',
              durationMs: 0,
              positionMs: 0,
              isPlaying: Boolean(
                island.activities.find((a) => a.kind === 'media')?.isPlaying
              ),
              artworkUri:
                island.activities.find((a) => a.kind === 'media')?.artworkUri ??
                '',
            }
          : null,
      onPlayPause: island.playPause,
      onNextTrack: island.nextTrack,
      onPreviousTrack: island.previousTrack,
      accentColor: activeAccent,
    }),
    [island, activeAccent]
  );

  const handleToggleIconStyle = useCallback(() => {
    hapticSelection();
    handleUpdatePrefs({
      iconStyle: prefs.iconStyle === 'standard' ? 'clear' : 'standard',
    });
  }, [prefs.iconStyle, handleUpdatePrefs]);

  const handleTogglePinDock = useCallback(
    (app: InstalledApp) => {
      hapticSelection();
      const current = dockApps.map((a) => a.packageName);
      const exists = current.includes(app.packageName);
      const next = exists
        ? current.filter((p) => p !== app.packageName)
        : [...current, app.packageName].slice(-prefs.dockMaxItems);
      setDockPackages(next);
      saveDockPackages(next, prefs.dockMaxItems);
      setSelectedApp(null);
    },
    [dockApps, prefs.dockMaxItems]
  );

  const handleReorderDock = useCallback(
    (packageName: string, slotDelta: number) => {
      const current = dockApps.map((a) => a.packageName);
      const fromIdx = current.indexOf(packageName);
      if (fromIdx === -1) return;
      const toIdx = Math.max(
        0,
        Math.min(current.length - 1, fromIdx + slotDelta)
      );
      if (toIdx === fromIdx) return;
      hapticSelection();
      const next = [...current];
      const [moved] = next.splice(fromIdx, 1);
      next.splice(toIdx, 0, moved);
      setDockPackages(next);
      saveDockPackages(next, prefs.dockMaxItems);
    },
    [dockApps, prefs.dockMaxItems]
  );

  const handleHideApp = useCallback(
    (app: InstalledApp) => {
      hapticSelection();
      const current = prefs.hiddenPackages ?? [];
      if (current.includes(app.packageName)) return;
      handleUpdatePrefs({ hiddenPackages: [...current, app.packageName] });
      setSelectedApp(null);
    },
    [prefs.hiddenPackages, handleUpdatePrefs]
  );

  const handleUnhideApp = useCallback(
    (packageName: string) => {
      const next = (prefs.hiddenPackages ?? []).filter((p) => p !== packageName);
      handleUpdatePrefs({ hiddenPackages: next });
    },
    [prefs.hiddenPackages, handleUpdatePrefs]
  );

  const handlePickCustomIcon = useCallback(
    async (app: InstalledApp) => {
      hapticLight();
      setSelectedApp(null);
      const result = await ImagePicker.launchImageLibraryAsync({
        mediaTypes: ['images'],
        quality: 0.85,
        allowsEditing: true,
        aspect: [1, 1],
      });
      if (!result.canceled && result.assets[0]?.uri) {
        handleUpdatePrefs({
          customIcons: {
            ...(prefs.customIcons ?? {}),
            [app.packageName]: result.assets[0].uri,
          },
        });
      }
    },
    [prefs.customIcons, handleUpdatePrefs]
  );

  const handleResetCustomIcon = useCallback(
    (app: InstalledApp) => {
      hapticSelection();
      const nextIcons = { ...(prefs.customIcons ?? {}) };
      delete nextIcons[app.packageName];
      handleUpdatePrefs({ customIcons: nextIcons });
      setSelectedApp(null);
    },
    [prefs.customIcons, handleUpdatePrefs]
  );

  const handleEdgePageFlip = useCallback(
    (targetPage: number) => {
      pagerRef.current?.scrollTo({
        x: targetPage * screenWidth,
        animated: true,
      });
      setActivePage(targetPage);
    },
    [screenWidth]
  );

  const handleDropHomeTile = useCallback(
    (
      entryId: string,
      slotDelta: number,
      mergeIntoTarget: boolean,
      targetPage: number,
      dropToDock: boolean
    ) => {
      const currentIds = homeEntries.map((e) => e.id);
      const fromIdx = currentIds.indexOf(entryId);
      if (fromIdx === -1) return;

      const source = homeEntries[fromIdx];

      // 1. Drop directly onto the Dock -> pin app to Dock!
      if (dropToDock && source.kind === 'app') {
        const currentDock = dockApps.map((a) => a.packageName);
        if (!currentDock.includes(source.app.packageName)) {
          hapticMedium();
          const nextDock = [...currentDock, source.app.packageName].slice(
            -prefs.dockMaxItems
          );
          setDockPackages(nextDock);
          saveDockPackages(nextDock, prefs.dockMaxItems);
        }
        return;
      }

      // 2. Cross-page drop -> move entry directly onto targetPage
      const firstRows = Math.max(2, prefs.gridRows - 2);
      const firstCap = gridColumns * firstRows;
      const otherCap = gridColumns * prefs.gridRows;
      const sourcePage =
        fromIdx < firstCap
          ? 0
          : 1 + Math.floor((fromIdx - firstCap) / Math.max(1, otherCap));

      if (targetPage !== sourcePage) {
        hapticMedium();
        const pageStart =
          targetPage === 0 ? 0 : firstCap + (targetPage - 1) * otherCap;
        const clampedTarget = Math.max(
          0,
          Math.min(currentIds.length - 1, pageStart)
        );
        const nextOrder = [...currentIds];
        const [moved] = nextOrder.splice(fromIdx, 1);
        nextOrder.splice(clampedTarget, 0, moved);
        setHomeOrder(nextOrder);
        saveHomeOrder(nextOrder);
        return;
      }

      const toIdx = Math.max(
        0,
        Math.min(currentIds.length - 1, fromIdx + slotDelta)
      );
      if (toIdx === fromIdx) return;

      const target = homeEntries[toIdx];

      // 3. Dragging an app squarely onto another app or folder merges them into a folder
      if (mergeIntoTarget && source.kind === 'app') {
        if (target.kind === 'folder') {
          hapticMedium();
          if (!target.folder.packageNames.includes(source.app.packageName)) {
            const nextFolders = folders.map((f) =>
              f.id === target.folder.id
                ? { ...f, packageNames: [...f.packageNames, source.app.packageName] }
                : f
            );
            setFolders(nextFolders);
            saveFolders(nextFolders);
          }
          return;
        }
        if (target.kind === 'app') {
          hapticMedium();
          const newFolder: AppFolder = {
            id: `folder-${Date.now()}`,
            name:
              target.app.category !== 'Other' ? target.app.category : 'Folder',
            packageNames: [target.app.packageName, source.app.packageName],
          };
          const nextFolders = [newFolder, ...folders];
          setFolders(nextFolders);
          saveFolders(nextFolders);
          const nextOrder = currentIds.filter(
            (id) => id !== source.id && id !== target.id
          );
          nextOrder.splice(Math.min(toIdx, nextOrder.length), 0, `folder:${newFolder.id}`);
          setHomeOrder(nextOrder);
          saveHomeOrder(nextOrder);
          return;
        }
      }

      // 4. Standard same-page drag-and-drop reorder
      hapticSelection();
      const nextOrder = [...currentIds];
      const [moved] = nextOrder.splice(fromIdx, 1);
      nextOrder.splice(toIdx, 0, moved);
      setHomeOrder(nextOrder);
      saveHomeOrder(nextOrder);
    },
    [homeEntries, folders, dockApps, prefs.dockMaxItems, prefs.gridRows, gridColumns]
  );

  const handleCreateFolderWithApp = useCallback(
    (app: InstalledApp) => {
      hapticSelection();
      const newFolder: AppFolder = {
        id: `folder-${Date.now()}`,
        name: app.category !== 'Other' ? app.category : 'Folder',
        packageNames: [app.packageName],
      };
      const next = [newFolder, ...folders];
      setFolders(next);
      saveFolders(next);
      setSelectedApp(null);
    },
    [folders]
  );

  const handleAddAppToFolder = useCallback(
    (app: InstalledApp, folderId: string) => {
      hapticSelection();
      const next = folders.map((f) => {
        if (f.id !== folderId) return f;
        if (f.packageNames.includes(app.packageName)) return f;
        return { ...f, packageNames: [...f.packageNames, app.packageName] };
      });
      setFolders(next);
      saveFolders(next);
      setSelectedApp(null);
    },
    [folders]
  );

  const handleRemoveAppFromFolder = useCallback(
    (app: InstalledApp) => {
      hapticSelection();
      const next = folders
        .map((f) => ({
          ...f,
          packageNames: f.packageNames.filter((p) => p !== app.packageName),
        }))
        .filter((f) => f.packageNames.length > 0);
      setFolders(next);
      saveFolders(next);
      setSelectedApp(null);
    },
    [folders]
  );

  const handleRenameFolder = useCallback(
    (folderId: string, newName: string) => {
      const next = folders.map((f) =>
        f.id === folderId ? { ...f, name: newName } : f
      );
      setFolders(next);
      saveFolders(next);
    },
    [folders]
  );

  const effectiveBackdrop: BackdropMode =
    !nativeAvailable && prefs.backdropMode === 'system-wallpaper'
      ? 'liquid-ocean'
      : prefs.backdropMode;

  const customWallpaperSkImage = useImage(
    effectiveBackdrop === 'custom-photo' && prefs.customWallpaperUri
      ? prefs.customWallpaperUri
      : null
  );

  const glassEnvironment = useMemo(
    () => ({
      blurTarget: wallpaperBlurRef,
      backdropMode: effectiveBackdrop,
      wallpaperImage: customWallpaperSkImage,
    }),
    [effectiveBackdrop, customWallpaperSkImage]
  );

  const isOnAppLibrary = activePage >= appLibraryIndex;

  const openControlCentreFromGesture = useCallback(() => {
    hapticLight();
    setControlCentreVisible(true);
  }, []);

  const openLockCoverFromGesture = useCallback(() => {
    hapticLight();
    setLockCoverVisible(true);
  }, []);

  const openWidgetsFromLongPress = useCallback(() => {
    hapticMedium();
    setEditMode(true);
    setWidgetGalleryVisible(true);
  }, []);

  const handleUpdateGestureConfig = useCallback((next: GestureConfig) => {
    setGestureConfig(next);
    saveGestureConfig(next);
  }, []);

  const handleSelectFocusMode = useCallback(async (mode: FocusModeId) => {
    setFocusMode(mode);
    saveFocusMode(mode);
    const profile = getFocusProfile(mode);
    await SystemControlBridge.setDndEnabled(profile.enableDnd).catch(() => {});
  }, []);

  const handleCopyClipboardItem = useCallback((text: string) => {
    WidgetsBridge.setClipboardText(text).catch(() => {});
  }, []);

  const handleTogglePinClipboard = useCallback((id: string) => {
    setClipboardItems((prev) => {
      const next = prev
        .map((c) => (c.id === id ? { ...c, pinned: !c.pinned } : c))
        .sort((a, b) => Number(b.pinned) - Number(a.pinned));
      saveClipboardHistory(next);
      return next;
    });
  }, []);

  const handleClearClipboard = useCallback(() => {
    setClipboardItems((prev) => {
      const next = prev.filter((c) => c.pinned);
      saveClipboardHistory(next);
      return next;
    });
  }, []);

  const handleExportBackup = useCallback(async () => {
    const json = await exportLauncherBackupJson();
    await WidgetsBridge.setClipboardText(json);
    return 'Backup JSON copied to clipboard!';
  }, []);

  const handleRestoreBackup = useCallback(async () => {
    const raw = await WidgetsBridge.getClipboardText();
    const res = await importLauncherBackupJson(raw);
    if (res.ok) {
      const [p, d, f, o, w, g, fm] = await Promise.all([
        loadLauncherPrefs(),
        loadDockPackages(),
        loadFolders(),
        loadHomeOrder(),
        loadWidgetDeck(),
        loadGestureConfig(),
        loadFocusMode(),
      ]);
      setPrefs(p);
      setDockPackages(d);
      setFolders(f);
      setHomeOrder(o);
      setWidgetDeck(w);
      setGestureConfig(g);
      setFocusMode(fm);
    }
    return res;
  }, []);

  const executeGestureAction = useCallback(
    async (action: GestureAction) => {
      if (action === 'none') return;
      hapticLight();
      switch (action) {
        case 'lock-screen': {
          const ok = await GesturesBridge.performLockScreen();
          if (!ok) setGestureSettingsVisible(true);
          break;
        }
        case 'recent-apps': {
          const ok = await GesturesBridge.performRecents();
          if (!ok) setGestureSettingsVisible(true);
          break;
        }
        case 'screenshot': {
          const ok = await GesturesBridge.performScreenshot();
          if (!ok) setGestureSettingsVisible(true);
          break;
        }
        case 'notification-centre':
          setLockCoverVisible(true);
          break;
        case 'control-centre':
          setControlCentreVisible(true);
          break;
        case 'app-library':
          pagerRef.current?.scrollTo({
            x: appLibraryIndex * screenWidth,
            animated: true,
          });
          break;
        case 'search':
          setSearchVisible(true);
          break;
        case 'edit-mode':
          if (!isOnAppLibrary) setEditMode(true);
          break;
        case 'edge-panel':
          setEdgePanelOpen(true);
          break;
        case 'flashlight': {
          const st = await SystemControlBridge.getSystemState();
          await SystemControlBridge.setTorchEnabled(!(st?.torchEnabled ?? false));
          break;
        }
        case 'camera':
          SystemControlBridge.openCamera();
          break;
        case 'calculator':
          SystemControlBridge.openCalculator();
          break;
        case 'voice-recorder':
          WidgetsBridge.openVoiceRecorder();
          break;
        case 'one-handed-settings':
          GesturesBridge.openOneHandedModeSettings();
          break;
      }
    },
    [appLibraryIndex, screenWidth, isOnAppLibrary]
  );

  // Full customizable gesture suite (all composed smoothly so horizontal paging stays 100% fluid)
  const homeGesture = useMemo(() => {
    const singleFingerVertical = Gesture.Pan()
      .enabled(!editMode)
      .maxPointers(1)
      .activeOffsetY([-34, 34])
      .failOffsetX([-20, 20])
      .onEnd((e) => {
        if (Math.abs(e.translationY) <= Math.abs(e.translationX)) return;
        if (e.translationY > 48) {
          // Preserve classic left=Notifications / right=Control Centre when swipeDown is default
          if (gestureConfig.mappings.swipeDown === 'notification-centre') {
            if (e.x >= screenWidth * 0.5) {
              runOnJS(openControlCentreFromGesture)();
            } else {
              runOnJS(openLockCoverFromGesture)();
            }
          } else {
            runOnJS(executeGestureAction)(gestureConfig.mappings.swipeDown);
          }
        } else if (e.translationY < -115 && Math.abs(e.velocityY) < 420) {
          // Swipe up & hold -> Recent Apps (or custom)
          runOnJS(executeGestureAction)(gestureConfig.mappings.swipeUpHold);
        } else if (e.translationY < -48) {
          // Quick swipe up -> App Library (or custom)
          runOnJS(executeGestureAction)(gestureConfig.mappings.swipeUp);
        }
      });

    const twoFingerDown = Gesture.Pan()
      .enabled(!editMode)
      .minPointers(2)
      .maxPointers(2)
      .activeOffsetY(36)
      .onEnd((e) => {
        if (e.translationY > 52) {
          runOnJS(executeGestureAction)(
            gestureConfig.mappings.twoFingerSwipeDown
          );
        }
      });

    const threeFingerSwipe = Gesture.Pan()
      .enabled(!editMode)
      .minPointers(3)
      .activeOffsetY([-36, 36])
      .onEnd((e) => {
        if (Math.abs(e.translationY) > 48) {
          runOnJS(executeGestureAction)(
            gestureConfig.mappings.threeFingerSwipe
          );
        }
      });

    const doubleTap = Gesture.Tap()
      .enabled(!editMode && !isOnAppLibrary)
      .numberOfTaps(2)
      .maxDuration(260)
      .onEnd(() => {
        runOnJS(executeGestureAction)(gestureConfig.mappings.doubleTap);
      });

    const pinchToEdit = Gesture.Pinch().onEnd((e) => {
      if (e.scale < 0.84) {
        runOnJS(executeGestureAction)(gestureConfig.mappings.pinchIn);
      }
    });

    const longPressToAddWidget = Gesture.LongPress()
      .enabled(!isOnAppLibrary)
      .minDuration(480)
      .maxDistance(18)
      .onStart(() => {
        runOnJS(openWidgetsFromLongPress)();
      });

    return Gesture.Simultaneous(
      singleFingerVertical,
      twoFingerDown,
      threeFingerSwipe,
      doubleTap,
      pinchToEdit,
      longPressToAddWidget
    );
  }, [
    editMode,
    isOnAppLibrary,
    gestureConfig.mappings,
    openControlCentreFromGesture,
    openLockCoverFromGesture,
    openWidgetsFromLongPress,
    executeGestureAction,
    screenWidth,
  ]);

  return (
    <GlassEnvironmentProvider value={glassEnvironment}>
    <View style={styles.root}>
      <GestureDetector gesture={homeGesture}>
        <BlurTargetView ref={blurTargetRef} style={styles.root}>
          <BlurTargetView
            ref={wallpaperBlurRef}
            style={StyleSheet.absoluteFill}
          >
            <LiquidBackdrop
              mode={effectiveBackdrop}
              customWallpaperUri={prefs.customWallpaperUri}
              scrollX={scrollX}
              pageCount={totalPages}
              theme={effectiveTheme}
              dynamicTimeTint={prefs.dynamicWallpaperEnabled}
              focusDim={focusProfile.dimOverlay}
            />
          </BlurTargetView>

      <Animated.View
        style={[
          styles.safeContainer,
          homeScaleStyle,
          {
            paddingTop: insets.top + SPACING.md,
          },
        ]}
      >
        {/* Active Focus Mode Indicator Pill */}
        {focusMode !== 'off' && !editMode && !isOnAppLibrary && (
          <View style={styles.bannerWrap}>
            <Pressable
              onPress={() => {
                hapticLight();
                setFocusHubVisible(true);
              }}
            >
              <LiquidGlassSurface
                variant="pill"
                borderRadius={RADII.pill}
                refract
                contentStyle={styles.bannerContent}
              >
                <Ionicons
                  name={focusProfile.icon as keyof typeof Ionicons.glyphMap}
                  size={14}
                  color={focusProfile.color}
                />
                <Text style={styles.bannerText}>{focusProfile.label}</Text>
              </LiquidGlassSurface>
            </Pressable>
          </View>
        )}

        {/* Home Screen Edit Mode Floating Bar */}
        {editMode && !isOnAppLibrary && (
          <View style={styles.editBarWrap}>
            <LiquidGlassSurface
              variant="pill"
              borderRadius={RADII.pill}
              refract
              contentStyle={styles.editBarContent}
            >
              <Text style={styles.editBarHint} numberOfLines={1}>
                Drag to reorder · Drop on app for folder
              </Text>
              <Pressable
                onPress={() => {
                  hapticLight();
                  setWidgetGalleryVisible(true);
                }}
                style={styles.editWidgetsBtn}
              >
                <Ionicons name="add" size={14} color={COLORS.textPrimary} />
                <Text style={styles.editWidgetsText}>Widgets</Text>
              </Pressable>
              <Pressable
                onPress={() => {
                  hapticLight();
                  setEditMode(false);
                }}
                style={[styles.editDoneBtn, { backgroundColor: activeAccent }]}
              >
                <Text style={styles.editDoneText}>Done</Text>
              </Pressable>
            </LiquidGlassSurface>
          </View>
        )}
        {/* Update Ready Pill when an OTA update has finished downloading */}
        {ota.updateReady && !isOnAppLibrary && (
          <View style={styles.bannerWrap}>
            <Pressable
              onPress={() => {
                hapticLight();
                ota.applyUpdate();
              }}
              accessibilityRole="button"
            >
              <LiquidGlassSurface
                variant="pill"
                borderRadius={RADII.pill}
                refract
                contentStyle={styles.bannerContent}
              >
                <Ionicons
                  name="sparkles"
                  size={15}
                  color={COLORS.accentGreen}
                />
                <Text style={styles.bannerText}>
                  New xyz update ready · Tap to restart
                </Text>
              </LiquidGlassSurface>
            </Pressable>
          </View>
        )}

        {/* Subtle prompt to set Project Glass as Default Home App */}
        {nativeAvailable && !isDefault && !isOnAppLibrary && (
          <View style={styles.bannerWrap}>
            <Pressable
              onPress={() => {
                hapticLight();
                openDefaultLauncherSettings();
              }}
              accessibilityRole="button"
            >
              <LiquidGlassSurface
                variant="pill"
                borderRadius={RADII.pill}
                refract
                contentStyle={styles.bannerContent}
              >
                <Ionicons
                  name="home-outline"
                  size={15}
                  color={COLORS.textPrimary}
                />
                <Text style={styles.bannerText}>
                  Set xyz as Default Home App
                </Text>
                <Ionicons
                  name="chevron-forward"
                  size={15}
                  color={COLORS.textSecondary}
                />
              </LiquidGlassSurface>
            </Pressable>
          </View>
        )}

        {/* Horizontal Multi-Page Home Screen + App Library */}
        <Animated.ScrollView
          ref={pagerRef}
          horizontal
          pagingEnabled
          removeClippedSubviews
          overScrollMode="never"
          showsHorizontalScrollIndicator={false}
          decelerationRate="fast"
          scrollEventThrottle={16}
          onScroll={scrollHandler}
          style={styles.pager}
        >
          {homePages.map((pageEntries, pageIndex) => {
            const pageWidgets = widgetDeck.filter(
              (slot) => (slot.pageIndex ?? 0) === pageIndex
            );
            return (
            <AnimatedHomePage
              key={`page-${pageIndex}`}
              pageIndex={pageIndex}
              screenWidth={screenWidth}
              scrollX={scrollX}
              transitionStyle={prefs.pageTransition}
            >
              {pageIndex === 0 && (
                <GlassClockWidget
                  appCount={visibleApps.length}
                  iconStyle={prefs.iconStyle}
                  onToggleIconStyle={handleToggleIconStyle}
                  onOpenWallpaper={() => setWallpaperSheetVisible(true)}
                  onOpenNotifications={() => {
                    hapticLight();
                    setLockCoverVisible(true);
                  }}
                  onOpenControlCentre={() => {
                    hapticLight();
                    setControlCentreVisible(true);
                  }}
                />
              )}
              {pageWidgets.length > 0 && (
                <View
                  style={[
                    styles.widgetDeckWrap,
                    pageIndex > 0 && styles.widgetDeckPageTop,
                  ]}
                >
                  {pageWidgets.map((slot) => (
                    <SmartStackCard
                      key={slot.id}
                      slot={slot}
                      editMode={editMode}
                      ctx={widgetRenderCtx}
                      onCycleSize={handleCycleWidgetSize}
                      onCycleGlassStyle={handleCycleWidgetGlassStyle}
                      onRemoveSlot={handleRemoveWidgetSlot}
                    />
                  ))}
                </View>
              )}

              {loading && pageIndex === 0 ? (
                <View style={styles.emptyWrap}>
                  <ActivityIndicator color={COLORS.textPrimary} size="large" />
                  <Text style={styles.emptySubtitle}>
                    Discovering installed Android apps…
                  </Text>
                </View>
              ) : !nativeAvailable && pageIndex === 0 ? (
                <View style={styles.emptyCardWrap}>
                  <LiquidGlassSurface
                    variant="frosted"
                    borderRadius={RADII.card}
                    contentStyle={styles.emptyCardContent}
                  >
                    <Ionicons
                      name="construct-outline"
                      size={28}
                      color={COLORS.textPrimary}
                    />
                    <Text style={styles.emptyTitle}>
                      Android Dev Build Required
                    </Text>
                    <Text style={styles.emptySubtitle}>
                      Real Android app discovery, Home Launcher integration, and
                      System Controls run in the xyz standalone APK on your
                      Android device.
                    </Text>
                  </LiquidGlassSurface>
                </View>
              ) : (
                <View style={styles.pageGrid}>
                  {pageEntries.map((entry, idx) => {
                    const folderBadgeTotal =
                      entry.kind === 'folder'
                        ? entry.apps.reduce(
                            (sum, a) => sum + (badgeCounts[a.packageName] ?? 0),
                            0
                          )
                        : 0;
                    return (
                      <DraggableHomeTile
                        key={entry.id}
                        entryId={entry.id}
                        editMode={editMode}
                        cellWidth={cellWidthPx}
                        cellHeight={cellHeightPx}
                        columns={gridColumns}
                        widthPct={cellWidthPct}
                        screenWidth={screenWidth}
                        screenHeight={screenHeight}
                        pageIndex={pageIndex}
                        totalHomePages={homePages.length}
                        onEdgePageFlip={handleEdgePageFlip}
                        onDrop={handleDropHomeTile}
                      >
                        {entry.kind === 'folder' ? (
                          <AppFolderTile
                            name={entry.folder.name}
                            apps={entry.apps}
                            size={iconMetrics.home}
                            showLabel={prefs.showAppLabels ?? true}
                            iconShape={prefs.iconShape}
                            customIcons={prefs.customIcons}
                            badgeCount={folderBadgeTotal}
                            fontFamily={fontFamily}
                            editMode={editMode}
                            jigglePhase={idx}
                            onPress={() => setOpenFolderId(entry.folder.id)}
                          />
                        ) : (
                          <AppIconTile
                            app={entry.app}
                            size={iconMetrics.home}
                            showLabel={prefs.showAppLabels ?? true}
                            iconStyle={prefs.iconStyle}
                            iconShape={prefs.iconShape}
                            customIconUri={prefs.customIcons?.[entry.app.packageName]}
                            badgeCount={badgeCounts[entry.app.packageName] ?? 0}
                            fontFamily={fontFamily}
                            editMode={editMode}
                            jigglePhase={idx}
                            onRemoveInEdit={handleHideApp}
                            onPress={handleLaunchApp}
                            onLongPress={handleLongPressApp}
                          />
                        )}
                      </DraggableHomeTile>
                    );
                  })}
                </View>
              )}
            </AnimatedHomePage>
            );
          })}

          {/* Rightmost Page: iOS-style App Library */}
          <Animated.View
            style={[{ width: screenWidth, flex: 1 }, appLibraryAnimStyle]}
            renderToHardwareTextureAndroid
          >
            <AppLibraryScreen
              apps={visibleApps}
              iconStyle={prefs.iconStyle}
              iconShape={prefs.iconShape}
              isActive={isOnAppLibrary}
              onLaunchApp={handleLaunchApp}
              onLongPressApp={handleLongPressApp}
              onOpenCluster={(group, origin) =>
                setExpandedLibraryCluster({ group, origin })
              }
            />
          </Animated.View>
        </Animated.ScrollView>

        {/* Bottom Chrome: Page Dots + Search Pill + Floating Glass Dock (floats over Home pages so App Library uses 100% height) */}
        <Animated.View
          style={[
            styles.floatingBottomChrome,
            { bottom: Math.max(insets.bottom, SPACING.md) },
            dockContainerAnimStyle,
          ]}
          pointerEvents={isOnAppLibrary ? 'none' : 'box-none'}
        >
          <View style={styles.bottomControlsRow}>
            <PageDots
              totalPages={totalPages}
              appLibraryIndex={appLibraryIndex}
              scrollX={scrollX}
            />

            <Pressable
              onPress={() => {
                hapticLight();
                setSearchVisible(true);
              }}
              accessibilityRole="button"
              accessibilityLabel="Search installed apps"
            >
              <LiquidGlassSurface
                variant="pill"
                borderRadius={RADII.pill}
                refract
                contentStyle={styles.searchPillContent}
              >
                <Ionicons
                  name="search"
                  size={13}
                  color={COLORS.textSecondary}
                />
                <Text style={styles.searchPillText}>Search</Text>
              </LiquidGlassSurface>
            </Pressable>
          </View>

          <GlassDock
            apps={dockApps}
            iconStyle={prefs.iconStyle}
            iconShape={prefs.iconShape}
            maxItems={prefs.dockMaxItems}
            iconSize={iconMetrics.dock}
            customIcons={prefs.customIcons}
            badgeCounts={badgeCounts}
            editMode={editMode}
            onReorderDock={handleReorderDock}
            onRemoveFromDock={handleTogglePinDock}
            onLaunchApp={handleLaunchApp}
            onLongPressApp={handleLongPressApp}
          />
        </Animated.View>
      </Animated.View>
        </BlurTargetView>
      </GestureDetector>

      {/* Expandable Custom Folder Overlay (outside BlurTargetView for real backdrop blur) */}
      <FolderOverlayModal
        visible={activeOpenFolder != null}
        title={activeOpenFolder?.folder.name ?? ''}
        apps={activeOpenFolder?.apps ?? []}
        iconStyle={prefs.iconStyle}
        iconShape={prefs.iconShape}
        blurTarget={blurTargetRef}
        editableTitle
        onRename={(newName) => {
          if (activeOpenFolder) {
            handleRenameFolder(activeOpenFolder.folder.id, newName);
          }
        }}
        onLaunchApp={handleLaunchApp}
        onLongPressApp={handleLongPressApp}
        onClose={() => setOpenFolderId(null)}
      />

      {/* Expandable App Library Cluster Overlay (borderless + real RenderEffect backdrop blur) */}
      <FolderOverlayModal
        visible={expandedLibraryCluster != null}
        title={expandedLibraryCluster?.group.title ?? ''}
        apps={expandedLibraryCluster?.group.apps ?? []}
        iconStyle={prefs.iconStyle}
        iconShape={prefs.iconShape}
        originRect={expandedLibraryCluster?.origin ?? null}
        blurTarget={blurTargetRef}
        borderless
        onLaunchApp={handleLaunchApp}
        onLongPressApp={handleLongPressApp}
        onClose={() => setExpandedLibraryCluster(null)}
      />

      {/* Appearance & Personalization Sheet Modal */}
      <WallpaperSheetModal
        visible={wallpaperSheetVisible}
        prefs={prefs}
        hiddenApps={hiddenApps}
        nativeAvailable={nativeAvailable}
        otaStatus={ota.status}
        onUpdatePrefs={handleUpdatePrefs}
        onUnhideApp={handleUnhideApp}
        onLaunchApp={handleLaunchApp}
        onEnterEditMode={() => setEditMode(true)}
        onOpenWidgets={() => setWidgetGalleryVisible(true)}
        onOpenGestures={() => setGestureSettingsVisible(true)}
        onOpenFocusHub={() => setFocusHubVisible(true)}
        onOpenSystemWallpaper={openWallpaperSettings}
        onOpenGuide={() => setGuideVisible(true)}
        onExportBackup={handleExportBackup}
        onRestoreBackup={handleRestoreBackup}
        onCheckUpdate={ota.checkNow}
        onApplyUpdate={ota.applyUpdate}
        onClose={() => setWallpaperSheetVisible(false)}
      />

      {/* Widgets, Smart Stack & Third-Party Android Widgets Gallery */}
      <WidgetGalleryModal
        visible={widgetGalleryVisible}
        deck={widgetDeck}
        accentColor={activeAccent}
        pageNumber={targetWidgetPage + 1}
        onAddWidget={handleAddWidget}
        onAddSmartStack={handleAddSmartStack}
        onStackOntoSlot={handleStackOntoSlot}
        onAddAndroidWidget={handleAddAndroidWidget}
        onRemoveSlot={handleRemoveWidgetSlot}
        onClose={() => setWidgetGalleryVisible(false)}
      />

      {/* Universal Glass Search Overlay (Apps, Contacts, Quick Settings, Math, Recent Apps) */}
      <UniversalSearchOverlay
        visible={searchVisible}
        apps={visibleApps}
        recentApps={recentApps}
        iconStyle={prefs.iconStyle}
        iconShape={prefs.iconShape}
        customIcons={prefs.customIcons}
        blurTarget={blurTargetRef}
        onLaunchApp={handleLaunchApp}
        onLongPressApp={handleLongPressApp}
        onClose={() => setSearchVisible(false)}
      />

      {/* App Long-Press Quick Actions Modal */}
      <Modal
        visible={selectedApp != null}
        transparent
        animationType="fade"
        onRequestClose={() => setSelectedApp(null)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => {
            setRenamingApp(false);
            setSelectedApp(null);
          }}
        >
          {selectedApp && (
            <View
              style={styles.actionSheetWrap}
              onStartShouldSetResponder={() => true}
            >
              <LiquidGlassSurface
                variant="clear"
                borderRadius={RADII.card}
                blurTarget={blurTargetRef}
                contentStyle={styles.actionSheetContent}
              >
                <Text style={styles.actionTitle}>{selectedApp.label}</Text>
                <Text style={styles.actionSubtitle}>
                  {selectedApp.category} · {selectedApp.packageName}
                </Text>

                {renamingApp ? (
                  <View style={styles.renameBox}>
                    <TextInput
                      value={renameDraft}
                      onChangeText={setRenameDraft}
                      placeholder="Custom app name"
                      placeholderTextColor={COLORS.textMuted}
                      style={styles.renameInput}
                      autoFocus
                      selectTextOnFocus
                      maxLength={32}
                      returnKeyType="done"
                      onSubmitEditing={() =>
                        handleSaveCustomLabel(selectedApp, renameDraft)
                      }
                    />
                    <View style={styles.renameActions}>
                      <Pressable
                        style={styles.renameCancelBtn}
                        onPress={() => setRenamingApp(false)}
                      >
                        <Text style={styles.renameCancelText}>Cancel</Text>
                      </Pressable>
                      <Pressable
                        style={[
                          styles.renameSaveBtn,
                          { backgroundColor: activeAccent },
                        ]}
                        onPress={() =>
                          handleSaveCustomLabel(selectedApp, renameDraft)
                        }
                      >
                        <Text style={styles.renameSaveText}>Save Name</Text>
                      </Pressable>
                    </View>
                  </View>
                ) : (
                  <>
                <Pressable
                  style={styles.actionRow}
                  onPress={() => {
                    hapticLight();
                    setRenameDraft(selectedApp.label);
                    setRenamingApp(true);
                  }}
                >
                  <Ionicons
                    name="pencil-outline"
                    size={20}
                    color={COLORS.textPrimary}
                  />
                  <Text style={styles.actionRowText}>Rename App</Text>
                </Pressable>

                {Boolean(prefs.customLabels?.[selectedApp.packageName]) && (
                  <Pressable
                    style={styles.actionRow}
                    onPress={() => handleResetCustomLabel(selectedApp)}
                  >
                    <Ionicons
                      name="refresh-outline"
                      size={20}
                      color={COLORS.textPrimary}
                    />
                    <Text style={styles.actionRowText}>Reset Original Name</Text>
                  </Pressable>
                )}

                <Pressable
                  style={styles.actionRow}
                  onPress={() => handleTogglePinDock(selectedApp)}
                >
                  <Ionicons
                    name={
                      dockPackageSet.has(selectedApp.packageName)
                        ? 'remove-circle-outline'
                        : 'pin-outline'
                    }
                    size={20}
                    color={COLORS.textPrimary}
                  />
                  <Text style={styles.actionRowText}>
                    {dockPackageSet.has(selectedApp.packageName)
                      ? 'Remove from Dock'
                      : 'Pin to Dock'}
                  </Text>
                </Pressable>

                {folderedPackageSet.has(selectedApp.packageName) ? (
                  <Pressable
                    style={styles.actionRow}
                    onPress={() => handleRemoveAppFromFolder(selectedApp)}
                  >
                    <Ionicons
                      name="folder-open-outline"
                      size={20}
                      color={COLORS.textPrimary}
                    />
                    <Text style={styles.actionRowText}>Remove from Folder</Text>
                  </Pressable>
                ) : (
                  <>
                    <Pressable
                      style={styles.actionRow}
                      onPress={() => handleCreateFolderWithApp(selectedApp)}
                    >
                      <Ionicons
                        name="folder-outline"
                        size={20}
                        color={COLORS.textPrimary}
                      />
                      <Text style={styles.actionRowText}>New Folder</Text>
                    </Pressable>

                    {folders.slice(0, 2).map((folder) => (
                      <Pressable
                        key={folder.id}
                        style={styles.actionRow}
                        onPress={() =>
                          handleAddAppToFolder(selectedApp, folder.id)
                        }
                      >
                        <Ionicons
                          name="add-circle-outline"
                          size={20}
                          color={COLORS.textPrimary}
                        />
                        <Text style={styles.actionRowText}>
                          Add to “{folder.name}”
                        </Text>
                      </Pressable>
                    ))}
                  </>
                )}

                <Pressable
                  style={styles.actionRow}
                  onPress={() => {
                    setSelectedApp(null);
                    hapticMedium();
                    setEditMode(true);
                  }}
                >
                  <Ionicons
                    name="move-outline"
                    size={20}
                    color={COLORS.textPrimary}
                  />
                  <Text style={styles.actionRowText}>Edit Home Screen</Text>
                </Pressable>

                <Pressable
                  style={styles.actionRow}
                  onPress={() => handlePickCustomIcon(selectedApp)}
                >
                  <Ionicons
                    name="image-outline"
                    size={20}
                    color={COLORS.textPrimary}
                  />
                  <Text style={styles.actionRowText}>Change Icon</Text>
                </Pressable>

                {Boolean(prefs.customIcons?.[selectedApp.packageName]) && (
                  <Pressable
                    style={styles.actionRow}
                    onPress={() => handleResetCustomIcon(selectedApp)}
                  >
                    <Ionicons
                      name="refresh-outline"
                      size={20}
                      color={COLORS.textPrimary}
                    />
                    <Text style={styles.actionRowText}>Reset Default Icon</Text>
                  </Pressable>
                )}

                <Pressable
                  style={styles.actionRow}
                  onPress={() => handleHideApp(selectedApp)}
                >
                  <Ionicons
                    name="eye-off-outline"
                    size={20}
                    color={COLORS.textPrimary}
                  />
                  <Text style={styles.actionRowText}>Hide App</Text>
                </Pressable>

                <Pressable
                  style={styles.actionRow}
                  onPress={() => {
                    const pkg = selectedApp.packageName;
                    setSelectedApp(null);
                    openAppInfo(pkg);
                  }}
                >
                  <Ionicons
                    name="information-circle-outline"
                    size={20}
                    color={COLORS.textPrimary}
                  />
                  <Text style={styles.actionRowText}>App Info</Text>
                </Pressable>

                {!selectedApp.isSystemApp && (
                  <Pressable
                    style={[styles.actionRow, styles.actionRowLast]}
                    onPress={() => {
                      const pkg = selectedApp.packageName;
                      setSelectedApp(null);
                      requestUninstallApp(pkg);
                    }}
                  >
                    <Ionicons
                      name="trash-outline"
                      size={20}
                      color={COLORS.accentRed}
                    />
                    <Text
                      style={[
                        styles.actionRowText,
                        { color: COLORS.accentRed },
                      ]}
                    >
                      Uninstall
                    </Text>
                  </Pressable>
                )}
                  </>
                )}
              </LiquidGlassSurface>
            </View>
          )}
        </Pressable>
      </Modal>
      {/* Control Centre Overlay (Swipe down top-right or tap widget) */}
      <ControlCentreOverlay
        visible={controlCentreVisible}
        blurTarget={blurTargetRef}
        onClose={() => setControlCentreVisible(false)}
      />

      {/* Notification Center & Lock Cover Overlay (Swipe down top-left or tap clock) */}
      <LockCoverOverlay
        visible={lockCoverVisible}
        blurTarget={blurTargetRef}
        appIcons={appIconsMap}
        backdropMode={effectiveBackdrop}
        customWallpaperUri={prefs.customWallpaperUri}
        onClose={() => setLockCoverVisible(false)}
      />

      {/* Edge Shortcuts Panel (subtle edge handle + slide-out tools & favorite apps) */}
      <EdgeShortcutsPanel
        enabled={gestureConfig.edgePanelEnabled && !editMode && !isOnAppLibrary}
        side={gestureConfig.edgePanelSide}
        open={edgePanelOpen}
        favoriteApps={dockApps}
        iconShape={prefs.iconShape}
        customIcons={prefs.customIcons}
        onOpenChange={setEdgePanelOpen}
        onLaunchApp={handleLaunchApp}
        onRunAction={executeGestureAction}
      />

      {/* Dynamic Island Live Activity Pill (floating fixed overlay above home elements, zero layout shift) */}
      {prefs.dynamicIslandEnabled && !editMode && !isOnAppLibrary && (
        <DynamicIslandPill
          activities={island.activities}
          topOffset={dynamicIslandTopOffset}
          hasQuickTimer={island.hasQuickTimer}
          quickTimerPaused={island.quickTimerPaused}
          onStartQuickTimer={island.startQuickTimer}
          onTogglePauseQuickTimer={island.togglePauseQuickTimer}
          onAddQuickTimerMinute={island.addQuickTimerMinute}
          onCancelQuickTimer={island.cancelQuickTimer}
          onPlayPause={island.playPause}
          onNextTrack={island.nextTrack}
          onPreviousTrack={island.previousTrack}
          onSeekTo={island.seekTo}
          onToggleDnd={island.toggleDnd}
          onCycleRingerMode={island.cycleRingerMode}
          onOpenAudioOutput={island.openAudioOutput}
          onOpenActivity={island.openActivity}
          onOpenAppPackage={(pkg) => {
            const target = appByPackage.get(pkg);
            if (target) {
              handleLaunchApp(target);
            } else {
              launchApp(pkg);
            }
          }}
        />
      )}

      {/* Custom Gesture Remapper & Accessibility Setup Sheet */}
      <GestureSettingsModal
        visible={gestureSettingsVisible}
        config={gestureConfig}
        accentColor={activeAccent}
        systemOverlayEnabled={prefs.systemOverlayEnabled}
        onToggleSystemOverlay={(enabled) => {
          handleUpdatePrefs({ systemOverlayEnabled: enabled });
        }}
        onUpdateConfig={handleUpdateGestureConfig}
        onClose={() => setGestureSettingsVisible(false)}
      />

      {/* Focus Modes, Screen Time Dashboard & Clipboard History Hub */}
      <FocusUsageHubModal
        visible={focusHubVisible}
        focusMode={focusMode}
        clipboardItems={clipboardItems}
        accentColor={activeAccent}
        onSelectFocusMode={handleSelectFocusMode}
        onCopyClipboardItem={handleCopyClipboardItem}
        onTogglePinClipboard={handleTogglePinClipboard}
        onClearClipboard={handleClearClipboard}
        onClose={() => setFocusHubVisible(false)}
      />

      {/* Fixed Bottom-Right Liquid Glass MagSafe Charging Ring Popup (above everything) */}
      <ChargingRingToast
        triggerNonce={island.chargingToastNonce}
        batteryPercent={island.batteryPercent}
        chargingType={island.chargingType}
      />

      {/* First-Time Installation & Re-triggerable Quick Guide */}
      <OnboardingGuideModal
        visible={guideVisible}
        blurTarget={blurTargetRef}
        isDefaultLauncher={isDefault}
        nativeAvailable={nativeAvailable}
        onClose={() => {
          markGuideSeen();
          setGuideVisible(false);
        }}
      />
    </View>
    </GlassEnvironmentProvider>
  );
};

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  safeContainer: {
    flex: 1,
  },
  pager: {
    flex: 1,
  },
  page: {
    flex: 1,
    paddingBottom: 152,
  },
  floatingBottomChrome: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 10,
  },
  pageGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingTop: 6,
    paddingHorizontal: HOME_LAYOUT.horizontalPadding,
    rowGap: HOME_LAYOUT.gridRowGap,
  },
  gridCell: {
    width: '25%',
    alignItems: 'center',
  },
  bannerWrap: {
    alignItems: 'center',
    marginBottom: SPACING.md,
    paddingHorizontal: SPACING.lg,
  },
  bannerContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  bannerText: {
    ...TYPOGRAPHY.pillLabel,
  },
  editBarWrap: {
    paddingHorizontal: SPACING.md,
    marginBottom: SPACING.sm,
  },
  editBarContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingLeft: 14,
    paddingRight: 8,
    paddingVertical: 7,
    gap: 10,
  },
  editBarHint: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  editDoneBtn: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: RADII.pill,
  },
  editDoneText: {
    fontSize: 13,
    fontWeight: '700',
    color: '#0B1120',
  },
  editWidgetsBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
  },
  editWidgetsText: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  widgetDeckWrap: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 10,
    paddingHorizontal: SPACING.md,
    marginBottom: SPACING.md,
    width: '100%',
    maxWidth: 560,
    alignSelf: 'center',
  },
  widgetDeckPageTop: {
    marginTop: SPACING.sm,
  },
  bottomControlsRow: {
    alignItems: 'center',
    gap: 8,
    marginBottom: SPACING.sm,
  },
  dotsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.36)',
  },
  dotActive: {
    backgroundColor: COLORS.textPrimary,
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  searchPillContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 15,
    paddingVertical: 6,
  },
  searchPillText: {
    ...TYPOGRAPHY.pillLabel,
    color: COLORS.textSecondary,
  },
  emptyWrap: {
    alignItems: 'center',
    paddingTop: 48,
    gap: 12,
  },
  emptyCardWrap: {
    paddingHorizontal: SPACING.lg,
    paddingTop: SPACING.md,
  },
  emptyCardContent: {
    padding: 22,
    alignItems: 'center',
    gap: 10,
  },
  emptyTitle: {
    ...TYPOGRAPHY.widgetTitle,
    fontSize: 17,
  },
  emptySubtitle: {
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  searchOverlayRoot: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 90,
    elevation: 20,
  },
  searchOverlayScrim: {
    flex: 1,
    backgroundColor: 'rgba(6, 12, 24, 0.34)',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 12, 24, 0.72)',
    justifyContent: 'center',
  },
  searchModalContainer: {
    flex: 1,
  },
  searchHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: SPACING.lg,
    marginBottom: SPACING.lg,
    gap: 12,
  },
  searchInputSurface: {
    flex: 1,
  },
  searchInputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    height: 44,
  },
  searchInput: {
    flex: 1,
    color: COLORS.textPrimary,
    fontSize: 15,
  },
  cancelBtn: {
    paddingVertical: 8,
    paddingHorizontal: 4,
  },
  cancelText: {
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '600',
  },
  searchResultsContent: {
    paddingBottom: 40,
  },
  searchGridRow: {
    justifyContent: 'flex-start',
    paddingHorizontal: HOME_LAYOUT.horizontalPadding,
    marginBottom: HOME_LAYOUT.gridRowGap,
  },
  searchGridCell: {
    width: '25%',
    alignItems: 'center',
  },
  noResultsText: {
    color: COLORS.textSecondary,
    textAlign: 'center',
    marginTop: 40,
    fontSize: 15,
  },
  actionSheetWrap: {
    paddingHorizontal: 32,
  },
  actionSheetContent: {
    padding: 20,
  },
  actionTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  actionSubtitle: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 2,
    marginBottom: 14,
  },
  actionRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 13,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.18)',
  },
  actionRowLast: {
    paddingBottom: 4,
  },
  actionRowText: {
    fontSize: 15,
    fontWeight: '500',
    color: COLORS.textPrimary,
  },
  renameBox: {
    gap: 12,
    paddingTop: 4,
  },
  renameInput: {
    height: 44,
    paddingHorizontal: 14,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.38)',
    color: COLORS.textPrimary,
    fontSize: 15,
    fontWeight: '600',
  },
  renameActions: {
    flexDirection: 'row',
    gap: 10,
  },
  renameCancelBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  renameCancelText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  renameSaveBtn: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 12,
    alignItems: 'center',
  },
  renameSaveText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#0B1120',
  },
});
