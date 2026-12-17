import * as Haptics from 'expo-haptics';
import { WithSpringConfig } from 'react-native-reanimated';
import type { AnimationSpeed } from '../services/layoutService';

let hapticsEnabledFlag = true;
let currentAnimationSpeed: AnimationSpeed = 'balanced';

export function setHapticsEnabled(enabled: boolean): void {
  hapticsEnabledFlag = enabled;
}

export function setAnimationSpeed(speed: AnimationSpeed): void {
  currentAnimationSpeed = speed;
}

export function getAnimationSpeed(): AnimationSpeed {
  return currentAnimationSpeed;
}

export interface PhysicsSpringConfig {
  damping: number;
  stiffness: number;
  mass: number;
  overshootClamping?: boolean;
}

/**
 * Scales a physics spring configuration according to the user's selected Animation Speed.
 */
export function scaleSpring(base: PhysicsSpringConfig): WithSpringConfig {
  'worklet';
  switch (currentAnimationSpeed) {
    case 'snappy':
      return {
        stiffness: Math.round(base.stiffness * 1.38),
        damping: Math.round(base.damping * 1.12),
        mass: Math.max(0.45, base.mass * 0.82),
        overshootClamping: base.overshootClamping,
      };
    case 'relaxed':
      return {
        stiffness: Math.round(base.stiffness * 0.72),
        damping: Math.round(base.damping * 0.9),
        mass: base.mass * 1.15,
        overshootClamping: base.overshootClamping,
      };
    case 'reduced':
      return {
        stiffness: 600,
        damping: 50,
        mass: 0.5,
        overshootClamping: true,
      };
    default:
      return base;
  }
}

/**
 * Shared physics-based spring configurations tuned for 60Hz–120Hz displays
 * (Samsung Galaxy S21 Dynamic AMOLED 2X).
 */
export const GLASS_SPRING_SNAPPY: PhysicsSpringConfig = {
  damping: 20,
  stiffness: 360,
  mass: 0.75,
  overshootClamping: false,
};

export const GLASS_SPRING_FLUID: PhysicsSpringConfig = {
  damping: 24,
  stiffness: 240,
  mass: 0.9,
  overshootClamping: false,
};

export const GLASS_SPRING_GENTLE: PhysicsSpringConfig = {
  damping: 26,
  stiffness: 180,
  mass: 1.0,
  overshootClamping: false,
};

export const ICON_PRESS_SPRING: PhysicsSpringConfig = {
  damping: 16,
  stiffness: 420,
  mass: 0.6,
  overshootClamping: false,
};

export const hapticLight = () => {
  if (!hapticsEnabledFlag) return;
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
};

export const hapticMedium = () => {
  if (!hapticsEnabledFlag) return;
  Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
};

export const hapticSelection = () => {
  if (!hapticsEnabledFlag) return;
  Haptics.selectionAsync().catch(() => {});
};
