import React, { useEffect, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { BlurView } from 'expo-blur';
import Animated, {
  Easing,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import {
  BlurTargetRef,
  COLORS,
  LiquidGlassSurface,
  RADII,
  SPACING,
} from '../design-system';
import { openDefaultLauncherSettings } from '../native/launcherBridge';
import { NotificationsBridge } from '../native/systemBridge';
import { hapticLight, hapticSelection } from '../animations/springs';

export interface OnboardingGuideModalProps {
  visible: boolean;
  blurTarget?: BlurTargetRef;
  isDefaultLauncher: boolean;
  nativeAvailable: boolean;
  onClose: () => void;
}

interface GuideStep {
  icon: keyof typeof Ionicons.glyphMap;
  accent: string;
  title: string;
  body: string;
  tip: string;
  actionLabel?: string;
  onAction?: () => void;
}

export const OnboardingGuideModal: React.FC<OnboardingGuideModalProps> = ({
  visible,
  blurTarget,
  isDefaultLauncher,
  nativeAvailable,
  onClose,
}) => {
  const [step, setStep] = useState(0);
  const [mounted, setMounted] = useState(visible);
  const progress = useSharedValue(0);

  useEffect(() => {
    if (visible) {
      setStep(0);
      setMounted(true);
      progress.value = 0;
      progress.value = withTiming(1, {
        duration: 280,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
      });
    } else if (mounted) {
      progress.value = withTiming(
        0,
        {
          duration: 190,
          easing: Easing.bezier(0.4, 0, 0.8, 1),
        },
        (finished) => {
          if (finished) {
            runOnJS(setMounted)(false);
          }
        }
      );
    }
  }, [visible, mounted, progress]);

  const backdropStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
  }));

  const cardStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
    transform: [{ scale: 0.92 + progress.value * 0.08 }],
  }));

  const steps: GuideStep[] = [
    {
      icon: 'sparkles',
      accent: '#64D2FF',
      title: 'Welcome to xyz',
      body: 'Swipe left across your Home pages to reach the auto-organised App Library. Long-press any app to pin it to the Dock, create a Folder, or view App Info.',
      tip: 'Tap the floating Search pill above the dock anytime to instantly find and launch apps.',
      actionLabel:
        nativeAvailable && !isDefaultLauncher
          ? 'Set as Default Home App'
          : undefined,
      onAction: () => {
        hapticLight();
        openDefaultLauncherSettings();
      },
    },
    {
      icon: 'options',
      accent: '#0A84FF',
      title: 'Multi-Page Control Centre',
      body: 'Swipe down on the right half of the screen (or tap the right Liquid Glass widget) to open Control Centre.',
      tip: 'Swipe vertically inside Control Centre to jump between Controls, Now Playing, and Connectivity — or tap + to drag-reorder & resize tiles.',
    },
    {
      icon: 'notifications',
      accent: '#30D158',
      title: 'Notifications & Live Media',
      body: 'Swipe down on the left half (or tap the Clock widget) to open the Notification Cover with grouped alerts and live media controls.',
      tip: 'Tap any notification to open it directly, or tap Now Playing to jump straight into Spotify / YouTube.',
      actionLabel: nativeAvailable ? 'Enable Notification Access' : undefined,
      onAction: () => {
        hapticLight();
        NotificationsBridge.openAccessSettings();
      },
    },
    {
      icon: 'color-palette',
      accent: '#FF9F0A',
      title: 'Customise Your Liquid Glass',
      body: 'Tap Theme on Page 1 to switch between Liquid Ocean, Warm Taupe, or your own photo wallpaper with real curved-edge glass refraction.',
      tip: 'You can reopen this guide anytime from Theme → How to Use.',
    },
  ];

  const current = steps[step] ?? steps[0];
  const isLast = step === steps.length - 1;

  if (!mounted) return null;

  return (
    <Animated.View
      style={[styles.overlayRoot, backdropStyle]}
      pointerEvents={visible ? 'auto' : 'none'}
      renderToHardwareTextureAndroid
    >
      {blurTarget && (
        <BlurView
          blurTarget={blurTarget}
          blurMethod="dimezisBlurViewSdk31Plus"
          intensity={72}
          blurReductionFactor={2}
          tint="dark"
          style={StyleSheet.absoluteFill}
        />
      )}

      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <Animated.View
          style={[styles.cardWrap, cardStyle]}
          onStartShouldSetResponder={() => true}
        >
          <LiquidGlassSurface
            variant="clear"
            borderRadius={34}
            blurEnabled={false}
            contentStyle={styles.cardContent}
          >
            {/* Top Skip / Step Counter */}
            <View style={styles.topRow}>
              <Text style={styles.stepCounter}>
                {step + 1} of {steps.length}
              </Text>
              <Pressable
                onPress={() => {
                  hapticLight();
                  onClose();
                }}
                hitSlop={10}
              >
                <Text style={styles.skipText}>Skip</Text>
              </Pressable>
            </View>

            {/* Hero Icon */}
            <View
              style={[
                styles.heroCircle,
                { backgroundColor: `${current.accent}28`, borderColor: `${current.accent}88` },
              ]}
            >
              <Ionicons name={current.icon} size={34} color={current.accent} />
            </View>

            <Text style={styles.title}>{current.title}</Text>
            <Text style={styles.body}>{current.body}</Text>

            <View style={styles.tipBox}>
              <Ionicons
                name="bulb-outline"
                size={15}
                color={COLORS.textSecondary}
              />
              <Text style={styles.tipText}>{current.tip}</Text>
            </View>

            {current.actionLabel && current.onAction && (
              <Pressable
                onPress={current.onAction}
                style={styles.secondaryActionBtn}
              >
                <Text style={styles.secondaryActionText}>
                  {current.actionLabel}
                </Text>
                <Ionicons
                  name="open-outline"
                  size={15}
                  color={COLORS.textPrimary}
                />
              </Pressable>
            )}

            {/* Progress Dots */}
            <View style={styles.dotsRow}>
              {steps.map((_, i) => (
                <View
                  key={`guide-dot-${i}`}
                  style={[styles.dot, i === step && styles.dotActive]}
                />
              ))}
            </View>

            {/* Back / Next / Get Started Row */}
            <View style={styles.footerRow}>
              {step > 0 ? (
                <Pressable
                  onPress={() => {
                    hapticSelection();
                    setStep((s) => Math.max(0, s - 1));
                  }}
                  style={styles.backBtn}
                >
                  <Text style={styles.backText}>Back</Text>
                </Pressable>
              ) : (
                <View style={styles.backPlaceholder} />
              )}

              <Pressable
                onPress={() => {
                  hapticSelection();
                  if (isLast) {
                    onClose();
                  } else {
                    setStep((s) => Math.min(steps.length - 1, s + 1));
                  }
                }}
                style={styles.primaryBtn}
              >
                <Text style={styles.primaryBtnText}>
                  {isLast ? 'Get Started' : 'Next'}
                </Text>
                <Ionicons
                  name={isLast ? 'checkmark' : 'arrow-forward'}
                  size={16}
                  color="#1C1C1E"
                />
              </Pressable>
            </View>
          </LiquidGlassSurface>
        </Animated.View>
      </View>
    </Animated.View>
  );
};

