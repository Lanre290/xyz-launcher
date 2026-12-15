import React, { useEffect } from 'react';
import { StyleSheet, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { LiquidGlassSurface } from '../design-system';
import { GLASS_SPRING_SNAPPY, hapticLight } from '../animations/springs';

export interface GlassVerticalSliderProps {
  value: number; // 0..1
  iconName: keyof typeof Ionicons.glyphMap;
  iconColor?: string;
  height?: number;
  width?: number;
  onChange: (value: number) => void;
}

export const GlassVerticalSlider: React.FC<GlassVerticalSliderProps> =
  React.memo(
    ({
      value,
      iconName,
      iconColor = '#1C1C1E',
      height = 166,
      width = 74,
      onChange,
    }) => {
      const level = useSharedValue(Math.max(0, Math.min(1, value)));
      const startLevel = useSharedValue(value);
      const isDragging = useSharedValue(false);
      const lastEmitted = useSharedValue(value);

      useEffect(() => {
        if (!isDragging.value) {
          level.value = withSpring(
            Math.max(0, Math.min(1, value)),
            GLASS_SPRING_SNAPPY
          );
        }
      }, [value, isDragging, level]);

      const emitValue = (v: number) => {
        onChange(v);
      };

      const pan = Gesture.Pan()
        .onBegin(() => {
          isDragging.value = true;
          startLevel.value = level.value;
          runOnJS(hapticLight)();
        })
        .onUpdate((e) => {
          const delta = -e.translationY / height;
          const next = Math.max(0, Math.min(1, startLevel.value + delta));
          level.value = next;
          if (Math.abs(next - lastEmitted.value) >= 0.03) {
            lastEmitted.value = next;
            runOnJS(emitValue)(next);
          }
        })
        .onFinalize(() => {
          isDragging.value = false;
          lastEmitted.value = level.value;
          runOnJS(emitValue)(level.value);
        });

      const tap = Gesture.Tap().onEnd((e) => {
        const next = Math.max(0, Math.min(1, 1 - e.y / height));
        level.value = withSpring(next, GLASS_SPRING_SNAPPY);
        lastEmitted.value = next;
        runOnJS(hapticLight)();
        runOnJS(emitValue)(next);
      });

      const composed = Gesture.Race(pan, tap);

      const fillStyle = useAnimatedStyle(() => ({
        height: `${Math.round(level.value * 100)}%`,
      }));

      const scaleStyle = useAnimatedStyle(() => ({
        transform: [
          {
            scale: withSpring(isDragging.value ? 1.04 : 1, GLASS_SPRING_SNAPPY),
          },
        ],
      }));

      return (
        <View
          style={{ width, height }}
          onStartShouldSetResponder={() => true}
        >
          <GestureDetector gesture={composed}>
            <Animated.View style={[scaleStyle, { width, height }]}>
              <LiquidGlassSurface
                variant="control"
                borderRadius={width / 2}
                blurEnabled={false}
                style={[styles.shell, { width, height }]}
                contentStyle={styles.inner}
              >
                <Animated.View style={[styles.fill, fillStyle]} />
                <View style={styles.iconWrap} pointerEvents="none">
                  <Ionicons name={iconName} size={24} color={iconColor} />
                </View>
              </LiquidGlassSurface>
            </Animated.View>
          </GestureDetector>
        </View>
      );
    }
  );

const styles = StyleSheet.create({
  shell: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.26,
    shadowRadius: 16,
    elevation: 8,
  },
  inner: {
    flex: 1,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  fill: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
  },
  iconWrap: {
    marginBottom: 16,
    zIndex: 2,
  },
});
