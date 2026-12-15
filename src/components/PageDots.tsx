import React from 'react';
import { Dimensions, StyleSheet, View } from 'react-native';
import Animated, {
  Extrapolation,
  SharedValue,
  interpolate,
  useAnimatedStyle,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../design-system';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

interface AnimatedDotProps {
  index: number;
  isLibrary: boolean;
  scrollX: SharedValue<number>;
}

const AnimatedDot: React.FC<AnimatedDotProps> = React.memo(
  ({ index, isLibrary, scrollX }) => {
    const style = useAnimatedStyle(() => {
      const center = index * SCREEN_WIDTH;
      const dist = Math.abs(scrollX.value - center);
      const opacity = interpolate(
        dist,
        [0, SCREEN_WIDTH * 0.7],
        [1, 0.36],
        Extrapolation.CLAMP
      );
      const scale = interpolate(
        dist,
        [0, SCREEN_WIDTH * 0.7],
        [1.18, 0.92],
        Extrapolation.CLAMP
      );
      return {
        opacity,
        transform: [{ scale }],
      };
    }, [index]);

    if (isLibrary) {
      return (
        <Animated.View style={style}>
          <Ionicons name="grid" size={9} color={COLORS.textPrimary} />
        </Animated.View>
      );
    }

    return <Animated.View style={[styles.dot, style]} />;
  }
);

export interface PageDotsProps {
  totalPages: number;
  appLibraryIndex: number;
  scrollX: SharedValue<number>;
}

/**
 * UI-thread page indicator dots driven directly by scrollX.
 * Causes zero React re-renders during horizontal swiping.
 */
export const PageDots: React.FC<PageDotsProps> = React.memo(
  ({ totalPages, appLibraryIndex, scrollX }) => (
    <View style={styles.row}>
      {Array.from({ length: totalPages }).map((_, idx) => (
        <AnimatedDot
          key={`dot-${idx}`}
          index={idx}
          isLibrary={idx === appLibraryIndex}
          scrollX={scrollX}
        />
      ))}
    </View>
  )
);

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: COLORS.textPrimary,
  },
});
