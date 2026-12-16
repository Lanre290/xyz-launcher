import React, { useCallback, useEffect } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { InstalledApp } from '../native/launcherBridge';
import {
  COLORS,
  HOME_LAYOUT,
  LiquidGlassSurface,
  TYPOGRAPHY,
} from '../design-system';
import {
  getAnimationSpeed,
  hapticLight,
  ICON_PRESS_SPRING,
  scaleSpring,
} from '../animations/springs';
import { getIconShapeStyle, IconShapePreset } from '../services/layoutService';

export interface AppFolderTileProps {
  name: string;
  apps: InstalledApp[];
  size?: number;
  showLabel?: boolean;
  iconShape?: IconShapePreset;
  customIcons?: Record<string, string>;
  badgeCount?: number;
  fontFamily?: string;
  editMode?: boolean;
  jigglePhase?: number;
  onPress: () => void;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export const AppFolderTile: React.FC<AppFolderTileProps> = React.memo(
  ({
    name,
    apps,
    size = HOME_LAYOUT.iconSize,
    showLabel = true,
    iconShape = 'squircle',
    customIcons,
    badgeCount = 0,
    fontFamily,
    editMode = false,
    jigglePhase = 0,
    onPress,
  }) => {
    const scale = useSharedValue(1);
    const tilt = useSharedValue(0);

    useEffect(() => {
      if (editMode && getAnimationSpeed() !== 'reduced') {
        const dir = jigglePhase % 2 === 0 ? 1 : -1;
        tilt.value = withRepeat(
          withSequence(
            withTiming(1.5 * dir, {
              duration: 145,
              easing: Easing.inOut(Easing.ease),
            }),
            withTiming(-1.5 * dir, {
              duration: 145,
              easing: Easing.inOut(Easing.ease),
            })
          ),
          -1,
          true
        );
      } else {
        cancelAnimation(tilt);
        tilt.value = withTiming(0, { duration: 120 });
      }
      return () => cancelAnimation(tilt);
    }, [editMode, jigglePhase, tilt]);

    const animatedStyle = useAnimatedStyle(() => ({
      transform: [{ scale: scale.value }, { rotate: `${tilt.value}deg` }],
    }));

    const handlePressIn = useCallback(() => {
      scale.value = withSpring(0.9, scaleSpring(ICON_PRESS_SPRING));
    }, [scale]);

    const handlePressOut = useCallback(() => {
      scale.value = withSpring(1, scaleSpring(ICON_PRESS_SPRING));
    }, [scale]);

    const handlePress = useCallback(() => {
      if (editMode) return;
      hapticLight();
      onPress();
    }, [editMode, onPress]);

    const radius = Math.round(size * 0.25);
    const miniSize = Math.floor((size - 20) / 2);
    const previewApps = apps.slice(0, 4);
    const topRow = [previewApps[0], previewApps[1]];
    const bottomRow = [previewApps[2], previewApps[3]];

    const renderMini = (app: InstalledApp | undefined, key: string) => {
      if (!app) {
        return <View key={key} style={{ width: miniSize, height: miniSize }} />;
      }
      const uri = customIcons?.[app.packageName] || app.iconUri;
      const miniShape = getIconShapeStyle(miniSize, iconShape);
      return (
        <View
          key={app.id}
          style={[
            styles.miniSlot,
            {
              width: miniSize,
              height: miniSize,
              ...miniShape,
            },
          ]}
        >
          {uri ? (
            <Image
              source={{ uri }}
              style={styles.miniImage}
              resizeMode="cover"
            />
          ) : (
            <Ionicons name="apps" size={12} color={COLORS.textPrimary} />
          )}
        </View>
      );
    };

    const badgeLabel = badgeCount > 99 ? '99+' : String(badgeCount);

    return (
      <AnimatedPressable
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        onPress={handlePress}
        style={[
          styles.wrapper,
          { width: Math.max(66, size + 16) },
          animatedStyle,
        ]}
        accessibilityRole="button"
        accessibilityLabel={`${name} folder`}
      >
        <View style={styles.iconContainer}>
          <LiquidGlassSurface
            variant="frosted"
            borderRadius={radius}
            blurEnabled={false}
            style={[styles.folderShadow, { width: size, height: size }]}
            contentStyle={styles.grid}
          >
            <View style={styles.row}>
              {renderMini(topRow[0], 'tl')}
              {renderMini(topRow[1], 'tr')}
            </View>
            <View style={styles.row}>
              {renderMini(bottomRow[0], 'bl')}
              {renderMini(bottomRow[1], 'br')}
            </View>
          </LiquidGlassSurface>

          {badgeCount > 0 && !editMode && (
            <View style={styles.badgePill} pointerEvents="none">
              <Text style={styles.badgeText}>{badgeLabel}</Text>
            </View>
          )}
        </View>

        {showLabel && (
          <Text
            style={[
              styles.label,
              { maxWidth: Math.max(64, size + 14) },
              fontFamily ? { fontFamily } : null,
            ]}
            numberOfLines={1}
            ellipsizeMode="tail"
          >
            {name}
          </Text>
        )}
      </AnimatedPressable>
    );
  }
);

const styles = StyleSheet.create({
  wrapper: {
    alignItems: 'center',
  },
  iconContainer: {
    position: 'relative',
  },
  folderShadow: {
    boxShadow: '0px 6px 14px rgba(0, 0, 0, 0.22)',
  },
  grid: {
    flex: 1,
    padding: 6,
    justifyContent: 'space-between',
  },
  row: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  miniSlot: {
    overflow: 'hidden',
    backgroundColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  miniImage: {
    width: '100%',
    height: '100%',
  },
  badgePill: {
    position: 'absolute',
    top: -5,
    right: -6,
    minWidth: 20,
    height: 20,
    paddingHorizontal: 5,
    borderRadius: 10,
    backgroundColor: '#EF4444',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 8,
  },
  badgeText: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '700',
    lineHeight: 13,
  },
  label: {
    ...TYPOGRAPHY.appLabel,
    marginTop: 6,
    textAlign: 'center',
  },
});