const styles = StyleSheet.create({
  overlayRoot: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 130,
    elevation: 28,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 12, 24, 0.42)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.lg,
  },
  cardWrap: {
    width: '100%',
    maxWidth: 360,
  },
  cardContent: {
    padding: 22,
    alignItems: 'center',
    gap: 14,
  },
  topRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  stepCounter: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textMuted,
  },
  skipText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  heroCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  title: {
    fontSize: 21,
    fontWeight: '700',
    letterSpacing: -0.3,
    color: COLORS.textPrimary,
    textAlign: 'center',
  },
  body: {
    fontSize: 14,
    lineHeight: 20,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  tipBox: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
    borderRadius: 16,
    padding: 12,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.24)',
  },
  tipText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
    color: COLORS.textSecondary,
  },
  secondaryActionBtn: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingVertical: 11,
    borderRadius: 16,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.36)',
  },
  secondaryActionText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  dotsRow: {
    flexDirection: 'row',
    gap: 7,
    marginTop: 2,
  },
  dot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.32)',
  },
  dotActive: {
    width: 18,
    backgroundColor: '#FFFFFF',
  },
  footerRow: {
    width: '100%',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  backBtn: {
    paddingVertical: 10,
    paddingHorizontal: 14,
  },
  backPlaceholder: {
    width: 60,
  },
  backText: {
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  primaryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
    paddingHorizontal: 20,
    paddingVertical: 11,
    borderRadius: RADII.pill,
  },
  primaryBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: '#1C1C1E',
  },
});
