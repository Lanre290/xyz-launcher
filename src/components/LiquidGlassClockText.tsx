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

function resolveSkiaFontSpec(fontId: LockClockFontId): {
  fontFamily: string;
  fontWeight: '300' | '400' | '500' | '600' | '700' | '800';
  fontStyle: 'normal' | 'italic';
} {
  switch (fontId) {
    case 'classic':
      return {
        fontFamily: Platform.OS === 'android' ? 'sans-serif-light' : 'Helvetica Neue',
        fontWeight: '300',
        fontStyle: 'normal',
      };
    case 'rounded':
      return {
        fontFamily: Platform.OS === 'android' ? 'sans-serif-medium' : 'Helvetica Neue',
        fontWeight: '700',
        fontStyle: 'normal',
      };
    case 'condensed':
      return {
        fontFamily: Platform.OS === 'android' ? 'sans-serif-condensed' : 'Helvetica Neue',
        fontWeight: '700',
        fontStyle: 'normal',
      };
    case 'editorial':
      return {
        fontFamily: 'serif',
        fontWeight: '700',
        fontStyle: 'normal',
      };
    case 'serif-light':
      return {
        fontFamily: 'serif',
        fontWeight: '400',
        fontStyle: 'normal',
      };
    case 'italic':
      return {
        fontFamily: 'serif',
        fontWeight: '600',
        fontStyle: 'italic',
      };
    case 'mono':
      return {
        fontFamily: 'monospace',
        fontWeight: '500',
        fontStyle: 'normal',
      };
    case 'tall':
    default:
      return {
        fontFamily: Platform.OS === 'android' ? 'sans-serif' : 'Helvetica Neue',
        fontWeight: '600',
        fontStyle: 'normal',
      };
  }
}

