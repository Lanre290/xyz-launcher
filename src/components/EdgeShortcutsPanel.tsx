import React, { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, LiquidGlassSurface, RADII } from '../design-system';
import { InstalledApp } from '../native/launcherBridge';
import { EdgePanelSide, GestureAction } from '../services/gestureService';
import {
  GLASS_SPRING_SNAPPY,
  hapticLight,
  scaleSpring,
} from '../animations/springs';

export interface EdgeShortcutsPanelProps {
  enabled: boolean;
  side: EdgePanelSide;
  open: boolean;
  favoriteApps: InstalledApp[];
  customIcons?: Record<string, string>;
  onOpenChange: (open: boolean) => void;
  onLaunchApp: (app: InstalledApp) => void;
  onRunAction: (action: GestureAction) => void;
}

const PANEL_WIDTH = 96;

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
    customIcons,
    onOpenChange,
    onLaunchApp,
    onRunAction,
  }) => {
    const [mounted, setMounted] = useState(open);
    const progress = useSharedValue(open ? 1 : 0);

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

    const panelStyle = useAnimatedStyle(() => {
      const sign = side === 'right' ? 1 : -1;
      return {
        opacity: progress.value,
        transform: [
          { translateX: (1 - progress.value) * (PANEL_WIDTH + 24) * sign },
        ],
      };
    }, [side]);

    if (!enabled) return null;

    return (
      <>
        {/* Subtle Edge Handle Pill */}
        {!open && (
          <Pressable
            onPress={() => {
              hapticLight();
              onOpenChange(true);
            }}
            hitSlop={16}
            style={[
              styles.handleTouch,
              side === 'right' ? styles.handleRight : styles.handleLeft,
            ]}
            accessibilityRole="button"
            accessibilityLabel="Open Edge Shortcuts Panel"
          >
            <View style={styles.handlePill} />
          </Pressable>
        )}

        {/* Slide-Out Liquid Glass Panel */}
        {mounted && (
          <View style={styles.overlayRoot} pointerEvents="box-none">
            <Pressable
              style={StyleSheet.absoluteFill}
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
                    return (
                      <Pressable
                        key={app.id}
                        style={styles.appBtn}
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
                            size={20}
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
                        size={17}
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
    top: '36%',
    zIndex: 35,
    paddingVertical: 14,
    paddingHorizontal: 4,
  },
  handleRight: {
    right: 0,
  },
  handleLeft: {
    left: 0,
  },
  handlePill: {
    width: 5,
    height: 68,
    borderRadius: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.42)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.72)',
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
  panelWrap: {
    position: 'absolute',
    width: PANEL_WIDTH,
  },
  panelRight: {
    right: 10,
  },
  panelLeft: {
    left: 10,
  },
  panelContent: {
    paddingVertical: 12,
    paddingHorizontal: 8,
    alignItems: 'center',
    gap: 10,
  },
  section: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
  },
  appBtn: {
    width: 34,
    height: 34,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: 'rgba(255,255,255,0.14)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  appIcon: {
    width: '100%',
    height: '100%',
  },
  divider: {
    width: '72%',
    height: StyleSheet.hairlineWidth,
    backgroundColor: 'rgba(255,255,255,0.28)',
  },
  toolsGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 6,
  },
  toolBtn: {
    width: 36,
    height: 40,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.12)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  toolLabel: {
    fontSize: 9,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
});
