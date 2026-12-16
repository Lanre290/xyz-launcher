import React, {
  ComponentRef,
  RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Image,
  LayoutChangeEvent,
  NativeScrollEvent,
  NativeSyntheticEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { BlurTargetView, BlurView } from 'expo-blur';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedScrollHandler,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { WidgetsBridge } from '../native/widgetsBridge';
import {
  COLORS,
  LiquidGlassSurface,
  RADII,
  SPACING,
} from '../design-system';
import { GlassVerticalSlider } from '../components/GlassVerticalSlider';
import { ExpandedMediaPopup } from '../components/ExpandedMediaPopup';
import {
  EditableControlTile,
  TileFrame,
} from '../components/EditableControlTile';
import { ControlCentreMediaPage } from '../components/ControlCentreMediaPage';
import { ControlCentreConnectivityPage } from '../components/ControlCentreConnectivityPage';
import { useSystemControls } from '../hooks/useSystemControls';
import { useNotificationsAndMedia } from '../hooks/useNotificationsAndMedia';
import { NotificationsBridge } from '../native/systemBridge';
import {
  CONTROL_TILE_CATALOG,
  ControlCentreLayout,
  ControlTileConfig,
  ControlTileId,
  DEFAULT_CONTROL_LAYOUT,
  loadControlLayout,
  packTileRows,
  PanelHorizontalAlign,
  saveControlLayout,
} from '../services/controlCentreService';
import {
  hapticLight,
  hapticSelection,
} from '../animations/springs';

export interface ControlCentreOverlayProps {
  visible: boolean;
  blurTarget?: RefObject<ComponentRef<typeof View> | null>;
  onClose: () => void;
}

function formatTimeoutLabel(ms: number): string {
  const sec = Math.round(ms / 1000);
  if (sec < 60) return `${sec}s`;
  return `${Math.round(sec / 60)}m`;
}

export const ControlCentreOverlay: React.FC<ControlCentreOverlayProps> = ({
  visible,
  blurTarget,
  onClose,
}) => {
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const isTablet = windowWidth >= 600;

  const [mediaExpanded, setMediaExpanded] = useState(false);
  const [editMode, setEditMode] = useState(false);
  const [selectedTileId, setSelectedTileId] = useState<ControlTileId | null>(
    null
  );
  const [addCatalogOpen, setAddCatalogOpen] = useState(false);
  const [activeSection, setActiveSection] = useState(0);
  const [pagerHeight, setPagerHeight] = useState(0);
  const [layout, setLayout] = useState<ControlCentreLayout>(
    DEFAULT_CONTROL_LAYOUT
  );
  const [mounted, setMounted] = useState(visible);
  const controlPanelBlurRef = useRef<ComponentRef<typeof View>>(null);
  const verticalPagerRef = useRef<Animated.ScrollView>(null);
  const isVerticalScrollingRef = useRef(false);
  const tileFramesRef = useRef<Partial<Record<ControlTileId, TileFrame>>>({});

  const handleEmptyAreaTap = useCallback(() => {
    if (isVerticalScrollingRef.current) return;
    if (editMode) {
      setEditMode(false);
      setSelectedTileId(null);
      setAddCatalogOpen(false);
    } else {
      onClose();
    }
  }, [editMode, onClose]);

  const sys = useSystemControls(mounted);
  const { media, playPause, nextTrack, previousTrack, triggerCustomAction } =
    useNotificationsAndMedia(mounted);

  const progress = useSharedValue(0);
  const verticalScrollY = useSharedValue(0);
  const settleBounce = useSharedValue(0);
  const settledPageIndex = useSharedValue(0);

  useEffect(() => {
    loadControlLayout().then(setLayout);
  }, []);

  const finishUnmount = useCallback(() => {
    // Wait one painted frame at opacity 0 so native BlurView teardown never hitches the final frame
    requestAnimationFrame(() => {
      setMounted(false);
    });
  }, []);

  useEffect(() => {
    if (visible) {
      setMounted(true);
      setMediaExpanded(false);
      setEditMode(false);
      setAddCatalogOpen(false);
      setActiveSection(0);
      verticalScrollY.value = 0;
      settleBounce.value = 0;
      settledPageIndex.value = 0;
      progress.value = 0;
      progress.value = withSpring(1, {
        damping: 21,
        stiffness: 300,
        mass: 0.72,
        overshootClamping: false,
      });
    } else if (mounted) {
      progress.value = withTiming(
        0,
        {
          duration: 195,
          easing: Easing.bezier(0.4, 0, 0.8, 1),
        },
        (finished) => {
          if (finished) {
            runOnJS(finishUnmount)();
          }
        }
      );
    }
  }, [visible, mounted, progress, finishUnmount]);

  const triggerSectionBounce = useCallback(
    (targetIdx: number, prevIdx: number) => {
      if (targetIdx === prevIdx) return;
      const dir = targetIdx > prevIdx ? 1 : -1;
      settledPageIndex.value = targetIdx;
      settleBounce.value = dir;
      settleBounce.value = withSpring(0, {
        damping: 10.5,
        stiffness: 230,
        mass: 0.78,
        overshootClamping: false,
      });
    },
    [settledPageIndex, settleBounce]
  );

  const jumpToSection = useCallback(
    (index: number) => {
      hapticSelection();
      triggerSectionBounce(index, activeSection);
      setActiveSection(index);
      if (pagerHeight > 0) {
        verticalPagerRef.current?.scrollTo({
          y: index * pagerHeight,
          animated: true,
        });
      }
    },
    [pagerHeight, activeSection, triggerSectionBounce]
  );

  const setScrollingFlag = useCallback((scrolling: boolean) => {
    isVerticalScrollingRef.current = scrolling;
  }, []);

  const syncSectionFromOffset = useCallback(
    (offsetY: number) => {
      isVerticalScrollingRef.current = false;
      if (pagerHeight <= 0) return;
      const idx = Math.max(0, Math.min(2, Math.round(offsetY / pagerHeight)));
      if (idx !== settledPageIndex.value) {
        hapticLight();
        triggerSectionBounce(idx, settledPageIndex.value);
      }
      setActiveSection(idx);
    },
    [pagerHeight, settledPageIndex, triggerSectionBounce]
  );

  const verticalScrollHandler = useAnimatedScrollHandler(
    {
      onBeginDrag: () => {
        runOnJS(setScrollingFlag)(true);
      },
      onScroll: (event) => {
        verticalScrollY.value = event.contentOffset.y;
      },
      onEndDrag: () => {
        runOnJS(setScrollingFlag)(false);
      },
      onMomentumEnd: (event) => {
        runOnJS(syncSectionFromOffset)(event.contentOffset.y);
      },
    },
    [setScrollingFlag, syncSectionFromOffset]
  );

  // Lush UI-thread 3D depth tilt, parallax glide & elastic liquid bounce-to-settle across the 3 vertical pages
  const page0AnimStyle = useAnimatedStyle(() => {
    const h = Math.max(1, pagerHeight);
    const delta = verticalScrollY.value - 0;
    const dist = Math.abs(delta);
    const isTarget = settledPageIndex.value === 0 ? 1 : 0;
    const bounceY = isTarget * settleBounce.value * 24;
    const elastic = isTarget * Math.abs(settleBounce.value);
    const tiltDeg = interpolate(delta, [-h, 0, h], [7, 0, -7], Extrapolation.CLAMP);
    const parallaxY = interpolate(delta, [-h, 0, h], [-26, 0, 26], Extrapolation.CLAMP);
    const baseScale = interpolate(dist, [0, h], [1, 0.84], Extrapolation.CLAMP);
    return {
      opacity: interpolate(dist, [0, h * 0.82], [1, 0.22], Extrapolation.CLAMP),
      transform: [
        { perspective: 900 },
        { translateY: parallaxY + bounceY },
        { rotateX: `${tiltDeg}deg` },
        { scaleX: baseScale - elastic * 0.014 },
        { scaleY: baseScale + elastic * 0.034 },
      ],
    };
  }, [pagerHeight]);

  const page1AnimStyle = useAnimatedStyle(() => {
    const h = Math.max(1, pagerHeight);
    const delta = verticalScrollY.value - h;
    const dist = Math.abs(delta);
    const isTarget = settledPageIndex.value === 1 ? 1 : 0;
    const bounceY = isTarget * settleBounce.value * 24;
    const elastic = isTarget * Math.abs(settleBounce.value);
    const tiltDeg = interpolate(delta, [-h, 0, h], [7, 0, -7], Extrapolation.CLAMP);
    const parallaxY = interpolate(delta, [-h, 0, h], [-26, 0, 26], Extrapolation.CLAMP);
    const baseScale = interpolate(dist, [0, h], [1, 0.84], Extrapolation.CLAMP);
    return {
      opacity: interpolate(dist, [0, h * 0.82], [1, 0.22], Extrapolation.CLAMP),
      transform: [
        { perspective: 900 },
        { translateY: parallaxY + bounceY },
        { rotateX: `${tiltDeg}deg` },
        { scaleX: baseScale - elastic * 0.014 },
        { scaleY: baseScale + elastic * 0.034 },
      ],
    };
  }, [pagerHeight]);

  const page2AnimStyle = useAnimatedStyle(() => {
    const h = Math.max(1, pagerHeight);
    const delta = verticalScrollY.value - h * 2;
    const dist = Math.abs(delta);
    const isTarget = settledPageIndex.value === 2 ? 1 : 0;
    const bounceY = isTarget * settleBounce.value * 24;
    const elastic = isTarget * Math.abs(settleBounce.value);
    const tiltDeg = interpolate(delta, [-h, 0, h], [7, 0, -7], Extrapolation.CLAMP);
    const parallaxY = interpolate(delta, [-h, 0, h], [-26, 0, 26], Extrapolation.CLAMP);
    const baseScale = interpolate(dist, [0, h], [1, 0.84], Extrapolation.CLAMP);
    return {
      opacity: interpolate(dist, [0, h * 0.82], [1, 0.22], Extrapolation.CLAMP),
      transform: [
        { perspective: 900 },
        { translateY: parallaxY + bounceY },
        { rotateX: `${tiltDeg}deg` },
        { scaleX: baseScale - elastic * 0.014 },
        { scaleY: baseScale + elastic * 0.034 },
      ],
    };
  }, [pagerHeight]);

  const updateLayout = useCallback(
    (updater: (prev: ControlCentreLayout) => ControlCentreLayout) => {
      setLayout((prev) => {
        const next = updater(prev);
        saveControlLayout(next);
        return next;
      });
    },
    []
  );

  // Compute exact 4-column tile width (reserving 22dp on the right for the iOS section rail)
  const effectivePanelWidth = isTablet
    ? Math.min(windowWidth - 32, layout.panelWidth)
    : windowWidth;
  const horizontalPad = isTablet ? SPACING.md + SPACING.xl + 18 : SPACING.lg * 2 + 18;
  const innerWidth = Math.max(264, effectivePanelWidth - horizontalPad);
  const columnGap = 12;
  const unitWidth = Math.min(
    72,
    Math.floor((innerWidth - columnGap * 3) / 4)
  );

  const backdropAnimStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
  }));

  const sheetAnimStyle = useAnimatedStyle(() => ({
    opacity: 1,
  }));

  const statusAnimStyle = useAnimatedStyle(() => ({
    opacity: interpolate(progress.value, [0, 0.6], [0, 1], Extrapolation.CLAMP),
    transform: [
      {
        translateY: interpolate(
          progress.value,
          [0, 1],
          [-32, 0],
          Extrapolation.CLAMP
        ),
      },
    ],
  }));

  const row1AnimStyle = useAnimatedStyle(() => {
    const p = interpolate(progress.value, [0, 0.82], [0, 1], Extrapolation.CLAMP);
    return {
      opacity: interpolate(p, [0, 0.45], [0, 1], Extrapolation.CLAMP),
      transform: [
        { translateY: interpolate(p, [0, 1], [-68, 0]) },
        { scale: interpolate(p, [0, 1], [0.84, 1]) },
      ],
    };
  });

  const row2AnimStyle = useAnimatedStyle(() => {
    const p = interpolate(
      progress.value,
      [0.08, 0.92],
      [0, 1],
      Extrapolation.CLAMP
    );
    return {
      opacity: interpolate(p, [0, 0.45], [0, 1], Extrapolation.CLAMP),
      transform: [
        { translateY: interpolate(p, [0, 1], [-96, 0]) },
        { scale: interpolate(p, [0, 1], [0.8, 1]) },
      ],
    };
  });

  const row3AnimStyle = useAnimatedStyle(() => {
    const p = interpolate(progress.value, [0.16, 1], [0, 1], Extrapolation.CLAMP);
    return {
      opacity: interpolate(p, [0, 0.5], [0, 1], Extrapolation.CLAMP),
      transform: [
        { translateY: interpolate(p, [0, 1], [-120, 0]) },
        { scale: interpolate(p, [0, 1], [0.76, 1]) },
      ],
    };
  });

  const handleRemoveTile = useCallback(
    (id: ControlTileId) => {
      updateLayout((prev) => {
        if (prev.tiles.length <= 1) return prev;
        return {
          ...prev,
          tiles: prev.tiles.filter((t) => t.id !== id),
        };
      });
    },
    [updateLayout]
  );

  const handleToggleSpan = useCallback(
    (id: ControlTileId) => {
      updateLayout((prev) => ({
        ...prev,
        tiles: prev.tiles.map((t) =>
          t.id === id ? { ...t, span: t.span === 2 ? 1 : 2 } : t
        ),
      }));
    },
    [updateLayout]
  );

  const handleAddTile = useCallback(
    (id: ControlTileId) => {
      hapticSelection();
      updateLayout((prev) => {
        if (prev.tiles.some((t) => t.id === id)) return prev;
        return {
          ...prev,
          tiles: [...prev.tiles, { id, span: 1 }],
        };
      });
    },
    [updateLayout]
  );

  const handleLiveDragMove = useCallback(
    (draggedId: ControlTileId, absX: number, absY: number) => {
      const frames = tileFramesRef.current;
      let targetId: ControlTileId | null = null;

      for (const tile of layout.tiles) {
        if (tile.id === draggedId) continue;
        const f = frames[tile.id];
        if (!f) continue;
        if (
          Math.abs(absX - f.cx) <= f.width * 0.55 &&
          Math.abs(absY - f.cy) <= f.height * 0.6
        ) {
          targetId = tile.id;
          break;
        }
      }

      if (!targetId) return;

      hapticSelection();
      updateLayout((prev) => {
        const fromIdx = prev.tiles.findIndex((t) => t.id === draggedId);
        const toIdx = prev.tiles.findIndex((t) => t.id === targetId);
        if (fromIdx < 0 || toIdx < 0 || fromIdx === toIdx) return prev;
        const nextTiles = [...prev.tiles];
        const [moved] = nextTiles.splice(fromIdx, 1);
        nextTiles.splice(toIdx, 0, moved);
        return { ...prev, tiles: nextTiles };
      });
    },
    [layout.tiles, updateLayout]
  );

  const handleNudgeSelected = useCallback(
    (delta: -1 | 1) => {
      if (!selectedTileId) return;
      hapticSelection();
      updateLayout((prev) => {
        const idx = prev.tiles.findIndex((t) => t.id === selectedTileId);
        if (idx < 0) return prev;
        const target = Math.max(0, Math.min(prev.tiles.length - 1, idx + delta));
        if (target === idx) return prev;
        const nextTiles = [...prev.tiles];
        const [moved] = nextTiles.splice(idx, 1);
        nextTiles.splice(target, 0, moved);
        return { ...prev, tiles: nextTiles };
      });
    },
    [selectedTileId, updateLayout]
  );

  const handleAdjustPanelWidth = useCallback(
    (delta: number) => {
      hapticLight();
      updateLayout((prev) => ({
        ...prev,
        panelWidth: Math.max(330, Math.min(520, prev.panelWidth + delta)),
      }));
    },
    [updateLayout]
  );

  const handleSetAlign = useCallback(
    (align: PanelHorizontalAlign) => {
      hapticSelection();
      updateLayout((prev) => ({ ...prev, panelAlign: align }));
    },
    [updateLayout]
  );

  const handleResetLayout = useCallback(() => {
    hapticSelection();
    setLayout(DEFAULT_CONTROL_LAYOUT);
    saveControlLayout(DEFAULT_CONTROL_LAYOUT);
  }, []);

  const tileRows = useMemo(
    () => packTileRows(layout.tiles),
    [layout.tiles]
  );

  const availableToAdd = useMemo(() => {
    const activeIds = new Set(layout.tiles.map((t) => t.id));
    return CONTROL_TILE_CATALOG.filter((item) => !activeIds.has(item.id));
  }, [layout.tiles]);

  const getTileMeta = (id: ControlTileId) => {
    let icon: keyof typeof Ionicons.glyphMap = 'ellipse';
    let label = '';
    let active = false;
    let activeIconColor = '#0A84FF';
    let onPress = () => {};

    switch (id) {
      case 'flashlight':
        icon = 'flashlight';
        label = 'Flashlight';
        active = sys.state.torchEnabled;
        activeIconColor = '#0A84FF';
        onPress = () => {
          hapticSelection();
          sys.toggleTorch();
        };
        break;
      case 'auto-brightness':
        icon = 'sunny-outline';
        label = 'Auto-Bright';
        active = sys.state.autoBrightness;
        activeIconColor = '#FF9F0A';
        onPress = () => {
          hapticSelection();
          sys.toggleAutoBrightness();
        };
        break;
      case 'location':
        icon = 'location';
        label = 'Location';
        active = sys.state.locationEnabled;
        activeIconColor = '#0A84FF';
        onPress = () => {
          hapticLight();
          sys.openLocationSettings();
        };
        break;
      case 'power-save':
        icon = 'battery-charging-outline';
        label = 'Power Save';
        active = sys.state.powerSaveMode;
        activeIconColor = '#FF9F0A';
        onPress = () => {
          hapticLight();
          sys.openPowerSaveSettings();
        };
        break;
      case 'hotspot':
        icon = 'wifi-outline';
        label = 'Hotspot';
        onPress = () => {
          hapticLight();
          sys.openHotspotSettings();
        };
        break;
      case 'nfc':
        icon = 'card-outline';
        label = 'NFC';
        active = sys.state.nfcEnabled;
        activeIconColor = '#0A84FF';
        onPress = () => {
          hapticLight();
          sys.openNfcSettings();
        };
        break;
      case 'screen-timeout':
        icon = 'hourglass-outline';
        label = formatTimeoutLabel(sys.state.screenTimeoutMs);
        onPress = () => {
          hapticSelection();
          sys.cycleScreenTimeout();
        };
        break;
      case 'dark-mode':
        icon = 'contrast';
        label = 'Dark Mode';
        active = sys.state.darkModeEnabled;
        activeIconColor = '#5E5CE6';
        onPress = () => {
          hapticLight();
          sys.openDisplaySettings();
        };
        break;
      case 'smart-view':
        icon = 'tv-outline';
        label = 'Smart View';
        onPress = () => {
          hapticLight();
          sys.openCastSettings();
        };
        break;
      case 'timer':
        icon = 'timer-outline';
        label = 'Timer';
        onPress = () => {
          hapticLight();
          onClose();
          sys.openTimer();
        };
        break;
      case 'alarms':
        icon = 'alarm-outline';
        label = 'Alarms';
        onPress = () => {
          hapticLight();
          onClose();
          sys.openAlarms();
        };
        break;
      case 'calculator':
        icon = 'calculator-outline';
        label = 'Calculator';
        onPress = () => {
          hapticLight();
          onClose();
          sys.openCalculator();
        };
        break;
      case 'camera':
        icon = 'camera';
        label = 'Camera';
        onPress = () => {
          hapticLight();
          onClose();
          sys.openCamera();
        };
        break;
      case 'screen-record':
        icon = 'videocam-outline';
        label = 'Screen Rec';
        onPress = () => {
          hapticLight();
          onClose();
          WidgetsBridge.openScreenRecorder();
        };
        break;
      case 'voice-recorder':
        icon = 'mic-outline';
        label = 'Voice Memo';
        onPress = () => {
          hapticLight();
          onClose();
          WidgetsBridge.openVoiceRecorder();
        };
        break;
      case 'settings':
        icon = 'settings-outline';
        label = 'Settings';
        onPress = () => {
          hapticLight();
          onClose();
          sys.openSystemSettings();
        };
        break;
    }

    return { icon, label, active, activeIconColor, onPress };
  };

  const volumeIcon: keyof typeof Ionicons.glyphMap =
    sys.state.volume <= 0.02
      ? 'volume-mute'
      : sys.state.volume < 0.5
        ? 'volume-low'
        : 'volume-high';

  const ringerIcon: keyof typeof Ionicons.glyphMap =
    sys.state.ringerMode === 'silent'
      ? 'notifications-off'
      : sys.state.ringerMode === 'vibrate'
        ? 'phone-portrait'
        : 'notifications';

  const tabletAlignItems =
    layout.panelAlign === 'left'
      ? 'flex-start'
      : layout.panelAlign === 'center'
        ? 'center'
        : 'flex-end';

  if (!mounted) return null;

  return (
    <Animated.View
      style={[styles.overlayRoot, backdropAnimStyle]}
      pointerEvents={visible ? 'auto' : 'none'}
      renderToHardwareTextureAndroid
    >
      <BlurTargetView ref={controlPanelBlurRef} style={styles.flexOne}>
        <BlurView
          blurTarget={blurTarget}
          blurMethod="dimezisBlurViewSdk31Plus"
          intensity={38}
          blurReductionFactor={2}
          tint="default"
          style={StyleSheet.absoluteFill}
        />
        <View
          style={[
            styles.backdrop,
            isTablet && { alignItems: tabletAlignItems },
          ]}
        >
          {/* Full-screen backdrop tap target behind the panel (especially for tablet empty margins) */}
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={handleEmptyAreaTap}
          />
          <Animated.View
            style={[
              styles.container,
              isTablet && {
                width: effectivePanelWidth,
                paddingRight: SPACING.xl,
                paddingLeft: SPACING.md,
              },
              sheetAnimStyle,
              {
                paddingTop: insets.top + SPACING.md,
                paddingBottom: Math.max(insets.bottom, SPACING.lg),
              },
            ]}
          >
              {/* Top Status Row with '+' Edit Mode toggle */}
              <Animated.View style={[styles.statusRow, statusAnimStyle]}>
                <View style={styles.statusLeft}>
                  <Pressable
                    onPress={() => {
                      hapticLight();
                      setEditMode((v) => {
                        if (v) setAddCatalogOpen(false);
                        return !v;
                      });
                    }}
                    hitSlop={10}
                  >
                    <LiquidGlassSurface
                      variant="pill"
                      borderRadius={RADII.pill}
                      blurEnabled={false}
                      contentStyle={[
                        styles.closeBtn,
                        editMode && styles.activeWhiteFill,
                      ]}
                    >
                      <Ionicons
                        name={editMode ? 'checkmark' : 'add'}
                        size={19}
                        color={editMode ? '#1C1C1E' : COLORS.textPrimary}
                      />
                    </LiquidGlassSurface>
                  </Pressable>

                  {editMode ? (
                    <Pressable onPress={handleResetLayout} hitSlop={8}>
                      <LiquidGlassSurface
                        variant="pill"
                        borderRadius={RADII.pill}
                        blurEnabled={false}
                        contentStyle={styles.resetPill}
                      >
                        <Text style={styles.resetPillText}>Reset</Text>
                      </LiquidGlassSurface>
                    </Pressable>
                  ) : (
                    <>
                      <Ionicons
                        name={sys.state.wifiConnected ? 'wifi' : 'cellular'}
                        size={15}
                        color={COLORS.textPrimary}
                      />
                      <Text style={styles.statusText}>
                        {sys.state.airplaneMode
                          ? 'Airplane'
                          : sys.state.wifiConnected
                            ? 'Wi-Fi'
                            : sys.state.cellularConnected
                              ? 'Mobile Data'
                              : 'Offline'}
                      </Text>
                    </>
                  )}
                </View>

                <View style={styles.statusRight}>
                  {sys.state.batteryPercent >= 0 && !editMode && (
                    <View style={styles.batteryBadge}>
                      <Text style={styles.statusText}>
                        {sys.state.batteryPercent}%
                      </Text>
                      <Ionicons
                        name={
                          sys.state.isCharging
                            ? 'battery-charging'
                            : 'battery-half'
                        }
                        size={18}
                        color={
                          sys.state.isCharging
                            ? COLORS.accentGreen
                            : COLORS.textPrimary
                        }
                      />
                    </View>
                  )}
                  <Pressable onPress={onClose} hitSlop={10}>
                    <LiquidGlassSurface
                      variant="pill"
                      borderRadius={RADII.pill}
                      blurEnabled={false}
                      contentStyle={styles.closeBtn}
                    >
                      <Ionicons
                        name="close"
                        size={18}
                        color={COLORS.textPrimary}
                      />
                    </LiquidGlassSurface>
                  </Pressable>
                </View>
              </Animated.View>

              {/* Edit Mode Helper & Precision Move / Tablet Width Controls */}
              {editMode && (
                <LiquidGlassSurface
                  variant="clear"
                  borderRadius={20}
                  blurEnabled={false}
                  contentStyle={styles.editBanner}
                >
                  {selectedTileId ? (
                    <View style={styles.selectedBarRow}>
                      <Text style={styles.selectedTileName} numberOfLines={1}>
                        {getTileMeta(selectedTileId).label}
                      </Text>
                      <View style={styles.nudgeGroup}>
                        <Pressable
                          onPress={() => handleNudgeSelected(-1)}
                          style={styles.miniChip}
                        >
                          <Ionicons name="chevron-back" size={14} color="#FFF" />
                        </Pressable>
                        <Pressable
                          onPress={() => handleNudgeSelected(1)}
                          style={styles.miniChip}
                        >
                          <Ionicons
                            name="chevron-forward"
                            size={14}
                            color="#FFF"
                          />
                        </Pressable>
                        <Pressable
                          onPress={() => handleToggleSpan(selectedTileId)}
                          style={styles.miniChip}
                        >
                          <Text style={styles.miniChipText}>Width</Text>
                        </Pressable>
                      </View>
                    </View>
                  ) : (
                    <Text style={styles.editHint}>
                      Drag any tile over another to swap live · Tap a tile to move or resize
                    </Text>
                  )}

                  {isTablet && (
                    <View style={styles.tabletToolsRow}>
                      <View style={styles.alignGroup}>
                        {(['left', 'center', 'right'] as PanelHorizontalAlign[]).map(
                          (pos) => (
                            <Pressable
                              key={pos}
                              onPress={() => handleSetAlign(pos)}
                              style={[
                                styles.miniChip,
                                layout.panelAlign === pos &&
                                  styles.miniChipActive,
                              ]}
                            >
                              <Text style={styles.miniChipText}>
                                {pos[0].toUpperCase() + pos.slice(1)}
                              </Text>
                            </Pressable>
                          )
                        )}
                      </View>

                      <View style={styles.widthGroup}>
                        <Pressable
                          onPress={() => handleAdjustPanelWidth(-24)}
                          style={styles.miniChip}
                        >
                          <Ionicons name="remove" size={14} color="#FFF" />
                        </Pressable>
                        <Text style={styles.widthReadout}>
                          {Math.round(layout.panelWidth)}px
                        </Text>
                        <Pressable
                          onPress={() => handleAdjustPanelWidth(24)}
                          style={styles.miniChip}
                        >
                          <Ionicons name="add" size={14} color="#FFF" />
                        </Pressable>
                      </View>
                    </View>
                  )}
                </LiquidGlassSurface>
              )}

              {/* Multi-Page Vertical Control Centre (Page 0: Main, Page 1: Now Playing, Page 2: Connectivity) */}
              <View
                style={styles.pagerWrap}
                onLayout={(e: LayoutChangeEvent) => {
                  const h = Math.floor(e.nativeEvent.layout.height);
                  if (h > 0 && Math.abs(h - pagerHeight) > 2) {
                    setPagerHeight(h);
                  }
                }}
              >
                <Animated.ScrollView
                  ref={verticalPagerRef}
                  pagingEnabled={!editMode}
                  nestedScrollEnabled
                  decelerationRate="fast"
                  scrollEventThrottle={16}
                  showsVerticalScrollIndicator={false}
                  scrollEnabled={!editMode || addCatalogOpen}
                  onScroll={verticalScrollHandler}
                  style={styles.flexOne}
                >
                  {/* PAGE 0: Favorites / Main Controls */}
                  <Animated.View
                    style={[
                      styles.sectionPage,
                      pagerHeight > 0 && { minHeight: pagerHeight },
                      !editMode && page0AnimStyle,
                    ]}
                    renderToHardwareTextureAndroid
                  >
                    <Pressable
                      style={StyleSheet.absoluteFill}
                      onPress={handleEmptyAreaTap}
                    />
                    <View style={styles.scrollContent}>
                {/* Row 1: Connectivity Cluster + Active Media Card */}
                {!addCatalogOpen && (
                  <>
                    <Animated.View style={[styles.row, row1AnimStyle]}>
                      <View
                        style={styles.squareCardPressable}
                        onStartShouldSetResponder={() => true}
                      >
                      <LiquidGlassSurface
                        variant="control"
                        borderRadius={RADII.widget}
                        blurEnabled={false}
                        style={styles.squareCard}
                        contentStyle={styles.connectivityGrid}
                      >
                        <View style={styles.connRow}>
                          <Pressable
                            onPress={() => {
                              hapticLight();
                              sys.openAirplaneModeSettings();
                            }}
                            style={[
                              styles.connCircle,
                              sys.state.airplaneMode && styles.connCircleOrange,
                            ]}
                          >
                            <Ionicons name="airplane" size={21} color="#FFFFFF" />
                          </Pressable>

                          <Pressable
                            onPress={() => {
                              hapticLight();
                              sys.openInternetPanel();
                            }}
                            style={[
                              styles.connCircle,
                              sys.state.cellularConnected &&
                                styles.connCircleGreen,
                            ]}
                          >
                            <Ionicons name="cellular" size={20} color="#FFFFFF" />
                          </Pressable>
                        </View>

                        <View style={styles.connRow}>
                          <Pressable
                            onPress={() => {
                              hapticLight();
                              sys.openInternetPanel();
                            }}
                            style={[
                              styles.connCircle,
                              (sys.state.wifiEnabled ||
                                sys.state.wifiConnected) &&
                                styles.connCircleBlue,
                            ]}
                          >
                            <Ionicons name="wifi" size={21} color="#FFFFFF" />
                          </Pressable>

                          <Pressable
                            onPress={() => {
                              hapticLight();
                              sys.openBluetoothSettings();
                            }}
                            style={[
                              styles.connCircle,
                              sys.state.bluetoothEnabled &&
                                styles.connCircleBlue,
                            ]}
                          >
                            <Ionicons name="bluetooth" size={21} color="#FFFFFF" />
                          </Pressable>
                        </View>
                      </LiquidGlassSurface>
                      </View>

                      <Pressable
                        style={styles.squareCardPressable}
                        onPress={() => {
                          if (editMode) return;
                          hapticLight();
                          setMediaExpanded(true);
                        }}
                      >
                        <LiquidGlassSurface
                          variant="control"
                          borderRadius={RADII.widget}
                          blurEnabled={false}
                          style={styles.squareCard}
                          contentStyle={styles.mediaCardContent}
                        >
                          <View style={styles.mediaTop}>
                            {media?.artworkUri ? (
                              <View style={styles.mediaArtFrame}>
                                <Image
                                  source={{ uri: media.artworkUri }}
                                  style={styles.mediaArt}
                                  resizeMode="cover"
                                />
                              </View>
                            ) : (
                              <View style={styles.mediaArtPlaceholder}>
                                <Ionicons
                                  name="musical-notes"
                                  size={22}
                                  color={COLORS.textSecondary}
                                />
                              </View>
                            )}
                            <Ionicons
                              name="radio-outline"
                              size={18}
                              color={COLORS.textSecondary}
                            />
                          </View>

                          <View>
                            <Text style={styles.mediaTitle} numberOfLines={1}>
                              {media?.title || 'Not Playing'}
                            </Text>
                            <Text style={styles.mediaArtist} numberOfLines={1}>
                              {media?.artist || 'Start audio in any app'}
                            </Text>
                          </View>

                          <View style={styles.mediaControls}>
                            <Pressable
                              onPress={(e) => {
                                e.stopPropagation();
                                hapticLight();
                                previousTrack();
                              }}
                              hitSlop={8}
                            >
                              <Ionicons
                                name="play-back"
                                size={22}
                                color={COLORS.textPrimary}
                              />
                            </Pressable>
                            <Pressable
                              onPress={(e) => {
                                e.stopPropagation();
                                hapticSelection();
                                playPause();
                              }}
                              hitSlop={8}
                            >
                              <Ionicons
                                name={media?.isPlaying ? 'pause' : 'play'}
                                size={26}
                                color={COLORS.textPrimary}
                              />
                            </Pressable>
                            <Pressable
                              onPress={(e) => {
                                e.stopPropagation();
                                hapticLight();
                                nextTrack();
                              }}
                              hitSlop={8}
                            >
                              <Ionicons
                                name="play-forward"
                                size={22}
                                color={COLORS.textPrimary}
                              />
                            </Pressable>
                          </View>
                        </LiquidGlassSurface>
                      </Pressable>
                    </Animated.View>

                    {/* Row 2: Left Toggles + Right Vertical Brightness & Volume Sliders */}
                    <Animated.View style={[styles.row, row2AnimStyle]}>
                      <View style={styles.leftColumn}>
                        <View style={styles.twoCirclesRow}>
                          <Pressable
                            onPress={() => {
                              hapticSelection();
                              sys.toggleRotationLock();
                            }}
                          >
                            <LiquidGlassSurface
                              variant="control"
                              borderRadius={RADII.pill}
                              blurEnabled={false}
                              style={[
                                styles.roundControl,
                                { width: unitWidth, height: unitWidth },
                              ]}
                              contentStyle={[
                                styles.roundControlInner,
                                sys.state.rotationLocked &&
                                  styles.activeWhiteFill,
                              ]}
                            >
                              <Ionicons
                                name="lock-closed"
                                size={24}
                                color={
                                  sys.state.rotationLocked
                                    ? '#FF3B30'
                                    : COLORS.textPrimary
                                }
                              />
                            </LiquidGlassSurface>
                          </Pressable>

                          <Pressable
                            onPress={() => {
                              hapticSelection();
                              sys.cycleRingerMode();
                            }}
                          >
                            <LiquidGlassSurface
                              variant="control"
                              borderRadius={RADII.pill}
                              blurEnabled={false}
                              style={[
                                styles.roundControl,
                                { width: unitWidth, height: unitWidth },
                              ]}
                              contentStyle={[
                                styles.roundControlInner,
                                sys.state.ringerMode !== 'normal' &&
                                  styles.activeWhiteFill,
                              ]}
                            >
                              <Ionicons
                                name={ringerIcon}
                                size={24}
                                color={
                                  sys.state.ringerMode === 'silent'
                                    ? '#FF3B30'
                                    : sys.state.ringerMode === 'vibrate'
                                      ? '#0A84FF'
                                      : COLORS.textPrimary
                                }
                              />
                            </LiquidGlassSurface>
                          </Pressable>
                        </View>

                        <Pressable
                          onPress={() => {
                            hapticSelection();
                            sys.toggleDnd();
                          }}
                        >
                          <LiquidGlassSurface
                            variant="control"
                            borderRadius={RADII.pill}
                            blurEnabled={false}
                            style={styles.focusPill}
                            contentStyle={[
                              styles.focusPillInner,
                              sys.state.dndEnabled && styles.activeWhiteFill,
                            ]}
                          >
                            <View
                              style={[
                                styles.focusIconCircle,
                                sys.state.dndEnabled && {
                                  backgroundColor: '#5E5CE6',
                                },
                              ]}
                            >
                              <Ionicons name="moon" size={18} color="#FFFFFF" />
                            </View>
                            <Text
                              style={[
                                styles.focusLabel,
                                sys.state.dndEnabled && { color: '#1C1C1E' },
                              ]}
                            >
                              {sys.state.dndEnabled ? 'Do Not Disturb' : 'Focus'}
                            </Text>
                          </LiquidGlassSurface>
                        </Pressable>
                      </View>

                      <View style={styles.slidersRow}>
                        <GlassVerticalSlider
                          value={sys.state.brightness}
                          iconName="sunny"
                          iconColor="#FF9F0A"
                          width={unitWidth}
                          onChange={sys.setBrightness}
                        />
                        <GlassVerticalSlider
                          value={sys.state.volume}
                          iconName={volumeIcon}
                          iconColor="#0A84FF"
                          width={unitWidth}
                          onChange={sys.setVolume}
                        />
                      </View>
                    </Animated.View>

                    {/* Editable / Draggable / Resizable Quick Controls Grid */}
                    <Animated.View style={[styles.tilesSection, row3AnimStyle]}>
                      {tileRows.map((rowTiles: ControlTileConfig[], rowIdx) => (
                        <View
                          key={`cc-row-${rowIdx}`}
                          style={[styles.quickActionsRow, { gap: columnGap }]}
                        >
                          {rowTiles.map((tile) => {
                            const meta = getTileMeta(tile.id);
                            return (
                              <EditableControlTile
                                key={tile.id}
                                label={meta.label}
                                icon={meta.icon}
                                span={tile.span}
                                unitWidth={unitWidth}
                                columnGap={columnGap}
                                active={meta.active}
                                activeIconColor={meta.activeIconColor}
                                editMode={editMode}
                                selected={selectedTileId === tile.id}
                                onMeasure={(frame) => {
                                  tileFramesRef.current[tile.id] = frame;
                                }}
                                onPress={meta.onPress}
                                onSelect={() => setSelectedTileId(tile.id)}
                                onRemove={() => handleRemoveTile(tile.id)}
                                onToggleSpan={() => handleToggleSpan(tile.id)}
                                onDragMove={(absX, absY) =>
                                  handleLiveDragMove(tile.id, absX, absY)
                                }
                              />
                            );
                          })}
                        </View>
                      ))}
                    </Animated.View>

                    {/* Edit Mode: '+ Add a Control' pill */}
                    {editMode && availableToAdd.length > 0 && (
                      <Pressable
                        onPress={() => {
                          hapticLight();
                          setAddCatalogOpen(true);
                        }}
                        style={styles.addControlWrap}
                      >
                        <LiquidGlassSurface
                          variant="pill"
                          borderRadius={RADII.pill}
                          blurEnabled={false}
                          contentStyle={styles.addControlPill}
                        >
                          <Ionicons
                            name="add-circle-outline"
                            size={18}
                            color={COLORS.textPrimary}
                          />
                          <Text style={styles.addControlText}>
                            Add a Control ({availableToAdd.length})
                          </Text>
                        </LiquidGlassSurface>
                      </Pressable>
                    )}
                  </>
                )}

                {/* Catalog Picker when '+ Add a Control' is open */}
                {addCatalogOpen && (
                  <LiquidGlassSurface
                    variant="clear"
                    borderRadius={RADII.card}
                    blurEnabled={false}
                    contentStyle={styles.customiseCard}
                  >
                    <View style={styles.catalogHeader}>
                      <Text style={styles.customiseTitle}>Add Controls</Text>
                      <Pressable
                        onPress={() => setAddCatalogOpen(false)}
                        hitSlop={10}
                      >
                        <Text style={styles.doneLink}>Done</Text>
                      </Pressable>
                    </View>

                    {availableToAdd.length === 0 ? (
                      <Text style={styles.customiseSubtitle}>
                        All available controls are already on your panel.
                      </Text>
                    ) : (
                      availableToAdd.map((item) => (
                        <Pressable
                          key={item.id}
                          style={styles.customiseRow}
                          onPress={() => handleAddTile(item.id)}
                        >
                          <View style={styles.customiseMeta}>
                            <Text style={styles.customiseRowLabel}>
                              {item.label}
                            </Text>
                            <Text style={styles.customiseRowSub}>
                              {item.subtitle}
                            </Text>
                          </View>
                          <Ionicons
                            name="add-circle"
                            size={24}
                            color={COLORS.accentGreen}
                          />
                        </Pressable>
                      ))
                    )}
                  </LiquidGlassSurface>
                )}
                    </View>
                  </Animated.View>

                  {/* PAGE 1: Dedicated Full-Page Now Playing */}
                  {!editMode && pagerHeight > 0 && (
                    <Animated.View
                      style={[
                        styles.sectionPage,
                        { height: pagerHeight },
                        page1AnimStyle,
                      ]}
                      renderToHardwareTextureAndroid
                    >
                      <Pressable
                        style={StyleSheet.absoluteFill}
                        onPress={handleEmptyAreaTap}
                      />
                      <ControlCentreMediaPage
                        media={media}
                        volume={sys.state.volume}
                        audioOutputName={sys.state.audioOutputName}
                        audioOutputType={sys.state.audioOutputType}
                        isActive={visible && activeSection === 1}
                        onPlayPause={playPause}
                        onNext={nextTrack}
                        onPrevious={previousTrack}
                        onSeek={(ms) => NotificationsBridge.mediaSeekTo(ms)}
                        onCustomAction={triggerCustomAction}
                        onChangeVolume={sys.setVolume}
                        onOpenAudioOutput={sys.openBluetoothSettings}
                        onClosePanel={onClose}
                      />
                    </Animated.View>
                  )}

                  {/* PAGE 2: Dedicated Full-Page Connectivity */}
                  {!editMode && pagerHeight > 0 && (
                    <Animated.View
                      style={[
                        styles.sectionPage,
                        { height: pagerHeight },
                        page2AnimStyle,
                      ]}
                      renderToHardwareTextureAndroid
                    >
                      <Pressable
                        style={StyleSheet.absoluteFill}
                        onPress={handleEmptyAreaTap}
                      />
                      <ControlCentreConnectivityPage
                        state={sys.state}
                        onAirplane={sys.openAirplaneModeSettings}
                        onInternet={sys.openInternetPanel}
                        onBluetooth={sys.openBluetoothSettings}
                        onHotspot={sys.openHotspotSettings}
                        onLocation={sys.openLocationSettings}
                        onNfc={sys.openNfcSettings}
                        onCast={sys.openCastSettings}
                        onSettings={() => {
                          onClose();
                          sys.openSystemSettings();
                        }}
                      />
                    </Animated.View>
                  )}
                </Animated.ScrollView>

                {/* Signature iOS Right-Edge Vertical Section Rail */}
                {!editMode && (
                  <View style={styles.sectionRail} pointerEvents="box-none">
                    {(
                      [
                        { idx: 0, icon: 'grid' as const, label: 'Controls' },
                        {
                          idx: 1,
                          icon: 'musical-notes' as const,
                          label: 'Now Playing',
                        },
                        {
                          idx: 2,
                          icon: 'radio' as const,
                          label: 'Connectivity',
                        },
                      ]
                    ).map((item) => {
                      const isCurrent = activeSection === item.idx;
                      return (
                        <Pressable
                          key={item.label}
                          onPress={() => jumpToSection(item.idx)}
                          hitSlop={10}
                          style={[
                            styles.railItem,
                            isCurrent && styles.railItemActive,
                          ]}
                          accessibilityLabel={item.label}
                        >
                          <Ionicons
                            name={item.icon}
                            size={15}
                            color={
                              isCurrent
                                ? '#FFFFFF'
                                : 'rgba(255, 255, 255, 0.42)'
                            }
                          />
                        </Pressable>
                      );
                    })}
                  </View>
                )}
              </View>
            </Animated.View>
          </View>
      </BlurTargetView>

      <ExpandedMediaPopup
        visible={mediaExpanded}
        media={media}
        volume={sys.state.volume}
        audioOutputName={sys.state.audioOutputName}
        audioOutputType={sys.state.audioOutputType}
        panelAlign={layout.panelAlign}
        blurTarget={controlPanelBlurRef}
        onPlayPause={playPause}
        onNext={nextTrack}
        onPrevious={previousTrack}
        onSeek={(ms) => NotificationsBridge.mediaSeekTo(ms)}
        onCustomAction={triggerCustomAction}
        onChangeVolume={sys.setVolume}
        onOpenAudioOutput={sys.openBluetoothSettings}
        onClose={() => setMediaExpanded(false)}
      />
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  flexOne: {
    flex: 1,
  },
  overlayRoot: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 100,
    elevation: 24,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 12, 24, 0.24)',
  },
  container: {
    flex: 1,
    width: '100%',
    paddingHorizontal: SPACING.lg,
    gap: 12,
  },
  pagerWrap: {
    flex: 1,
    position: 'relative',
  },
  sectionPage: {
    width: '100%',
    paddingRight: 22,
  },
  sectionRail: {
    position: 'absolute',
    right: -6,
    top: '34%',
    gap: 14,
    alignItems: 'center',
    zIndex: 40,
  },
  railItem: {
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  railItemActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
  },
  scrollContent: {
    gap: 14,
    paddingBottom: 20,
  },
  statusRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  statusLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statusRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  batteryBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusText: {
    color: COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '600',
  },
  closeBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetPill: {
    paddingHorizontal: 12,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  resetPillText: {
    color: COLORS.textPrimary,
    fontSize: 12,
    fontWeight: '600',
  },
  editBanner: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    gap: 10,
  },
  editHint: {
    color: COLORS.textSecondary,
    fontSize: 12,
    textAlign: 'center',
  },
  selectedBarRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  selectedTileName: {
    color: COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '700',
    flex: 1,
  },
  nudgeGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  tabletToolsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  alignGroup: {
    flexDirection: 'row',
    gap: 6,
  },
  widthGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  miniChip: {
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  miniChipActive: {
    backgroundColor: '#0A84FF',
  },
  miniChipText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '600',
  },
  widthReadout: {
    color: COLORS.textPrimary,
    fontSize: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
  },
  row: {
    flexDirection: 'row',
    gap: 14,
  },
  squareCardPressable: {
    flex: 1,
    height: 166,
  },
  squareCard: {
    flex: 1,
    height: 166,
  },
  connectivityGrid: {
    flex: 1,
    padding: 14,
    justifyContent: 'space-between',
  },
  connRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  connCircle: {
    width: 54,
    height: 54,
    borderRadius: 27,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  connCircleBlue: {
    backgroundColor: '#0A84FF',
  },
  connCircleGreen: {
    backgroundColor: '#30D158',
  },
  connCircleOrange: {
    backgroundColor: '#FF9F0A',
  },
  mediaCardContent: {
    flex: 1,
    padding: 15,
    justifyContent: 'space-between',
  },
  mediaTop: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  mediaArtFrame: {
    width: 50,
    height: 50,
    borderRadius: 12,
    overflow: 'hidden',
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  mediaArt: {
    width: '100%',
    height: '100%',
  },
  mediaArtPlaceholder: {
    width: 48,
    height: 48,
    borderRadius: 12,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mediaTitle: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '700',
  },
  mediaArtist: {
    color: COLORS.textSecondary,
    fontSize: 12,
    marginTop: 2,
  },
  mediaControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    marginTop: 4,
  },
  leftColumn: {
    flex: 1,
    justifyContent: 'space-between',
    height: 166,
  },
  twoCirclesRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  roundControl: {
    width: 68,
    height: 68,
  },
  roundControlInner: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeWhiteFill: {
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
  },
  focusPill: {
    height: 74,
  },
  focusPillInner: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
  },
  focusIconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  focusLabel: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '600',
    flexShrink: 1,
  },
  slidersRow: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  tilesSection: {
    gap: 14,
  },
  quickActionsRow: {
    flexDirection: 'row',
    justifyContent: 'flex-start',
  },
  addControlWrap: {
    alignItems: 'center',
    marginTop: 4,
  },
  addControlPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 18,
    paddingVertical: 11,
  },
  addControlText: {
    color: COLORS.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  customiseCard: {
    padding: 18,
    gap: 6,
  },
  catalogHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  doneLink: {
    color: '#0A84FF',
    fontSize: 15,
    fontWeight: '700',
  },
  customiseTitle: {
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  customiseSubtitle: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginBottom: 8,
  },
  customiseRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 11,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.16)',
  },
  customiseMeta: {
    flex: 1,
    paddingRight: 12,
  },
  customiseRowLabel: {
    fontSize: 15,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  customiseRowSub: {
    fontSize: 12,
    color: COLORS.textMuted,
    marginTop: 1,
  },
});
