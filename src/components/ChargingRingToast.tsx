import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Canvas, Path, SweepGradient, vec } from '@shopify/react-native-skia';
import { LinearGradient } from 'expo-linear-gradient';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, LiquidGlassSurface, RADII } from '../design-system';
import { ChargingType } from '../native/systemBridge';
import { hapticLight } from '../animations/springs';

export interface ChargingRingToastProps {
  /** Increments every time the device is plugged in / placed on charger */
  triggerNonce: number;
  batteryPercent: number;
  chargingType: ChargingType;
}

const RING_SIZE = 48;
const STROKE_WIDTH = 4.2;
const CX = RING_SIZE / 2;
const CY = RING_SIZE / 2;
const RADIUS = (RING_SIZE - STROKE_WIDTH - 4) / 2;
// Full circular SVG path starting at 12 o'clock (clockwise)
const RING_SVG_PATH = `M ${CX} ${CY - RADIUS} A ${RADIUS} ${RADIUS} 0 1 1 ${(CX - 0.01).toFixed(2)} ${CY - RADIUS}`;

export const ChargingRingToast: React.FC<ChargingRingToastProps> = React.memo(
  ({ triggerNonce, batteryPercent, chargingType }) => {
    const insets = useSafeAreaInsets();
    const [mounted, setMounted] = useState(false);

    const enterProgress = useSharedValue(0);
    const arcEnd = useSharedValue(0);
    const ripple1 = useSharedValue(0);
    const ripple2 = useSharedValue(0);
    const boltScale = useSharedValue(0.6);
    const sheenX = useSharedValue(-120);

    const finishHide = () => {
      setMounted(false);
    };

    const pct = Math.max(
      0,
      Math.min(100, batteryPercent >= 0 ? batteryPercent : 0)
    );
    const targetFraction = Math.max(0.05, Math.min(1, pct / 100));

    useEffect(() => {
      if (triggerNonce <= 0) return;

      setMounted(true);
      hapticLight();

      // 1. Elastic liquid pill entrance
      enterProgress.value = 0;
      enterProgress.value = withSpring(1, {
        damping: 14,
        stiffness: 250,
        mass: 0.74,
        overshootClamping: false,
      });

      // 2. Smoothly sweep the Skia charging arc from 0 -> current battery %
      arcEnd.value = 0;
      arcEnd.value = withDelay(
        110,
        withTiming(targetFraction, {
          duration: 780,
          easing: Easing.out(Easing.cubic),
        })
      );

      // 3. Staggered MagSafe energy ripples expanding outward
      ripple1.value = 0;
      ripple1.value = withRepeat(
        withTiming(1, {
          duration: 1350,
          easing: Easing.out(Easing.quad),
        }),
        -1,
        false
      );
      ripple2.value = 0;
      ripple2.value = withDelay(
        675,
        withRepeat(
          withTiming(1, {
            duration: 1350,
            easing: Easing.out(Easing.quad),
          }),
          -1,
          false
        )
      );

      // 4. Lightning bolt pop + gentle charge breathing
      boltScale.value = 0.55;
      boltScale.value = withSequence(
        withSpring(1.16, { damping: 11, stiffness: 320, mass: 0.65 }),
        withRepeat(
          withSequence(
            withTiming(0.92, {
              duration: 580,
              easing: Easing.inOut(Easing.ease),
            }),
            withTiming(1.08, {
              duration: 580,
              easing: Easing.inOut(Easing.ease),
            })
          ),
          -1,
          true
        )
      );

      // 5. Liquid glass specular sheen gliding across the pill
      sheenX.value = -120;
      sheenX.value = withDelay(
        260,
        withTiming(210, {
          duration: 820,
          easing: Easing.inOut(Easing.cubic),
        })
      );

      const dismissTimer = setTimeout(() => {
        cancelAnimation(ripple1);
        cancelAnimation(ripple2);
        cancelAnimation(boltScale);
        enterProgress.value = withTiming(
          0,
          {
            duration: 300,
            easing: Easing.bezier(0.4, 0, 0.8, 1),
          },
          (finished) => {
            if (finished) runOnJS(finishHide)();
          }
        );
      }, 3800);

      return () => {
        clearTimeout(dismissTimer);
        cancelAnimation(arcEnd);
        cancelAnimation(ripple1);
        cancelAnimation(ripple2);
        cancelAnimation(boltScale);
        cancelAnimation(sheenX);
      };
    }, [
      triggerNonce,
      targetFraction,
      enterProgress,
      arcEnd,
      ripple1,
      ripple2,
      boltScale,
      sheenX,
    ]);

    const cardAnimStyle = useAnimatedStyle(() => ({
      opacity: interpolate(enterProgress.value, [0, 0.35, 1], [0, 0.9, 1]),
      transform: [
        { translateY: (1 - enterProgress.value) * 42 },
        { translateX: (1 - enterProgress.value) * 14 },
        { scale: 0.78 + enterProgress.value * 0.22 },
      ],
    }));

    const ripple1Style = useAnimatedStyle(() => ({
      transform: [{ scale: 0.72 + ripple1.value * 0.78 }],
      opacity: (1 - ripple1.value) * 0.55,
    }));

    const ripple2Style = useAnimatedStyle(() => ({
      transform: [{ scale: 0.72 + ripple2.value * 0.78 }],
      opacity: (1 - ripple2.value) * 0.45,
    }));

    const boltStyle = useAnimatedStyle(() => ({
      transform: [{ scale: boltScale.value }],
    }));

    const sheenStyle = useAnimatedStyle(() => ({
      transform: [{ translateX: sheenX.value }, { skewX: '-22deg' }],
    }));

    if (!mounted) return null;

    const label =
      chargingType === 'wireless'
        ? 'Wireless'
        : chargingType === 'usb'
          ? 'USB Charge'
          : 'Charging';

    return (
      <View
        style={[
          styles.fixedAnchor,
          { bottom: Math.max(insets.bottom, 16) + 28 },
        ]}
        pointerEvents="none"
      >
        <Animated.View style={cardAnimStyle}>
          <LiquidGlassSurface
            variant="dock"
            borderRadius={RADII.pill}
            refract
            style={styles.pillShadow}
            contentStyle={styles.pillContent}
          >
            {/* Gliding Liquid Glass Specular Sheen */}
            <Animated.View style={[styles.sheenWrap, sheenStyle]} pointerEvents="none">
              <LinearGradient
                colors={[
                  'rgba(255,255,255,0)',
                  'rgba(255,255,255,0.28)',
                  'rgba(255,255,255,0)',
                ]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 0 }}
                style={StyleSheet.absoluteFill}
              />
            </Animated.View>

            {/* MagSafe-Style Glowing Skia Ring + Staggered Ripples */}
            <View style={styles.ringWrap}>
              <Animated.View style={[styles.rippleRing, ripple1Style]} />
              <Animated.View style={[styles.rippleRing, ripple2Style]} />

              <Canvas style={styles.ringCanvas}>
                <Path
                  path={RING_SVG_PATH}
                  style="stroke"
                  strokeWidth={STROKE_WIDTH}
                  color="rgba(255, 255, 255, 0.18)"
                />
                <Path
                  path={RING_SVG_PATH}
                  start={0}
                  end={arcEnd}
                  style="stroke"
                  strokeWidth={STROKE_WIDTH}
                  strokeCap="round"
                >
                  <SweepGradient
                    c={vec(CX, CY)}
                    colors={['#22C55E', '#4ADE80', '#A7F3D0', '#4ADE80']}
                  />
                </Path>
              </Canvas>

              <Animated.View style={[styles.boltCenter, boltStyle]}>
                <Ionicons name="flash" size={17} color="#86EFAC" />
              </Animated.View>
            </View>

            {/* Live Battery Percentage + Charging Label */}
            <View style={styles.textCol}>
              <Text style={styles.pctText}>{pct}%</Text>
              <Text style={styles.subText}>{label}</Text>
            </View>
          </LiquidGlassSurface>
        </Animated.View>
      </View>
    );
  }
);

const styles = StyleSheet.create({
  fixedAnchor: {
    position: 'absolute',
    right: 18,
    zIndex: 120,
    elevation: 28,
  },
  pillShadow: {
    boxShadow: '0px 12px 26px rgba(0, 0, 0, 0.38)',
  },
  pillContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingLeft: 10,
    paddingRight: 18,
    paddingVertical: 10,
    overflow: 'hidden',
  },
  sheenWrap: {
    position: 'absolute',
    top: -10,
    bottom: -10,
    width: 64,
  },
  ringWrap: {
    width: RING_SIZE,
    height: RING_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  rippleRing: {
    position: 'absolute',
    width: RING_SIZE - 6,
    height: RING_SIZE - 6,
    borderRadius: (RING_SIZE - 6) / 2,
    borderWidth: 1.5,
    borderColor: '#4ADE80',
    backgroundColor: 'rgba(74, 222, 128, 0.14)',
  },
  ringCanvas: {
    width: RING_SIZE,
    height: RING_SIZE,
  },
  boltCenter: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'center',
  },
  textCol: {
    justifyContent: 'center',
  },
  pctText: {
    fontSize: 19,
    fontWeight: '700',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
    lineHeight: 22,
  },
  subText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#86EFAC',
  },
});
