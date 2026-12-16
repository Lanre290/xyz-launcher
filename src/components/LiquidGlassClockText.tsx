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
 * iOS 26.2 Liquid Glass Lock Screen Clock:
 * Renders giant vertically stretched numerals with:
 * - Translucent refractive fill controlled continuously by `glassIntensity` (0.08 -> 1.0)
 * - Diagonal specular glass sheen gradient
 * - Crisp luminous 3D glass bezel rim stroke (so wallpaper shines right through the digits!)
 * - Clean switch to opaque `Solid` material
 */
export const LiquidGlassClockText: React.FC<LiquidGlassClockTextProps> =
  React.memo(({ timeString, config, width = 340 }) => {
    const fontSize = config.font === 'mono' ? 96 : 112;
    const stretchY = Math.max(1.0, Math.min(1.6, config.stretchY));
    const canvasHeight = Math.round(fontSize * stretchY * 1.06);

    const skiaFont = useMemo(() => {
      try {
        return matchFont({
          fontFamily: resolveSkiaFontFamily(config.font),
          fontSize,
          fontWeight:
            config.font === 'editorial'
              ? '700'
              : config.font === 'tall'
                ? '600'
                : '300',
        });
      } catch {
        return null;
      }
    }, [config.font, fontSize]);

    const intensity = Math.max(0.05, Math.min(1, config.glassIntensity));
    const isSolid = config.material === 'solid';

    // Glass mode: low intensity = hollow crystal bezel; high intensity = luminous frosted glass
    const fillTopAlpha = isSolid
      ? Math.max(0.78, intensity)
      : 0.06 + intensity * 0.72;
    const fillMidAlpha = isSolid
      ? Math.max(0.84, intensity)
      : 0.02 + intensity * 0.56;
    const fillBotAlpha = isSolid
      ? Math.max(0.75, intensity)
      : 0.08 + intensity * 0.66;

    const rimAlpha = isSolid ? 0.35 : 0.72 + (1 - intensity) * 0.24;
    const innerRimAlpha = isSolid ? 0.0 : 0.34;

    if (!skiaFont) {
      // Safe React Native fallback if Skia font matching fails on an unusual device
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
            {/* 1. Soft refractive drop shadow behind the glass numerals */}
            <SkiaText
              x={drawX}
              y={baselineY + 3}
              text={timeString}
              font={skiaFont}
              color="rgba(0, 0, 0, 0.26)"
            />

            {/* 2. Translucent Liquid Glass body fill (controlled by slider) */}
            <SkiaText x={drawX} y={baselineY} text={timeString} font={skiaFont}>
              <LinearGradient
                start={vec(drawX, 0)}
                end={vec(drawX + measuredWidth, fontSize)}
                colors={[
                  hexToRgba(config.tintColor, fillTopAlpha),
                  hexToRgba(config.tintColor, fillMidAlpha),
                  hexToRgba(config.tintColor, fillBotAlpha),
                ]}
              />
            </SkiaText>

            {/* 3. Subtle cool-cyan inner bevel refraction edge (visible in Glass mode) */}
            {!isSolid && (
              <SkiaText
                x={drawX - 0.8}
                y={baselineY - 0.8}
                text={timeString}
                font={skiaFont}
                style="stroke"
                strokeWidth={2.2}
                color={`rgba(186, 230, 253, ${innerRimAlpha.toFixed(3)})`}
              />
            )}

            {/* 4. Crisp outer Fresnel specular rim highlight */}
            <SkiaText
              x={drawX}
              y={baselineY}
              text={timeString}
              font={skiaFont}
              style="stroke"
              strokeWidth={isSolid ? 1.0 : 1.8}
            >
              <LinearGradient
                start={vec(drawX, 0)}
                end={vec(drawX + measuredWidth, fontSize)}
                colors={[
                  hexToRgba('#FFFFFF', rimAlpha),
                  hexToRgba(config.tintColor, rimAlpha * 0.45),
                  hexToRgba('#FFFFFF', rimAlpha * 0.88),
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
    fontWeight: '200',
    letterSpacing: -3,
  },
});
