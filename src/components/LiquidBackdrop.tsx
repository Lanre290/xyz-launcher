import React from 'react';
import { Image, StyleSheet, useWindowDimensions, View } from 'react-native';
import Animated, {
  Extrapolation,
  SharedValue,
  interpolate,
  useAnimatedStyle,
} from 'react-native-reanimated';
import { Canvas, Fill, Shader } from '@shopify/react-native-skia';
import { LinearGradient } from 'expo-linear-gradient';
import { BackdropMode } from '../services/layoutService';
import {
  backdropModeToPresetIndex,
  WALLPAPER_RUNTIME_EFFECT,
} from '../design-system/liquidGlassShader';

const PARALLAX_RANGE = 24;

export interface LiquidBackdropProps {
  mode: BackdropMode;
  customWallpaperUri?: string | null;
  scrollX?: SharedValue<number>;
  pageCount?: number;
  theme?: 'light' | 'dark';
  dynamicTimeTint?: boolean;
  focusDim?: boolean;
}

function getTimeOfDayTint(): string | null {
  const hour = new Date().getHours();
  if (hour >= 5 && hour < 9) return 'rgba(251, 146, 60, 0.14)'; // Dawn warm glow
  if (hour >= 17 && hour < 20) return 'rgba(168, 85, 247, 0.14)'; // Dusk violet
  if (hour >= 20 || hour < 5) return 'rgba(2, 6, 23, 0.28)'; // Night deep calm
  return null;
}

/**
 * Full-screen wallpaper layer rendered with the exact same SkSL flowing-silk
 * shader used by LiquidGlassSurface's SDF refraction lens — so wallpaper curves
 * align pixel-for-pixel and visibly bend at every glass edge!
 */
export const LiquidBackdrop: React.FC<LiquidBackdropProps> = React.memo(
  ({
    mode,
    customWallpaperUri,
    scrollX,
    pageCount = 2,
    theme,
    dynamicTimeTint,
    focusDim,
  }) => {
    const { width: screenWidth, height: screenHeight } = useWindowDimensions();
    const maxScroll = Math.max(1, (pageCount - 1) * screenWidth);

    const parallaxStyle = useAnimatedStyle(() => {
      if (!scrollX) return {};
      const tx = interpolate(
        scrollX.value,
        [0, maxScroll],
        [PARALLAX_RANGE, -PARALLAX_RANGE],
        Extrapolation.CLAMP
      );
      return {
        transform: [{ translateX: tx }, { scale: 1.08 }],
      };
    }, [maxScroll]);

    if (mode === 'system-wallpaper') {
      return null;
    }

    if (mode === 'custom-photo' && customWallpaperUri) {
      return (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <Animated.View style={[StyleSheet.absoluteFill, parallaxStyle]}>
            <Image
              source={{ uri: customWallpaperUri }}
              style={StyleSheet.absoluteFill}
              resizeMode="cover"
            />
          </Animated.View>
          <LinearGradient
            colors={[
              'rgba(0, 0, 0, 0.16)',
              'rgba(0, 0, 0, 0)',
              'rgba(0, 0, 0, 0.22)',
            ]}
            locations={[0, 0.45, 1]}
            style={StyleSheet.absoluteFill}
          />
        </View>
      );
    }

    const presetIdx = backdropModeToPresetIndex(mode);

    return (
      <View style={StyleSheet.absoluteFill} pointerEvents="none">
        {WALLPAPER_RUNTIME_EFFECT ? (
          <Canvas style={StyleSheet.absoluteFill}>
            <Fill>
              <Shader
                source={WALLPAPER_RUNTIME_EFFECT}
                uniforms={{
                  resolution: [screenWidth, screenHeight],
                  preset: presetIdx,
                  parallaxX: 0,
                }}
              />
            </Fill>
          </Canvas>
        ) : (
          <LinearGradient
            colors={['#0A3954', '#1665A0', '#0D2A72', '#061533']}
            style={StyleSheet.absoluteFill}
          />
        )}
        {theme === 'light' && (
          <View
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: 'rgba(255, 255, 255, 0.14)' },
            ]}
          />
        )}
        {theme === 'dark' && (
          <View
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: 'rgba(2, 6, 18, 0.22)' },
            ]}
          />
        )}
        {dynamicTimeTint && getTimeOfDayTint() && (
          <View
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: getTimeOfDayTint() ?? 'transparent' },
            ]}
          />
        )}
        {focusDim && (
          <View
            style={[
              StyleSheet.absoluteFill,
              { backgroundColor: 'rgba(4, 8, 22, 0.26)' },
            ]}
          />
        )}
      </View>
    );
  }
);
