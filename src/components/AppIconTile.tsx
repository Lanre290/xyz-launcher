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
  hapticMedium,
  ICON_PRESS_SPRING,
  scaleSpring,
} from '../animations/springs';
import {
  getIconShapeStyle,
  IconShapePreset,
  IconStyleMode,
} from '../services/layoutService';

export interface AppIconTileProps {
  app: InstalledApp;
  size?: number;
  showLabel?: boolean;
  iconStyle?: IconStyleMode;
  iconShape?: IconShapePreset;
  customIconUri?: string;
  badgeCount?: number;
  fontFamily?: string;
  editMode?: boolean;
  jigglePhase?: number;
  onRemoveInEdit?: (app: InstalledApp) => void;
  onPress: (app: InstalledApp) => void;
  onLongPress?: (app: InstalledApp) => void;
}

const AnimatedPressable = Animated.createAnimatedComponent(Pressable);

export const AppIconTile: React.FC<AppIconTileProps> = React.memo(
  ({
    app,
    size = HOME_LAYOUT.iconSize,
    showLabel = true,
    iconStyle = 'standard',
    iconShape = 'squircle',
    customIconUri,
    badgeCount = 0,
    fontFamily,
    editMode = false,
    jigglePhase = 0,
    onRemoveInEdit,
    onPress,
    onLongPress,
  }) => {
    const scale = useSharedValue(1);
    const opacity = useSharedValue(1);
    const tilt = useSharedValue(0);

    useEffect(() => {
      if (editMode && getAnimationSpeed() !== 'reduced') {
        const dir = jigglePhase % 2 === 0 ? 1 : -1;
        const dur = 135 + (jigglePhase % 3) * 18;
        tilt.value = withRepeat(
          withSequence(
            withTiming(1.6 * dir, {
              duration: dur,
              easing: Easing.inOut(Easing.ease),
            }),
            withTiming(-1.6 * dir, {
              duration: dur,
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
      opacity: opacity.value,
    }));

    const handlePressIn = useCallback(() => {
      const spring = scaleSpring(ICON_PRESS_SPRING);
      scale.value = withSpring(0.88, spring);
      opacity.value = withSpring(0.86, spring);
    }, [scale, opacity]);

    const handlePressOut = useCallback(() => {
      const spring = scaleSpring(ICON_PRESS_SPRING);
      scale.value = withSpring(1, spring);
      opacity.value = withSpring(1, spring);
    }, [scale, opacity]);

    const handlePress = useCallback(() => {
      if (editMode) return;
      hapticLight();
      onPress(app);
    }, [app, editMode, onPress]);

    const handleLongPress = useCallback(() => {
      if (editMode || !onLongPress) return;
      hapticMedium();
      onLongPress(app);
    }, [app, editMode, onLongPress]);

    const shapeStyle = getIconShapeStyle(size, iconShape);
    const clearInnerSize = Math.round(size * 0.72);
    const clearInnerShape = getIconShapeStyle(clearInnerSize, iconShape);
    const clearOuterRadius =
      iconShape === 'circle'
        ? Math.round(size / 2)
        : iconShape === 'rounded'
          ? Math.round(size * 0.34)
          : iconShape === 'sharp'
            ? Math.round(size * 0.12)
            : Math.round(size * 0.24);
    const effectiveUri = customIconUri || app.iconUri;
    const hasIcon = Boolean(effectiveUri);

    const iconNode = hasIcon ? (
      <Image
        source={{ uri: effectiveUri }}
        style={[
          styles.iconImage,
          iconStyle === 'clear'
            ? {
                width: clearInnerSize,
                height: clearInnerSize,
                opacity: 0.88,
                ...clearInnerShape,
              }
            : {
                width: size,
                height: size,
                opacity: 1,
                ...shapeStyle,
              },
        ]}
        resizeMode="cover"
      />
    ) : (
      <Ionicons name="apps" size={size * 0.45} color={COLORS.textPrimary} />
    );

    const badgeLabel = badgeCount > 99 ? '99+' : String(badgeCount);

    return (
      <AnimatedPressable
        onPressIn={handlePressIn}
        onPressOut={handlePressOut}
        onPress={handlePress}
        onLongPress={handleLongPress}
        delayLongPress={320}
        style={[styles.wrapper, { width: Math.max(66, size + 16) }, animatedStyle]}
        accessibilityRole="button"
        accessibilityLabel={app.label}
      >
        <View style={styles.iconContainer}>
          {iconStyle === 'clear' ? (
            <LiquidGlassSurface
              variant="clear"
              borderRadius={clearOuterRadius}
              blurEnabled={false}
              style={[styles.iconShadow, { width: size, height: size }]}
              contentStyle={styles.clearIconInner}
            >
              {iconNode}
            </LiquidGlassSurface>
          ) : (
            <View
              style={[
                styles.iconShadow,
                { width: size, height: size, ...shapeStyle },
              ]}
            >
              <View
                style={[
                  styles.standardIconFrame,
                  { width: size, height: size, ...shapeStyle },
                ]}
              >
                {iconNode}
              </View>
            </View>
          )}

          {/* Live Notification Badge */}
          {badgeCount > 0 && !editMode && (
            <View style={styles.badgePill} pointerEvents="none">
              <Text style={styles.badgeText}>{badgeLabel}</Text>
            </View>
          )}

          {/* Edit Mode Hide Button */}
          {editMode && onRemoveInEdit && (
            <Pressable
              onPress={() => {
                hapticLight();
                onRemoveInEdit(app);
              }}
              hitSlop={8}
              style={styles.removePill}
              accessibilityLabel={`Hide ${app.label}`}
            >
              <Ionicons name="remove" size={14} color="#0F172A" />
            </Pressable>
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
            {app.label}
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
  standardIconFrame: {
    overflow: 'hidden',
    backgroundColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  clearIconInner: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  iconImage: {
    backgroundColor: 'transparent',
  },
  iconShadow: {
    boxShadow: '0px 4px 10px rgba(0, 0, 0, 0.20)',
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
  removePill: {
    position: 'absolute',
    top: -6,
    left: -6,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(241, 245, 249, 0.92)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.98)',
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 8,
  },
  label: {
    ...TYPOGRAPHY.appLabel,
    marginTop: 6,
    textAlign: 'center',
  },
});
