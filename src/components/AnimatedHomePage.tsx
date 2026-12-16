import React from 'react';
import { StyleSheet } from 'react-native';
import Animated, {
  Extrapolation,
  interpolate,
  SharedValue,
  useAnimatedStyle,
} from 'react-native-reanimated';
import { PageTransitionStyle } from '../services/layoutService';

export interface AnimatedHomePageProps {
  pageIndex: number;
  screenWidth: number;
  scrollX: SharedValue<number>;
  transitionStyle: PageTransitionStyle;
  children: React.ReactNode;
}

export const AnimatedHomePage: React.FC<AnimatedHomePageProps> = React.memo(
  ({ pageIndex, screenWidth, scrollX, transitionStyle, children }) => {
    const animStyle = useAnimatedStyle(() => {
      if (transitionStyle === 'slide') {
        return {
          opacity: 1,
          transform: [{ scale: 1 }],
        };
      }

      const input = [
        (pageIndex - 1) * screenWidth,
        pageIndex * screenWidth,
        (pageIndex + 1) * screenWidth,
      ];

      if (transitionStyle === 'fade') {
        const opacity = interpolate(
          scrollX.value,
          input,
          [0.35, 1, 0.35],
          Extrapolation.CLAMP
        );
        return {
          opacity,
          transform: [{ scale: 1 }],
        };
      }

      // 'depth' — subtle iOS-like glass depth scale + soft opacity
      const scale = interpolate(
        scrollX.value,
        input,
        [0.93, 1, 0.93],
        Extrapolation.CLAMP
      );
      const opacity = interpolate(
        scrollX.value,
        input,
        [0.72, 1, 0.72],
        Extrapolation.CLAMP
      );
      return {
        opacity,
        transform: [{ scale }],
      };
    }, [pageIndex, screenWidth, transitionStyle]);

    return (
      <Animated.View
        style={[styles.page, { width: screenWidth }, animStyle]}
        renderToHardwareTextureAndroid
      >
        {children}
      </Animated.View>
    );
  }
);

const styles = StyleSheet.create({
  page: {
    flex: 1,
    paddingTop: 12,
    paddingBottom: 152,
  },
});
