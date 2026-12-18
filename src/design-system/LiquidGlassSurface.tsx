import React, { ComponentRef, useCallback, useEffect, useRef, useState } from 'react';
import {
  LayoutChangeEvent,
  StyleProp,
  StyleSheet,
  useWindowDimensions,
  View,
  ViewStyle,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import {
  Canvas,
  Fill,
  ImageShader,
  Shader,
} from '@shopify/react-native-skia';
import {
  GLASS_MATERIALS,
  GlassMaterialVariant,
  RADII,
} from './tokens';
import { BlurTargetRef, useGlassEnvironment } from './GlassBlurContext';
import {
  backdropModeToPresetIndex,
  LIQUID_GLASS_PHOTO_EFFECT,
  LIQUID_GLASS_PROCEDURAL_EFFECT,
} from './liquidGlassShader';

export interface LiquidGlassSurfaceProps {
  variant?: GlassMaterialVariant;
  borderRadius?: number;
  /**
   * Enables real GPU SDF convex-lens edge refraction via Skia RuntimeShader.
   * Use on primary wallpaper-backed surfaces (Dock, Widgets, Search Pill) for
   * true Apple Liquid Glass bent-edge optics at 120 FPS.
   */
  refract?: boolean;
  /**
   * Enables real Android RenderEffect backdrop blur via expo-blur BlurView
   * (used for crystal-clear overlays over live icons when refract is false).
   */
  blurEnabled?: boolean;
  /** Optional explicit BlurTargetView ref; falls back to GlassEnvironmentProvider */
  blurTarget?: BlurTargetRef;
  style?: StyleProp<ViewStyle>;
  contentStyle?: StyleProp<ViewStyle>;
  children?: React.ReactNode;
}

/**
 * Apple iOS 26 Liquid Glass Surface:
 *
 * - Refractive Mode (refract = true): Single-pass Skia SkSL SDF lens shader that
 *   renders a crystal-clear optical center (zero milky wash) + real curved-bezel
 *   refraction bending wallpaper lines + subtle RGB chromatic dispersion +
 *   razor-sharp 1px Fresnel specular rim.
 * - Crystal-Clear Mode (refract = false): Un-milked tint="default" RenderEffect
 *   blur + ultra-clear low-alpha glass body + crisp directional specular rim
 *   (matching Reference #4).
 */
export const LiquidGlassSurface: React.FC<LiquidGlassSurfaceProps> = React.memo(
  ({
    variant = 'clear',
    borderRadius = RADII.card,
    refract = false,
    blurEnabled = true,
    blurTarget,
    style,
    contentStyle,
    children,
  }) => {
    const env = useGlassEnvironment();
    const { width: screenWidth, height: screenHeight } = useWindowDimensions();
    const resolvedTarget = blurTarget ?? env.blurTarget;
    const spec = GLASS_MATERIALS[variant];

    const containerRef = useRef<ComponentRef<typeof View>>(null);
    const [frame, setFrame] = useState({ x: 0, y: 0, width: 0, height: 0 });

    const remeasureNow = useCallback(() => {
      if (!refract) return;
      const node = containerRef.current;
      if (node && typeof node.measureInWindow === 'function') {
        node.measureInWindow((x: number, y: number, w: number, h: number) => {
          if (w <= 0 || h <= 0) return;
          setFrame((prev) =>
            Math.abs(prev.x - x) < 1 &&
            Math.abs(prev.y - y) < 1 &&
            Math.abs(prev.width - w) < 1 &&
            Math.abs(prev.height - h) < 1
              ? prev
              : { x, y, width: w, height: h }
          );
        });
      }
    }, [refract]);

    useEffect(() => {
      if (!refract) return;
      const raf = requestAnimationFrame(remeasureNow);
      const t1 = setTimeout(remeasureNow, 180);
      const t2 = setTimeout(remeasureNow, 380);
      const t3 = setTimeout(remeasureNow, 620);
      return () => {
        cancelAnimationFrame(raf);
        clearTimeout(t1);
        clearTimeout(t2);
        clearTimeout(t3);
      };
    }, [refract, screenWidth, screenHeight, env.layoutEpoch, remeasureNow]);

    const measureFrame = useCallback(
      (e: LayoutChangeEvent) => {
        if (!refract) return;
        const { width, height } = e.nativeEvent.layout;
        const node = containerRef.current;
        if (node && typeof node.measureInWindow === 'function') {
          node.measureInWindow((x: number, y: number, w: number, h: number) => {
            setFrame((prev) =>
              Math.abs(prev.x - x) < 1 &&
              Math.abs(prev.y - y) < 1 &&
              Math.abs(prev.width - (w || width)) < 1 &&
              Math.abs(prev.height - (h || height)) < 1
                ? prev
                : { x, y, width: w || width, height: h || height }
            );
          });
        } else {
          setFrame((prev) => ({ ...prev, width, height }));
        }
      },
      [refract]
    );

    const canRefract =
      refract &&
      env.backdropMode !== 'system-wallpaper' &&
      frame.width > 0 &&
      frame.height > 0 &&
      (env.backdropMode === 'custom-photo'
        ? Boolean(env.wallpaperImage && LIQUID_GLASS_PHOTO_EFFECT)
        : Boolean(LIQUID_GLASS_PROCEDURAL_EFFECT));

    if (refract) {
      const effectiveRadius =
        borderRadius >= RADII.pill
          ? Math.min(frame.width, frame.height) / 2
          : Math.min(
              borderRadius,
              Math.min(frame.width || borderRadius * 2, frame.height || borderRadius * 2) / 2
            );

      const usePhotoShader =
        env.backdropMode === 'custom-photo' &&
        env.wallpaperImage != null &&
        LIQUID_GLASS_PHOTO_EFFECT != null;

      const relOriginX = frame.x - (env.rootOrigin?.[0] ?? 0);
      const relOriginY = frame.y - (env.rootOrigin?.[1] ?? 0);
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
          onLayout={measureFrame}
          style={[
            styles.container,
            !canRefract && {
              borderWidth: spec.rimWidth,
              borderTopColor: spec.rimColors[0],
              borderLeftColor: 'rgba(255, 255, 255, 0.48)',
              borderRightColor: 'rgba(255, 255, 255, 0.24)',
              borderBottomColor: spec.rimColors[3],
            },
            { borderRadius: effectiveRadius || borderRadius },
            style,
          ]}
        >
          {canRefract && (
            <Canvas style={StyleSheet.absoluteFill} pointerEvents="none">
              <Fill>
                {usePhotoShader && env.wallpaperImage ? (
                  <Shader
                    source={LIQUID_GLASS_PHOTO_EFFECT!}
                    uniforms={{
                      imageSize: [
                        env.wallpaperImage.width(),
                        env.wallpaperImage.height(),
                      ],
                      cardSize: [frame.width, frame.height],
                      cardOrigin: [relOriginX, relOriginY],
                      screenSize: activeScreenSize,
                      radius: effectiveRadius,
                      parallaxX: 0,
                      tintAlpha: spec.shaderTintAlpha,
                      heroMode: env.heroMode ? 1 : 0,
                      heroRect: activeHeroRect,
                    }}
                  >
                    <ImageShader
                      image={env.wallpaperImage}
                      fit="fill"
                      x={0}
                      y={0}
                      width={env.wallpaperImage.width()}
                      height={env.wallpaperImage.height()}
                    />
                  </Shader>
                ) : (
                  <Shader
                    source={LIQUID_GLASS_PROCEDURAL_EFFECT!}
                    uniforms={{
                      cardSize: [frame.width, frame.height],
                      cardOrigin: [relOriginX, relOriginY],
                      screenSize: activeScreenSize,
                      radius: effectiveRadius,
                      preset: backdropModeToPresetIndex(env.backdropMode),
                      parallaxX: 0,
                      tintAlpha: spec.shaderTintAlpha,
                    }}
                  />
                )}
              </Fill>
            </Canvas>
          )}
          <View style={[styles.content, contentStyle]}>{children}</View>
        </View>
      );
    }

    // Crystal-Clear Glass Path (no milky white tint — preserves rich underlying colors)
    return (
      <View
        style={[
          styles.container,
          {
            borderRadius,
            borderWidth: spec.rimWidth,
            borderTopColor: spec.rimColors[0],
            borderLeftColor: 'rgba(255, 255, 255, 0.50)',
            borderRightColor: 'rgba(255, 255, 255, 0.24)',
            borderBottomColor: spec.rimColors[3],
          },
          style,
        ]}
      >
        {blurEnabled && resolvedTarget && (
          <BlurView
            blurTarget={resolvedTarget}
            blurMethod="dimezisBlurViewSdk31Plus"
            intensity={spec.blurIntensity}
            blurReductionFactor={spec.blurReduction}
            tint="default"
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          />
        )}

        <LinearGradient
          colors={spec.fillColors}
          locations={[0, 0.5, 1]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />

        <LinearGradient
          colors={[spec.innerGlowColor, 'rgba(255, 255, 255, 0)']}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 0.35 }}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />

        <LinearGradient
          colors={['rgba(255, 255, 255, 0)', spec.bottomCausticColor]}
          start={{ x: 0.5, y: 0.72 }}
          end={{ x: 0.5, y: 1 }}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />

        <View style={[styles.content, contentStyle]}>{children}</View>
      </View>
    );
  }
);

const styles = StyleSheet.create({
  container: {
    overflow: 'hidden',
    position: 'relative',
    backgroundColor: 'rgba(255, 255, 255, 0.02)',
  },
  content: {
    position: 'relative',
    zIndex: 1,
  },
});
