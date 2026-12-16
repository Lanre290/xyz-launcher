import React, { useEffect, useState } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Canvas, Path } from '@shopify/react-native-skia';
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

const RING_SIZE = 44;
const STROKE_WIDTH = 4;
const CX = RING_SIZE / 2;
const CY = RING_SIZE / 2;
const RADIUS = (RING_SIZE - STROKE_WIDTH - 2) / 2;
// Full circular SVG path starting at 12 o'clock (clockwise)
const RING_SVG_PATH = `M ${CX} ${CY - RADIUS} A ${RADIUS} ${RADIUS} 0 1 1 ${(CX - 0.01).toFixed(2)} ${CY - RADIUS}`;

export const ChargingRingToast: React.FC<ChargingRingToastProps> = React.memo(
  ({ triggerNonce, batteryPercent, chargingType }) => {
    const insets = useSafeAreaInsets();
    const [mounted, setMounted] = useState(false);

    const enterProgress = useSharedValue(0);
    const pulseScale = useSharedValue(1);
    const boltOpacity = useSharedValue(1);

    const finishHide = () => {
      setMounted(false);
    };

    useEffect(() => {
      if (triggerNonce <= 0) return;

      setMounted(true);
      hapticLight();

      enterProgress.value = 0;
      enterProgress.value = withSpring(1, {
        damping: 16,
        stiffness: 260,
        mass: 0.78,
        overshootClamping: false,
      });

      pulseScale.value = withRepeat(
        withSequence(
          withTiming(1.12, {
            duration: 620,
            easing: Easing.inOut(Easing.ease),
          }),
          withTiming(0.96, {
            duration: 620,
            easing: Easing.inOut(Easing.ease),
          })
        ),
        -1,
        true
      );

      boltOpacity.value = withRepeat(
        withSequence(
          withTiming(0.55, { duration: 540, easing: Easing.inOut(Easing.ease) }),
          withTiming(1, { duration: 540, easing: Easing.inOut(Easing.ease) })
        ),
        -1,
        true
      );

      const dismissTimer = setTimeout(() => {
        cancelAnimation(pulseScale);
        cancelAnimation(boltOpacity);
        enterProgress.value = withTiming(
          0,
          {
            duration: 280,
            easing: Easing.bezier(0.4, 0, 0.8, 1),
          },
          (finished) => {
            if (finished) runOnJS(finishHide)();
          }
        );
      }, 3600);

      return () => {
        clearTimeout(dismissTimer);
        cancelAnimation(pulseScale);
        cancelAnimation(boltOpacity);
      };
    }, [triggerNonce, enterProgress, pulseScale, boltOpacity]);

    const cardAnimStyle = useAnimatedStyle(() => ({
      opacity: enterProgress.value,
      transform: [
        { translateY: (1 - enterProgress.value) * 38 },
        { scale: 0.82 + enterProgress.value * 0.18 },
      ],
    }));

    const ringGlowStyle = useAnimatedStyle(() => ({
      transform: [{ scale: pulseScale.value }],
      opacity: 0.42 + (pulseScale.value - 0.96) * 2.2,
    }));

    const boltStyle = useAnimatedStyle(() => ({
      opacity: boltOpacity.value,
    }));

    if (!mounted) return null;

    const pct = Math.max(0, Math.min(100, batteryPercent >= 0 ? batteryPercent : 0));
    const endFraction = Math.max(0.04, Math.min(1, pct / 100));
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
            {/* MagSafe-Style Glowing Skia Ring */}
            <View style={styles.ringWrap}>
              <Animated.View style={[styles.ringGlowHalo, ringGlowStyle]} />
              <Canvas style={styles.ringCanvas}>
                <Path
                  path={RING_SVG_PATH}
                  style="stroke"
                  strokeWidth={STROKE_WIDTH}
                  color="rgba(255, 255, 255, 0.20)"
                />
                <Path
                  path={RING_SVG_PATH}
                  start={0}
                  end={endFraction}
                  style="stroke"
                  strokeWidth={STROKE_WIDTH}
                  strokeCap="round"
                  color="#4ADE80"
                />
              </Canvas>
              <Animated.View style={[styles.boltCenter, boltStyle]}>
                <Ionicons name="flash" size={16} color="#4ADE80" />
              </Animated.View>
            </View>

            {/* Percentage + Charging Label */}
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
    boxShadow: '0px 10px 24px rgba(0, 0, 0, 0.36)',
  },
  pillContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingLeft: 10,
    paddingRight: 16,
    paddingVertical: 9,
  },
  ringWrap: {
    width: RING_SIZE,
    height: RING_SIZE,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringGlowHalo: {
    position: 'absolute',
    width: RING_SIZE - 4,
    height: RING_SIZE - 4,
    borderRadius: (RING_SIZE - 4) / 2,
    backgroundColor: 'rgba(74, 222, 128, 0.24)',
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
    fontSize: 18,
    fontWeight: '700',
    color: COLORS.textPrimary,
    fontVariant: ['tabular-nums'],
    lineHeight: 21,
  },
  subText: {
    fontSize: 11,
    fontWeight: '600',
    color: '#4ADE80',
  },
});
