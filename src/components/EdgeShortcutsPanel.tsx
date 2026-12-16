import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Image,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, LiquidGlassSurface, RADII } from '../design-system';
import { InstalledApp } from '../native/launcherBridge';
import { EdgePanelSide, GestureAction } from '../services/gestureService';
import { getIconShapeStyle, IconShapePreset } from '../services/layoutService';
import {
  GLASS_SPRING_SNAPPY,
  hapticLight,
  hapticSelection,
  scaleSpring,
} from '../animations/springs';

const EDGE_HANDLE_Y_KEY = '@projectglass/edge_handle_y_v1';

export interface EdgeShortcutsPanelProps {
  enabled: boolean;
  side: EdgePanelSide;
  open: boolean;
  favoriteApps: InstalledApp[];
  iconShape?: IconShapePreset;
  customIcons?: Record<string, string>;
  onOpenChange: (open: boolean) => void;
  onLaunchApp: (app: InstalledApp) => void;
  onRunAction: (action: GestureAction) => void;
}

const PANEL_WIDTH = 152;
const HANDLE_HEIGHT = 76;

const QUICK_TOOLS: Array<{
  action: GestureAction;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
}> = [
  { action: 'flashlight', label: 'Flash', icon: 'flashlight-outline' },
  { action: 'camera', label: 'Camera', icon: 'camera-outline' },
  { action: 'calculator', label: 'Calc', icon: 'calculator-outline' },
  { action: 'voice-recorder', label: 'Voice', icon: 'mic-outline' },
  { action: 'screenshot', label: 'Shot', icon: 'scan-outline' },
  { action: 'lock-screen', label: 'Lock', icon: 'lock-closed-outline' },
  { action: 'one-handed-settings', label: '1-Hand', icon: 'phone-portrait-outline' },
];