/**
 * Apple iOS 26 Sculpted 3D Liquid Glass Lock Screen Clock:
 * - Bold, plump, translucent glass numerals with crystal-clear optical center
 * - Real GPU refraction + creamy optical blur of the live album art or wallpaper
 * - Multi-pass 3D pillow glass lighting clipped inside the glyph mask:
 *   1) Subtle internal refractive depth shadow
 *   2) Bright top-left specular inner bevel
 *   3) Thick luminous bottom-right internal caustic reflection
 *   4) Razor-sharp Fresnel outer glass contour rim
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

    const isTallStyle = config.font === 'tall' || config.font === 'condensed';
    const fontSize =
      isTallStyle
        ? 158
        : config.font === 'mono'
          ? 116
          : config.font === 'rounded'
            ? 148
            : 142;

    const skiaFont = useMemo(() => {
      try {
        const spec = resolveSkiaFontSpec(config.font);
        return matchFont({
          fontFamily: spec.fontFamily,
          fontSize,
          fontWeight: spec.fontWeight,
          fontStyle: spec.fontStyle,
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
      const t3 = setTimeout(remeasureNow, 640);
      return () => {
        cancelAnimationFrame(raf);
        clearTimeout(t1);
        clearTimeout(t2);
        clearTimeout(t3);
      };
    }, [screenWidth, screenHeight, env.layoutEpoch, remeasureNow]);

    const handleLayout = useCallback(
      (_e: LayoutChangeEvent) => {
        remeasureNow();
      },
      [remeasureNow]
    );

    const intensity = Math.max(0.06, Math.min(1, config.glassIntensity));
    const isSolid = config.material === 'solid';

    // Sculptural tall glass proportions: bold, thick strokes that keep pillowy 3D depth
    const rawStretchY = isTallStyle
      ? Math.max(1.25, Math.min(2.15, config.stretchY * 0.86))
      : Math.max(1.0, Math.min(1.55, config.stretchY * 0.68));

    const maxCanvasHeight = Math.min(
      isTablet ? 360 : 320,
      Math.round(screenHeight * 0.37)
    );
    const effectiveStretchY = Math.min(
      rawStretchY,
      Math.max(1.05, (maxCanvasHeight - 20) / (fontSize * 0.86))
    );
    const canvasHeight = Math.round(fontSize * 0.88 * effectiveStretchY + 20);

    if (!skiaFont) {
      return (
        <View
          ref={containerRef}
          onLayout={handleLayout}
          style={[
            styles.fallbackWrap,
            { width: canvasWidth, height: canvasHeight },
          ]}
        >
          <Text
            style={[
              styles.fallbackText,
              {
                fontSize,
                color: hexToRgba(config.tintColor, isSolid ? 0.92 : 0.42),
                transform: [{ scaleY: effectiveStretchY }],
              },
            ]}
          >
            {timeString}
          </Text>
        </View>
      );
    }

    const measuredWidth = Math.max(1, skiaFont.measureText(timeString).width);
    // Span ~82% of screen width for 3-digit (9:41) and ~90% for 4-digit (12:41)
    const targetFillWidth = canvasWidth * (timeString.length <= 4 ? 0.84 : 0.91);
    const desiredScaleX = targetFillWidth / measuredWidth;
    const scaleX = Math.max(0.68, Math.min(1.04, desiredScaleX));

    const scaledWidth = measuredWidth * scaleX;
    const startX = Math.max(6, (canvasWidth - scaledWidth) / 2);
    const baselineY = fontSize * 0.82;

    const glyphTransform = [
      { translateX: startX },
      { translateY: 6 },
      { scaleX },
      { scaleY: effectiveStretchY },
    ];

    // Active optical backdrop: live album cover > custom photo > procedural silk
    const activePhoto =
      albumImage ??
      (env.backdropMode === 'custom-photo' ? env.wallpaperImage : null);
    const usePhotoShader = Boolean(
      activePhoto && LIQUID_GLASS_CLOCK_PHOTO_EFFECT
    );
    const useProceduralShader =
      !usePhotoShader && Boolean(LIQUID_GLASS_CLOCK_PROCEDURAL_EFFECT);

    // Keep glass center optically crystal-clear (no chalky wash!)
    const shaderTintAlpha = isSolid
      ? Math.max(0.86, intensity)
      : 0.04 + intensity * 0.14;

    const tintGlazeTop = isSolid ? 0.88 : 0.08 + intensity * 0.16;
    const tintGlazeMid = isSolid ? 0.94 : 0.02 + intensity * 0.08;
    const tintGlazeBot = isSolid ? 0.84 : 0.14 + intensity * 0.18;

    const glyphMask = (
      <Group transform={glyphTransform}>
        <SkiaText
          x={0}
          y={baselineY}
          text={timeString}
          font={skiaFont}
          color="#FFFFFF"
        />
      </Group>
    );

    const relOriginX = origin.x - (env.rootOrigin?.[0] ?? 0);
    const relOriginY = origin.y - (env.rootOrigin?.[1] ?? 0);
    const activeScreenSize: [number, number] = env.screenSize ?? [
      screenWidth,
      screenHeight,
    ];
    const activeHeroRect: [number, number, number, number] = env.heroRect ?? [
      0,
      0,
      activeScreenSize[0],
      activeScreenSize[1],
    ];

    return (
      <View
        ref={containerRef}
        collapsable={false}
        onLayout={handleLayout}
        style={[styles.wrap, { width: canvasWidth, height: canvasHeight }]}
        pointerEvents="none"
      >
        <Canvas style={{ width: canvasWidth, height: canvasHeight }}>
          {/* 0. Soft diffused ambient shadow behind the 3D glass numerals */}
          <Group transform={glyphTransform} opacity={0.28}>
            <SkiaText
              x={1}
              y={baselineY + 4}
              text={timeString}
              font={skiaFont}
              color="rgba(0, 10, 32, 0.72)"
            >
              <BlurMask blur={11} style="normal" />
            </SkiaText>
          </Group>

          {/* 1. Masked Optical Glass Interior */}
          <Mask mode="alpha" mask={glyphMask}>
            {/* 1a. Live refracted & optically blurred wallpaper/album art */}
            {usePhotoShader && activePhoto ? (
              <Fill>
                <Shader
                  source={LIQUID_GLASS_CLOCK_PHOTO_EFFECT!}
                  uniforms={{
                    imageSize: [activePhoto.width(), activePhoto.height()],
                    cardSize: [canvasWidth, canvasHeight],
                    cardOrigin: [relOriginX, relOriginY],
                    screenSize: activeScreenSize,
                    tintAlpha: shaderTintAlpha,
                    heroMode: env.heroMode ? 1 : 0,
                    heroRect: activeHeroRect,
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
                    cardOrigin: [relOriginX, relOriginY],
                    screenSize: activeScreenSize,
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

            {/* 1b. Ultra-clean translucent crystal glaze (respects user tint & Glass/Solid slider) */}
            <Fill>
              <LinearGradient
                start={vec(0, 0)}
                end={vec(0, canvasHeight)}
                colors={[
                  hexToRgba(config.tintColor, tintGlazeTop),
                  hexToRgba(config.tintColor, tintGlazeMid),
                  hexToRgba(config.tintColor, tintGlazeBot),
                ]}
              />
            </Fill>

            {/* 1c. Subtle internal refractive thickness shadow (gives sculpted 3D glass depth) */}
            {!isSolid && (
              <Group transform={glyphTransform} opacity={0.28}>
                <SkiaText
                  x={2.2}
                  y={baselineY + 2.4}
                  text={timeString}
                  font={skiaFont}
                  style="stroke"
                  strokeWidth={4.2}
                  color="rgba(8, 22, 58, 0.85)"
                >
                  <BlurMask blur={3.2} style="normal" />
                </SkiaText>
              </Group>
            )}

            {/* 1d. Thick pillowy bottom-right internal caustic reflection (signature iOS 26 glass glow!) */}
            {!isSolid && (
              <Group transform={glyphTransform}>
                <SkiaText
                  x={-1.8}
                  y={baselineY - 2.6}
                  text={timeString}
                  font={skiaFont}
                  style="stroke"
                  strokeWidth={8.5}
                >
                  <LinearGradient
                    start={vec(0, 0)}
                    end={vec(0, fontSize)}
                    colors={[
                      'rgba(255, 255, 255, 0.28)',
                      'rgba(215, 238, 255, 0.56)',
                      'rgba(255, 255, 255, 0.96)',
                    ]}
                  />
                  <BlurMask blur={4.8} style="normal" />
                </SkiaText>
              </Group>
            )}

            {/* 1e. Crisp bright top-left specular inner bevel */}
            {!isSolid && (
              <Group transform={glyphTransform}>
                <SkiaText
                  x={1.2}
                  y={baselineY + 1.2}
                  text={timeString}
                  font={skiaFont}
                  style="stroke"
                  strokeWidth={4.4}
                >
                  <LinearGradient
                    start={vec(0, 0)}
                    end={vec(measuredWidth, fontSize)}
                    colors={[
                      'rgba(255, 255, 255, 0.92)',
                      'rgba(220, 240, 255, 0.25)',
                      'rgba(255, 255, 255, 0.65)',
                    ]}
                  />
                  <BlurMask blur={2.1} style="normal" />
                </SkiaText>
              </Group>
            )}
          </Mask>

          {/* 2. Razor-sharp Fresnel outer glass rim contour */}
          <Group transform={glyphTransform}>
            <SkiaText
              x={0}
              y={baselineY}
              text={timeString}
              font={skiaFont}
              style="stroke"
              strokeWidth={isSolid ? 0.8 : 1.35}
            >
              <LinearGradient
                start={vec(0, 0)}
                end={vec(measuredWidth, fontSize)}
                colors={[
                  hexToRgba('#FFFFFF', isSolid ? 0.34 : 0.95),
                  hexToRgba(config.tintColor, isSolid ? 0.22 : 0.42),
                  hexToRgba('#FFFFFF', isSolid ? 0.28 : 0.92),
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
    fontWeight: '600',
    letterSpacing: -2,
  },
});
