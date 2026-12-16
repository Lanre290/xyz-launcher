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
  /** Compact mode when notifications or media are visible on the Lock Screen */
  compact?: boolean;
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
 * Clean Apple iOS 26 Liquid Glass Lock Screen Clock:
 * Pure translucent glass fill + razor-sharp luminous Fresnel rim stroke,
 * zero muddy drop shadows or double-offset smudges.
 */
export const LiquidGlassClockText: React.FC<LiquidGlassClockTextProps> =
  React.memo(({ timeString, config, compact = false, width = 340 }) => {
    const fontSize = compact
      ? config.font === 'mono'
        ? 86
        : 102
      : config.font === 'mono'
        ? 102
        : 122;

    const baseStretch = Math.max(1.0, Math.min(1.6, config.stretchY));
    const stretchY = compact ? Math.min(baseStretch, 1.12) : baseStretch;
    const canvasHeight = Math.round(fontSize * stretchY * 1.04);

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

    // Clean, luminous Apple glass translucency (lets sky/wallpaper shine through cleanly)
    const fillTopAlpha = isSolid
      ? Math.max(0.82, intensity)
      : 0.14 + intensity * 0.62;
    const fillMidAlpha = isSolid
      ? Math.max(0.88, intensity)
      : 0.08 + intensity * 0.50;
    const fillBotAlpha = isSolid
      ? Math.max(0.80, intensity)
      : 0.16 + intensity * 0.58;

    const rimTopAlpha = isSolid ? 0.30 : 0.88;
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
                transform: [{ scaleY: stretchY }],
              },
            ]}
          >
            {timeString}
          </Text>
        </View>
      );
    }

    const measuredWidth = skiaFont.measureText(timeString).width;
    const drawX = Math.max(4, (width - measuredWidth) / 2);
    const baselineY = fontSize * 0.88;

    return (
      <View
        style={[styles.wrap, { width, height: canvasHeight }]}
        pointerEvents="none"
      >
        <Canvas style={{ width, height: canvasHeight }}>
          <Group transform={[{ scaleY: stretchY }]}>
            {/* 1. Pure Liquid Glass translucent fill */}
            <SkiaText x={drawX} y={baselineY} text={timeString} font={skiaFont}>
              <LinearGradient
                start={vec(drawX, 0)}
                end={vec(drawX, fontSize)}
                colors={[
                  hexToRgba(config.tintColor, fillTopAlpha),
                  hexToRgba(config.tintColor, fillMidAlpha),
                  hexToRgba(config.tintColor, fillBotAlpha),
                ]}
              />
            </SkiaText>

            {/* 2. Razor-sharp Apple Fresnel specular glass rim */}
            <SkiaText
              x={drawX}
              y={baselineY}
              text={timeString}
              font={skiaFont}
              style="stroke"
              strokeWidth={isSolid ? 0.8 : 1.5}
            >
              <LinearGradient
                start={vec(drawX, 0)}
                end={vec(drawX + measuredWidth, fontSize)}
                colors={[
                  hexToRgba('#FFFFFF', rimTopAlpha),
                  hexToRgba(config.tintColor, rimTopAlpha * 0.62),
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
    fontWeight: '300',
    letterSpacing: -2,
  },
});