export const EdgeShortcutsPanel: React.FC<EdgeShortcutsPanelProps> = React.memo(
  ({
    enabled,
    side,
    open,
    favoriteApps,
    iconShape = 'squircle',
    customIcons,
    onOpenChange,
    onLaunchApp,
    onRunAction,
  }) => {
    const insets = useSafeAreaInsets();
    const { height: screenHeight } = useWindowDimensions();
    const minY = insets.top + 48;
    const maxY = Math.max(minY + 40, screenHeight - insets.bottom - 140);
    const defaultY = Math.round(screenHeight * 0.36);

    const [mounted, setMounted] = useState(open);
    const progress = useSharedValue(open ? 1 : 0);
    const handleY = useSharedValue(defaultY);
    const dragStartY = useSharedValue(defaultY);
    const draggingHandle = useSharedValue(0);

    // Restore persisted handle vertical position
    useEffect(() => {
      AsyncStorage.getItem(EDGE_HANDLE_Y_KEY)
        .then((raw) => {
          const parsed = raw ? Number(raw) : NaN;
          if (Number.isFinite(parsed)) {
            const clamped = Math.max(minY, Math.min(maxY, parsed));
            handleY.value = clamped;
          }
        })
        .catch(() => {});
    }, [minY, maxY, handleY]);

    const persistHandleY = useCallback((y: number) => {
      AsyncStorage.setItem(EDGE_HANDLE_Y_KEY, String(Math.round(y))).catch(
        () => {}
      );
    }, []);

    const openPanelFromGesture = useCallback(() => {
      hapticLight();
      onOpenChange(true);
    }, [onOpenChange]);

    const triggerDragHaptic = useCallback(() => {
      hapticSelection();
    }, []);

    useEffect(() => {
      if (open) {
        setMounted(true);
        progress.value = withSpring(1, scaleSpring(GLASS_SPRING_SNAPPY));
      } else {
        progress.value = withTiming(0, { duration: 170 });
        const t = setTimeout(() => setMounted(false), 185);
        return () => clearTimeout(t);
      }
    }, [open, progress]);

    const handleGesture = useMemo(() => {
      const pan = Gesture.Pan()
        .minDistance(6)
        .onStart(() => {
          dragStartY.value = handleY.value;
          draggingHandle.value = 1;
          runOnJS(triggerDragHaptic)();
        })
        .onUpdate((e) => {
          const next = Math.max(
            minY,
            Math.min(maxY, dragStartY.value + e.translationY)
          );
          handleY.value = next;
        })
        .onEnd((e) => {
          draggingHandle.value = 0;
          const inward =
            side === 'right' ? -e.translationX : e.translationX;
          if (inward > 34 && Math.abs(e.translationX) > Math.abs(e.translationY)) {
            // Inward flick opens the Edge Panel directly
            handleY.value = withSpring(
              dragStartY.value,
              scaleSpring(GLASS_SPRING_SNAPPY)
            );
            runOnJS(openPanelFromGesture)();
          } else {
            runOnJS(persistHandleY)(handleY.value);
          }
        })
        .onFinalize(() => {
          draggingHandle.value = 0;
        });

      const tap = Gesture.Tap().onEnd(() => {
        runOnJS(openPanelFromGesture)();
      });

      return Gesture.Exclusive(pan, tap);
    }, [
      side,
      minY,
      maxY,
      handleY,
      dragStartY,
      draggingHandle,
      triggerDragHaptic,
      openPanelFromGesture,
      persistHandleY,
    ]);

    const handleAnimStyle = useAnimatedStyle(() => ({
      top: handleY.value,
      transform: [{ scale: draggingHandle.value ? 1.18 : 1 }],
    }));

    const panelStyle = useAnimatedStyle(() => {
      const sign = side === 'right' ? 1 : -1;
      return {
        opacity: progress.value,
        transform: [
          { translateX: (1 - progress.value) * (PANEL_WIDTH + 28) * sign },
        ],
      };
    }, [side]);

    if (!enabled) return null;

    return (
      <>
        {/* Draggable Edge Handle Pill (drag up/down to reposition, tap or swipe inward to open) */}
        {!open && (
          <GestureDetector gesture={handleGesture}>
            <Animated.View
              style={[
                styles.handleTouch,
                side === 'right' ? styles.handleRight : styles.handleLeft,
                handleAnimStyle,
              ]}
              accessibilityRole="button"
              accessibilityLabel="Edge Shortcuts Handle"
            >
              <View style={styles.handlePill} />
            </Animated.View>
          </GestureDetector>
        )}

        {/* Slide-Out Liquid Glass Panel */}
        {mounted && (
          <View style={styles.overlayRoot} pointerEvents="box-none">
            <Pressable
              style={styles.dismissBackdrop}
              onPress={() => {
                hapticLight();
                onOpenChange(false);
              }}
            />

            <Animated.View
              style={[
                styles.panelWrap,
                side === 'right' ? styles.panelRight : styles.panelLeft,
                panelStyle,
              ]}
            >
              <LiquidGlassSurface
                variant="frosted"
                borderRadius={RADII.dock}
                contentStyle={styles.panelContent}
              >
                {/* Favorite / Dock Apps */}
                <View style={styles.section}>
                  {favoriteApps.slice(0, 4).map((app) => {
                    const uri = customIcons?.[app.packageName] || app.iconUri;
                    const shape = getIconShapeStyle(52, iconShape);
                    return (
                      <Pressable
                        key={app.id}
                        style={[styles.appBtn, shape]}
                        onPress={() => {
                          hapticLight();
                          onOpenChange(false);
                          onLaunchApp(app);
                        }}
                      >
                        {uri ? (
                          <Image
                            source={{ uri }}
                            style={styles.appIcon}
                            resizeMode="cover"
                          />
                        ) : (
                          <Ionicons
                            name="apps"
                            size={24}
                            color={COLORS.textPrimary}
                          />
                        )}
                      </Pressable>
                    );
                  })}
                </View>

                <View style={styles.divider} />

                {/* Quick System Tools */}
                <View style={styles.toolsGrid}>
                  {QUICK_TOOLS.map((tool) => (
                    <Pressable
                      key={tool.action}
                      style={styles.toolBtn}
                      onPress={() => {
                        hapticLight();
                        onOpenChange(false);
                        onRunAction(tool.action);
                      }}
                    >
                      <Ionicons
                        name={tool.icon}
                        size={21}
                        color={COLORS.textPrimary}
                      />
                      <Text style={styles.toolLabel} numberOfLines={1}>
                        {tool.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </LiquidGlassSurface>
            </Animated.View>
          </View>
        )}
      </>
    );
  }
);

const styles = StyleSheet.create({
  handleTouch: {
    position: 'absolute',
    zIndex: 35,
    paddingVertical: 14,
    paddingHorizontal: 8,
  },
  handleRight: {
    right: 0,
  },
  handleLeft: {
    left: 0,
  },
  handlePill: {
    width: 6,
    height: HANDLE_HEIGHT,
    borderRadius: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.48)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.80)',
  },
  overlayRoot: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 75,
    justifyContent: 'center',
  },
  dismissBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.001)',
  },
  panelWrap: {
    position: 'absolute',
    width: PANEL_WIDTH,
  },
  panelRight: {
    right: 12,
  },
  panelLeft: {
    left: 12,
  },
  panelContent: {
    paddingVertical: 16,
    paddingHorizontal: 12,
    alignItems: 'center',
    gap: 12,
  },
  section: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 10,
  },
  appBtn: {
    width: 52,
    height: 52,
    borderRadius: 15,
    overflow: 'hidden',
    backgroundColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  appIcon: {
    width: '100%',
    height: '100%',
  },
  divider: {
    width: '78%',
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255,255,255,0.28)',
  },
  toolsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
  },
  toolBtn: {
    width: 58,
    height: 56,
    borderRadius: 16,
    backgroundColor: 'rgba(255,255,255,0.13)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  toolLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
});
