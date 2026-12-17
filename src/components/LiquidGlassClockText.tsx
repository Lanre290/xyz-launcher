import React, { useMemo } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';
import {
  Canvas,
  Group,
  LinearGradient,
  matchFont,
  Text as SkiaText,
  vec,
} from '@shopify/react-native-skia';
import { LockClockConfig, LockClockFontId } from '../services/lockClockService';

export interface LiquidGlassClockTextProps {
  timeString: string;
  config: LockClockConfig;
  width?: number;
}

function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(255, 255, 255, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha.toFixed(3)})`;
}

function resolveSkiaFontFamily(fontId: LockClockFontId): string {
  switch (fontId) {
    case 'editorial':
      return 'serif';
    case 'mono':
      return 'monospace';
    case 'classic':
      return Platform.OS === 'android' ? 'sans-serif-light' : 'Helvetica Neue';
    default:
      return Platform.OS === 'android' ? 'sans-serif-condensed' : 'Helvetica Neue';
  }
}

/**
 * Apple iOS 26 Tall Liquid Glass Lock Screen Clock:
 * Ultra-tall, slender, elongated translucent glass numerals (matching the
 * signature long 9:41 proportions) with a pure crystal glass gradient fill
 * and a razor-sharp luminous specular rim stroke.
 */
export const LiquidGlassClockText: React.FC<LiquidGlassClockTextProps> =
  React.memo(({ timeString, config, width = 340 }) => {
    const fontSize = config.font === 'mono' ? 98 : 118;
    const isTallStyle = config.font === 'tall';
    // Slender horizontal compression + tall vertical elongation for the iconic long Apple iOS 26 clock
    const scaleX = isTallStyle ? 0.72 : 0.92;
    const stretchY = isTallStyle
      ? Math.max(1.55, Math.min(2.35, config.stretchY))
      : Math.max(1.0, Math.min(1.65, config.stretchY * 0.75));
    const canvasHeight = Math.round(fontSize * stretchY * 0.96);

    const skiaFont = useMemo(() => {
      try {
        return matchFont({
          fontFamily: resolveSkiaFontFamily(config.font),
          fontSize,
          fontWeight:
            config.font === 'editorial'
              ? '700'
              : config.font === 'tall'
                ? '500'
                : '300',
        });
      } catch {
        return null;
      }
    }, [config.font, fontSize]);

    const intensity = Math.max(0.06, Math.min(1, config.glassIntensity));
    const isSolid = config.material === 'solid';

    // Pure translucent crystal glass fill (lets wallpaper/album art shine right through)
    const fillTopAlpha = isSolid
      ? Math.max(0.84, intensity)
      : 0.16 + intensity * 0.58;
    const fillMidAlpha = isSolid
      ? Math.max(0.90, intensity)
      : 0.08 + intensity * 0.44;
    const fillBotAlpha = isSolid
      ? Math.max(0.82, intensity)
      : 0.18 + intensity * 0.52;

    const rimTopAlpha = isSolid ? 0.30 : 0.92;
    const rimBotAlpha = isSolid ? 0.25 : 0.72;

    if (!skiaFont) {
      return (
        <View style={[styles.fallbackWrap, { height: canvasHeight }]}>
          <Text
            style={[
              styles.fallbackText,
              {
                fontSize,
                color: hexToRgba(config.tintColor, fillTopAlpha),
                transform: [{ scaleX }, { scaleY: stretchY }],
              },
            ]}
          >
            {timeString}
          </Text>
        </View>
      );
    }

    const measuredWidth = skiaFont.measureText(timeString).width;
    const scaledWidth = measuredWidth * scaleX;
    const startX = Math.max(4, (width - scaledWidth) / 2);
    const baselineY = fontSize * 0.84;

    return (
      <View
        style={[styles.wrap, { width, height: canvasHeight }]}
        pointerEvents="none"
      >
        <Canvas style={{ width, height: canvasHeight }}>
          <Group
            transform={[
              { translateX: startX },
              { scaleX },
              { scaleY: stretchY },
            ]}
          >
            {/* 1. Pure translucent Liquid Glass body fill */}
            <SkiaText x={0} y={baselineY} text={timeString} font={skiaFont}>
              <LinearGradient
                start={vec(0, 0)}
                end={vec(0, fontSize)}
                colors={[
                  hexToRgba(config.tintColor, fillTopAlpha),
                  hexToRgba(config.tintColor, fillMidAlpha),
                  hexToRgba(config.tintColor, fillBotAlpha),
                ]}
              />
            </SkiaText>

            {/* 2. Crisp luminous Apple Fresnel glass outline */}
            <SkiaText
              x={0}
              y={baselineY}
              text={timeString}
              font={skiaFont}
              style="stroke"
              strokeWidth={isSolid ? 0.8 : 1.7}
            >
              <LinearGradient
                start={vec(0, 0)}
                end={vec(measuredWidth, fontSize)}
                colors={[
                  hexToRgba('#FFFFFF', rimTopAlpha),
                  hexToRgba(config.tintColor, rimTopAlpha * 0.58),
                  hexToRgba('#FFFFFF', rimBotAlpha),
                ]}
              />
            </SkiaText>
          </Group>
        </Canvas>
      </View>
    );
  });

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  fallbackWrap: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  fallbackText: {
    fontWeight: '400',
    letterSpacing: -2,
  },
});
