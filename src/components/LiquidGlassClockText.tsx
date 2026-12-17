import React, {
  ComponentRef,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  LayoutChangeEvent,
  Platform,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import {
  BlurMask,
  Canvas,
  Fill,
  Group,
  ImageShader,
  LinearGradient,
  Mask,
  matchFont,
  Shader,
  Text as SkiaText,
  useImage,
  vec,
} from '@shopify/react-native-skia';
import { LockClockConfig, LockClockFontId } from '../services/lockClockService';
import { useGlassEnvironment } from '../design-system/GlassBlurContext';
import {
  backdropModeToPresetIndex,
  LIQUID_GLASS_CLOCK_PHOTO_EFFECT,
  LIQUID_GLASS_CLOCK_PROCEDURAL_EFFECT,
} from '../design-system/liquidGlassShader';

export interface LiquidGlassClockTextProps {
  timeString: string;
  config: LockClockConfig;
  /** Optional active wallpaper/album-art URI to refract optically through the glass numerals */
  backgroundImageUri?: string | null;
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
 * Apple iOS 26 Ultra-Large Liquid Glass Lock Screen Clock:
 * - Massive tall slender numerals spanning ~80% screen width and ~38% screen height
 * - True Skia GPU Liquid Glass refraction shader masked directly into the glyphs
 *   (sampling the live album cover, custom photo, or procedural silk wallpaper in
 *   exact screen space with lens magnification, RGB chromatic dispersion, and
 *   9-tap optical blur — matching the launcher's LiquidGlassSurface optics)
 * - Sculpted 3D inner caustic bevel + razor-sharp Fresnel specular rim
 */
export const LiquidGlassClockText: React.FC<LiquidGlassClockTextProps> =
  React.memo(({ timeString, config, backgroundImageUri, width }) => {
    const env = useGlassEnvironment();
    const { width: screenWidth, height: screenHeight } = useWindowDimensions();
    const albumImage = useImage(backgroundImageUri ?? undefined);

    const containerRef = useRef<ComponentRef<typeof View>>(null);
    const [origin, setOrigin] = useState({ x: 0, y: 72 });

    const isTablet = screenWidth >= 600;
    const canvasWidth =
      width ?? Math.min(screenWidth - 16, isTablet ? 520 : screenWidth - 16);

    const isTallStyle = config.font === 'tall';
    const fontSize = isTallStyle ? 172 : config.font === 'mono' ? 116 : 134;

    const skiaFont = useMemo(() => {
      try {
        return matchFont({
          fontFamily: resolveSkiaFontFamily(config.font),
          fontSize,
          fontWeight:
            config.font === 'editorial'
              ? '700'
              : config.font === 'tall'
                ? '400'
                : '300',
        });
      } catch {
        return null;
      }
    }, [config.font, fontSize]);

    const remeasureNow = useCallback(() => {
      const node = containerRef.current;
      if (node && typeof node.measureInWindow === 'function') {
        node.measureInWindow((x: number, y: number) => {
          if (!Number.isFinite(x) || !Number.isFinite(y)) return;
          setOrigin((prev) =>
            Math.abs(prev.x - x) < 1 && Math.abs(prev.y - y) < 1
              ? prev
              : { x, y }
          );
        });
      }
    }, []);

    useEffect(() => {
      const raf = requestAnimationFrame(remeasureNow);
      const t1 = setTimeout(remeasureNow, 180);
      const t2 = setTimeout(remeasureNow, 400);
      return () => {
        cancelAnimationFrame(raf);
        clearTimeout(t1);
        clearTimeout(t2);
      };
    }, [screenWidth, screenHeight, remeasureNow]);

    const handleLayout = useCallback(
      (_e: LayoutChangeEvent) => {
        remeasureNow();
      },
      [remeasureNow]
    );

    const intensity = Math.max(0.06, Math.min(1, config.glassIntensity));
    const isSolid = config.material === 'solid';

    // Ultra-tall vertical elongation matching the iconic iOS 26 Lock Screen 9:41 proportions
    const rawStretchY = isTallStyle
      ? Math.max(1.75, Math.min(2.45, config.stretchY + 0.15))
      : Math.max(1.0, Math.min(1.7, config.stretchY * 0.78));

    const maxCanvasHeight = Math.min(
      isTablet ? 390 : 346,
      Math.round(screenHeight * 0.40)
    );
    const effectiveStretchY = Math.min(
      rawStretchY,
      Math.max(1.2, (maxCanvasHeight - 16) / (fontSize * 0.85))
    );
    const canvasHeight = Math.round(fontSize * 0.86 * effectiveStretchY + 14);

    if (!skiaFont) {
      return (
        <View
          ref={containerRef}
          onLayout={handleLayout}
          style={[styles.fallbackWrap, { width: canvasWidth, height: canvasHeight }]}
        >
          <Text
            style={[
              styles.fallbackText,
              {
                fontSize,
                color: hexToRgba(config.tintColor, isSolid ? 0.92 : 0.42),
                transform: [{ scaleX: isTallStyle ? 0.85 : 0.95 }, { scaleY: effectiveStretchY }],
              },
            ]}
          >
            {timeString}
          </Text>
        </View>
      );
    }

    const measuredWidth = Math.max(1, skiaFont.measureText(timeString).width);
    // Target ~80% width for 3-digit times (9:41) and ~90% for 4-digit times (12:41)
    const targetFillWidth = canvasWidth * (timeString.length <= 4 ? 0.80 : 0.90);
    const desiredScaleX = targetFillWidth / measuredWidth;
    const scaleX = isTallStyle
      ? Math.max(0.68, Math.min(1.06, desiredScaleX))
      : Math.max(0.76, Math.min(1.08, desiredScaleX));

    const scaledWidth = measuredWidth * scaleX;
    const startX = Math.max(4, (canvasWidth - scaledWidth) / 2);
    const baselineY = fontSize * 0.82;

    const glyphTransform = [
      { translateX: startX },
      { translateY: 4 },
      { scaleX },
      { scaleY: effectiveStretchY },
    ];

    // Active optical backdrop image: live album cover > custom gallery wallpaper > procedural silk
    const activePhoto =
      albumImage ??
      (env.backdropMode === 'custom-photo' ? env.wallpaperImage : null);
    const usePhotoShader = Boolean(activePhoto && LIQUID_GLASS_CLOCK_PHOTO_EFFECT);
    const useProceduralShader =
      !usePhotoShader && Boolean(LIQUID_GLASS_CLOCK_PROCEDURAL_EFFECT);

    const shaderTintAlpha = isSolid
      ? Math.max(0.84, intensity)
      : 0.14 + intensity * 0.34;

    const bodyTopAlpha = isSolid ? 0.86 : 0.22 + intensity * 0.38;
    const bodyMidAlpha = isSolid ? 0.92 : 0.10 + intensity * 0.26;
    const bodyBotAlpha = isSolid ? 0.84 : 0.24 + intensity * 0.36;

    const rimTopAlpha = isSolid ? 0.34 : 0.96;
    const rimBotAlpha = isSolid ? 0.28 : 0.84;

    const glyphMask = (
      <Group transform={glyphTransform}>
        <SkiaText x={0} y={baselineY} text={timeString} font={skiaFont} color="#FFFFFF" />
      </Group>
    );

    return (
      <View
        ref={containerRef}
        collapsable={false}
        onLayout={handleLayout}
        style={[styles.wrap, { width: canvasWidth, height: canvasHeight }]}
        pointerEvents="none"
      >
        <Canvas style={{ width: canvasWidth, height: canvasHeight }}>
          {/* 0. Soft ambient depth shadow behind the sculpted glass numerals */}
          <Group transform={glyphTransform} opacity={0.30}>
            <SkiaText
              x={0}
              y={baselineY + 2}
              text={timeString}
              font={skiaFont}
              color="rgba(0, 0, 0, 0.55)"
            >
              <BlurMask blur={14} style="normal" />
            </SkiaText>
          </Group>

          {/* 1. Masked Liquid Glass Interior: real refracted backdrop + crystal sheen + 3D inner bevel */}
          <Mask mode="alpha" mask={glyphMask}>
            {usePhotoShader && activePhoto ? (
              <Fill>
                <Shader
                  source={LIQUID_GLASS_CLOCK_PHOTO_EFFECT!}
                  uniforms={{
                    imageSize: [activePhoto.width(), activePhoto.height()],
                    cardSize: [canvasWidth, canvasHeight],
                    cardOrigin: [origin.x, origin.y],
                    screenSize: [screenWidth, screenHeight],
                    tintAlpha: shaderTintAlpha,
                  }}
                >
                  <ImageShader
                    image={activePhoto}
                    fit="fill"
                    x={0}
                    y={0}
                    width={activePhoto.width()}
                    height={activePhoto.height()}
                  />
                </Shader>
              </Fill>
            ) : useProceduralShader ? (
              <Fill>
                <Shader
                  source={LIQUID_GLASS_CLOCK_PROCEDURAL_EFFECT!}
                  uniforms={{
                    cardSize: [canvasWidth, canvasHeight],
                    cardOrigin: [origin.x, origin.y],
                    screenSize: [screenWidth, screenHeight],
                    preset: backdropModeToPresetIndex(
                      env.backdropMode === 'system-wallpaper'
                        ? 'liquid-ocean'
                        : env.backdropMode
                    ),
                    tintAlpha: shaderTintAlpha,
                  }}
                />
              </Fill>
            ) : null}

            {/* Luminous translucent tint gradient (tinted by user's selected clock color) */}
            <Fill>
              <LinearGradient
                start={vec(0, 0)}
                end={vec(0, canvasHeight)}
                colors={[
                  hexToRgba(config.tintColor, bodyTopAlpha),
                  hexToRgba(config.tintColor, bodyMidAlpha),
                  hexToRgba(config.tintColor, bodyBotAlpha),
                ]}
              />
            </Fill>

            {/* 3D curved inner caustic bevel glow (clipped to interior by Mask!) */}
            {!isSolid && (
              <Group transform={glyphTransform}>
                <SkiaText
                  x={0}
                  y={baselineY}
                  text={timeString}
                  font={skiaFont}
                  style="stroke"
                  strokeWidth={6.5}
                >
                  <LinearGradient
                    start={vec(0, 0)}
                    end={vec(measuredWidth, fontSize)}
                    colors={[
                      'rgba(255, 255, 255, 0.86)',
                      'rgba(195, 232, 255, 0.34)',
                      'rgba(255, 255, 255, 0.72)',
                    ]}
                  />
                  <BlurMask blur={3.2} style="normal" />
                </SkiaText>
              </Group>
            )}
          </Mask>

          {/* 2. Razor-sharp Apple Fresnel outer specular rim highlight */}
          <Group transform={glyphTransform}>
            <SkiaText
              x={0}
              y={baselineY}
              text={timeString}
              font={skiaFont}
              style="stroke"
              strokeWidth={isSolid ? 0.9 : 1.5}
            >
              <LinearGradient
                start={vec(0, 0)}
                end={vec(measuredWidth, fontSize)}
                colors={[
                  hexToRgba('#FFFFFF', rimTopAlpha),
                  hexToRgba(config.tintColor, rimTopAlpha * 0.56),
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
