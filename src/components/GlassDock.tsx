import React, { useMemo, useState } from 'react';
import { LayoutChangeEvent, StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { InstalledApp } from '../native/launcherBridge';
import {
  HOME_LAYOUT,
  LiquidGlassSurface,
  RADII,
  SPACING,
} from '../design-system';
import { AppIconTile } from './AppIconTile';
import { IconShapePreset, IconStyleMode } from '../services/layoutService';
import {
  GLASS_SPRING_SNAPPY,
  hapticLight,
  scaleSpring,
} from '../animations/springs';

export interface GlassDockProps {
  apps: InstalledApp[];
  iconStyle: IconStyleMode;
  iconShape?: IconShapePreset;
  maxItems?: number;
  iconSize?: number;
  customIcons?: Record<string, string>;
  badgeCounts?: Record<string, number>;
  editMode?: boolean;
  onReorderDock?: (packageName: string, slotDelta: number) => void;
  onRemoveFromDock?: (app: InstalledApp) => void;
  onLaunchApp: (app: InstalledApp) => void;
  onLongPressApp: (app: InstalledApp) => void;
}

const DraggableDockSlot: React.FC<{
  packageName: string;
  editMode: boolean;
  slotWidth: number;
  onReorder?: (packageName: string, delta: number) => void;
  children: React.ReactNode;
}> = React.memo(({ packageName, editMode, slotWidth, onReorder, children }) => {
  const tx = useSharedValue(0);
  const dragging = useSharedValue(0);

  const triggerPickup = () => {
    hapticLight();
  };

  const pan = useMemo(
    () =>
      Gesture.Pan()
        .enabled(editMode && Boolean(onReorder))
        .minDistance(5)
        .onStart(() => {
          dragging.value = 1;
          runOnJS(triggerPickup)();
        })
        .onUpdate((e) => {
          tx.value = e.translationX;
        })
        .onEnd((e) => {
          const safeSlot = Math.max(slotWidth, 48);
          const delta = Math.round(e.translationX / safeSlot);
          const spring = scaleSpring(GLASS_SPRING_SNAPPY);
          tx.value = withSpring(0, spring);
          dragging.value = 0;
          if (delta !== 0 && onReorder) {
            runOnJS(onReorder)(packageName, delta);
          }
        })
        .onFinalize(() => {
          if (dragging.value === 1) {
            tx.value = withSpring(0, scaleSpring(GLASS_SPRING_SNAPPY));
            dragging.value = 0;
          }
        }),
    [editMode, slotWidth, packageName, onReorder, tx, dragging]
  );

  const animStyle = useAnimatedStyle(() => ({
    transform: [
      { translateX: tx.value },
      { scale: dragging.value ? 1.14 : 1 },
    ],
    zIndex: dragging.value ? 100 : 1,
    elevation: dragging.value ? 12 : 0,
  }));

  return (
    <GestureDetector gesture={pan}>
      <Animated.View style={animStyle}>{children}</Animated.View>
    </GestureDetector>
  );
});

export const GlassDock: React.FC<GlassDockProps> = React.memo(
  ({
    apps,
    iconStyle,
    iconShape = 'squircle',
    maxItems = HOME_LAYOUT.dockMaxItems,
    iconSize = HOME_LAYOUT.dockIconSize,
    customIcons,
    badgeCounts,
    editMode = false,
    onReorderDock,
    onRemoveFromDock,
    onLaunchApp,
    onLongPressApp,
  }) => {
    const [dockWidth, setDockWidth] = useState(320);

    if (apps.length === 0) return null;

    const visibleDockApps = apps.slice(0, maxItems);
    const slotWidth = Math.max(
      48,
      (dockWidth - 20) / Math.max(1, visibleDockApps.length)
    );

    // Slightly scale icons down when 5 or 6 apps share the dock
    const effectiveSize =
      maxItems >= 6
        ? Math.min(iconSize, 46)
        : maxItems === 5
          ? Math.min(iconSize, 52)
          : iconSize;

    const handleLayout = (e: LayoutChangeEvent) => {
      const w = e.nativeEvent.layout.width;
      if (w > 0) setDockWidth(w);
    };

    return (
      <View style={styles.outer} onLayout={handleLayout}>
        <LiquidGlassSurface
          variant="dock"
          borderRadius={RADII.dock}
          refract
          style={styles.dockShadow}
          contentStyle={styles.dockContent}
        >
          {visibleDockApps.map((app, idx) => (
            <DraggableDockSlot
              key={app.id}
              packageName={app.packageName}
              editMode={editMode}
              slotWidth={slotWidth}
              onReorder={onReorderDock}
            >
              <AppIconTile
                app={app}
                size={effectiveSize}
                showLabel={false}
                iconStyle={iconStyle}
                iconShape={iconShape}
                customIconUri={customIcons?.[app.packageName]}
                badgeCount={badgeCounts?.[app.packageName] ?? 0}
                editMode={editMode}
                jigglePhase={idx}
                onRemoveInEdit={onRemoveFromDock}
                onPress={onLaunchApp}
                onLongPress={onLongPressApp}
              />
            </DraggableDockSlot>
          ))}
        </LiquidGlassSurface>
      </View>
    );
  }
);

const styles = StyleSheet.create({
  outer: {
    paddingHorizontal: SPACING.md,
    paddingBottom: SPACING.xs,
    width: '100%',
    maxWidth: 460,
    alignSelf: 'center',
  },
  dockShadow: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.28,
    shadowRadius: 18,
    elevation: 10,
  },
  dockContent: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    paddingVertical: 14,
    paddingHorizontal: 10,
  },
});
