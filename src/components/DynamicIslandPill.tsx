import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Image,
  LayoutChangeEvent,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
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
import { Ionicons } from '@expo/vector-icons';
import { COLORS } from '../design-system';
import { IslandActivity, IslandActivityKind } from '../hooks/useDynamicIsland';
import {
  getAnimationSpeed,
  hapticLight,
  hapticSelection,
  scaleSpring,
} from '../animations/springs';

export interface DynamicIslandPillProps {
  activities: IslandActivity[];
  topOffset?: number;
  hasQuickTimer?: boolean;
  quickTimerPaused?: boolean;
  onStartQuickTimer?: (minutes: number) => void;
  onTogglePauseQuickTimer?: () => void;
  onAddQuickTimerMinute?: () => void;
  onCancelQuickTimer?: () => void;
  onPlayPause: () => void;
  onNextTrack: () => void;
  onPreviousTrack: () => void;
  onSeekTo?: (positionMs: number) => void;
  onToggleDnd?: () => void;
  onCycleRingerMode?: () => void;
  onOpenAudioOutput?: () => void;
  onOpenActivity: (activity: IslandActivity) => void;
  onOpenAppPackage?: (packageName: string) => void;
}

const COMPACT_HEIGHT = 36;
const TOAST_WIDTH = 322;
const TOAST_HEIGHT = 60;
const EXPANDED_WIDTH = 344;

const ISLAND_SPRING = {
  damping: 20,
  stiffness: 290,
  mass: 0.76,
  overshootClamping: false,
};

function getCompactWidth(kind?: IslandActivityKind): number {
  switch (kind) {
    case 'media':
      return 178;
    case 'low-battery':
    case 'dnd':
    case 'bluetooth':
    case 'screen-recording':
      return 222;
    case 'call':
    case 'navigation':
    case 'quick-timer':
    case 'timer':
    case 'charging':
    case 'silent':
      return 204;
    default:
      return 190;
  }
}

function getExpandedMetrics(
  kind?: IslandActivityKind,
  hasMediaScrub?: boolean
): { width: number; height: number; radius: number } {
  switch (kind) {
    case 'media':
      return {
        width: EXPANDED_WIDTH,
        height: hasMediaScrub ? 190 : 158,
        radius: 38,
      };
    case 'quick-timer':
    case 'timer':
      return { width: EXPANDED_WIDTH, height: 92, radius: 46 };
    case 'call':
      return { width: EXPANDED_WIDTH, height: 88, radius: 44 };
    case 'screen-recording':
      return { width: EXPANDED_WIDTH, height: 84, radius: 42 };
    case 'navigation':
      return { width: EXPANDED_WIDTH, height: 94, radius: 34 };
    case 'bluetooth':
      return { width: EXPANDED_WIDTH, height: 84, radius: 42 };
    case 'dnd':
    case 'charging':
    case 'low-battery':
      return { width: EXPANDED_WIDTH, height: 76, radius: 38 };
    case 'silent':
      return { width: 280, height: 64, radius: 32 };
    default:
      return { width: EXPANDED_WIDTH, height: 112, radius: 36 };
  }
}

function formatElapsed(whenTime?: number): string {
  if (!whenTime || whenTime <= 0) return '0:00';
  const diffSec = Math.max(
    0,
    Math.round(Math.abs(Date.now() - whenTime) / 1000)
  );
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

function formatCountdown(endMs?: number, pausedRemainingMs?: number): string {
  const remMs =
    pausedRemainingMs !== undefined
      ? pausedRemainingMs
      : endMs
        ? Math.max(0, endMs - Date.now())
        : 0;
  const diffSec = Math.max(0, Math.ceil(remMs / 1000));
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

function formatMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

/**
 * Iconic Apple 6-Bar Spectrum Audio Waveform (Coral/Pink/Amber for Music,
 * Green for Calls, Crimson for Screen/Voice Recording).
 */
const AudioWaveform: React.FC<{
  active: boolean;
  palette?: 'music' | 'call' | 'recording';
  size?: 'compact' | 'expanded';
}> = React.memo(({ active, palette = 'music', size = 'compact' }) => {
  const b1 = useSharedValue(0.32);
  const b2 = useSharedValue(0.76);
  const b3 = useSharedValue(0.48);
  const b4 = useSharedValue(0.92);
  const b5 = useSharedValue(0.55);
  const b6 = useSharedValue(0.36);

  useEffect(() => {
    const bars = [b1, b2, b3, b4, b5, b6];
    const durations = [320, 260, 390, 240, 350, 295];
    const highs = [0.85, 1.0, 0.78, 1.0, 0.88, 0.72];
    const lows = [0.24, 0.34, 0.22, 0.36, 0.26, 0.22];

    if (active && getAnimationSpeed() !== 'reduced') {
      bars.forEach((sv, idx) => {
        sv.value = withRepeat(
          withSequence(
            withTiming(highs[idx], {
              duration: durations[idx],
              easing: Easing.inOut(Easing.ease),
            }),
            withTiming(lows[idx], {
              duration: durations[idx],
              easing: Easing.inOut(Easing.ease),
            })
          ),
          -1,
          true
        );
      });
    } else {
      bars.forEach((sv, idx) => {
        cancelAnimation(sv);
        sv.value = withTiming(idx % 2 === 0 ? 0.32 : 0.48, { duration: 180 });
      });
    }
    return () => {
      bars.forEach((sv) => cancelAnimation(sv));
    };
  }, [active, b1, b2, b3, b4, b5, b6]);

  const colors =
    palette === 'call'
      ? ['#30D158', '#4ADE80', '#86EFAC', '#4ADE80', '#30D158', '#22C55E']
      : palette === 'recording'
        ? ['#FF453A', '#FF6961', '#FF453A', '#FF6961', '#FF453A', '#FF3B30']
        : ['#FF5E7E', '#FF8A65', '#FF6B9D', '#C084FC', '#F472B6', '#FF758F'];

  const maxH = size === 'expanded' ? 22 : 16;
  const barW = size === 'expanded' ? 2.8 : 2.3;

  const s1 = useAnimatedStyle(() => ({ transform: [{ scaleY: b1.value }] }));
  const s2 = useAnimatedStyle(() => ({ transform: [{ scaleY: b2.value }] }));
  const s3 = useAnimatedStyle(() => ({ transform: [{ scaleY: b3.value }] }));
  const s4 = useAnimatedStyle(() => ({ transform: [{ scaleY: b4.value }] }));
  const s5 = useAnimatedStyle(() => ({ transform: [{ scaleY: b5.value }] }));
  const s6 = useAnimatedStyle(() => ({ transform: [{ scaleY: b6.value }] }));
  const barStyles = [s1, s2, s3, s4, s5, s6];

  return (
    <View style={[styles.waveWrap, { height: maxH }]}>
      {barStyles.map((st, idx) => (
        <Animated.View
          key={idx}
          style={[
            styles.waveBar,
            {
              width: barW,
              height: maxH,
              backgroundColor: colors[idx],
            },
            st,
          ]}
        />
      ))}
    </View>
  );
});

/** Sculpted Apple Horizontal Battery Pill Gauge (Low Battery / Charging) */
const AppleBatteryGauge: React.FC<{
  percent: number;
  color: string;
  compact?: boolean;
}> = React.memo(({ percent, color, compact = false }) => {
  const clamped = Math.max(6, Math.min(100, percent >= 0 ? percent : 50));
  const w = compact ? 26 : 36;
  const h = compact ? 13 : 18;
  return (
    <View style={styles.battGaugeRow}>
      <View
        style={[
          styles.battBody,
          {
            width: w,
            height: h,
            borderRadius: h * 0.34,
            borderColor: `${color}66`,
          },
        ]}
      >
        <View
          style={[
            styles.battFill,
            {
              width: `${clamped}%`,
              backgroundColor: color,
              borderRadius: h * 0.24,
            },
          ]}
        />
      </View>
      <View
        style={[
          styles.battNub,
          {
            height: h * 0.44,
            backgroundColor: `${color}88`,
          },
        ]}
      />
    </View>
  );
});

export const DynamicIslandPill: React.FC<DynamicIslandPillProps> = React.memo(
  ({
    activities,
    topOffset = 10,
    quickTimerPaused = false,
    onTogglePauseQuickTimer,
    onAddQuickTimerMinute,
    onCancelQuickTimer,
    onPlayPause,
    onNextTrack,
    onPreviousTrack,
    onSeekTo,
    onToggleDnd,
    onCycleRingerMode,
    onOpenAudioOutput,
    onOpenActivity,
    onOpenAppPackage,
  }) => {
    const [expanded, setExpanded] = useState(false);
    const [selectedIdx, setSelectedIdx] = useState(0);
    const [, setTick] = useState(0);
    const [livePosMs, setLivePosMs] = useState(0);
    const [scrubWidth, setScrubWidth] = useState(210);
    const [isScrubbing, setIsScrubbing] = useState(false);

    const widthVal = useSharedValue(184);
    const heightVal = useSharedValue(COMPACT_HEIGHT);
    const radiusVal = useSharedValue(20);
    const swipeNudgeX = useSharedValue(0);
    const swipeNudgeY = useSharedValue(0);

    const hasToast = activities[0]?.kind === 'notification-toast';
    const safeIdx = hasToast
      ? 0
      : activities.length > 0
        ? Math.min(selectedIdx, activities.length - 1)
        : 0;
    const active = activities[safeIdx] ?? null;
    const secondary =
      !expanded && !hasToast && activities.length > 1
        ? activities[(safeIdx + 1) % activities.length]
        : null;
    const isToastBanner = !expanded && active?.kind === 'notification-toast';

    useEffect(() => {
      if (!active && expanded) {
        setExpanded(false);
      }
    }, [active, expanded]);

    const hasMediaScrub = Boolean(
      active?.kind === 'media' && (active.durationMs ?? 0) > 0
    );

    useEffect(() => {
      if (!isScrubbing) {
        setLivePosMs(active?.positionMs ?? 0);
      }
    }, [active?.positionMs, active?.title, isScrubbing]);

    useEffect(() => {
      if (!expanded || !hasMediaScrub || !active?.isPlaying || isScrubbing) {
        return;
      }
      const dur = active?.durationMs ?? 0;
      const t = setInterval(() => {
        setLivePosMs((p) => Math.min(dur, p + 1000));
      }, 1000);
      return () => clearInterval(t);
    }, [
      expanded,
      hasMediaScrub,
      active?.isPlaying,
      active?.durationMs,
      isScrubbing,
    ]);

    const handleScrubAtX = useCallback(
      (x: number, commit: boolean) => {
        const dur = active?.durationMs ?? 0;
        if (dur <= 0) return;
        const ratio = Math.max(0, Math.min(1, x / Math.max(1, scrubWidth)));
        const targetMs = Math.round(ratio * dur);
        setLivePosMs(targetMs);
        if (commit) {
          setIsScrubbing(false);
          hapticSelection();
          onSeekTo?.(targetMs);
        }
      },
      [active?.durationMs, scrubWidth, onSeekTo]
    );

    const mediaScrubGesture = useMemo(() => {
      const pan = Gesture.Pan()
        .minDistance(1)
        .onBegin((e) => {
          runOnJS(setIsScrubbing)(true);
          runOnJS(handleScrubAtX)(e.x, false);
        })
        .onUpdate((e) => {
          runOnJS(handleScrubAtX)(e.x, false);
        })
        .onEnd((e) => {
          runOnJS(handleScrubAtX)(e.x, true);
        })
        .onFinalize(() => {
          runOnJS(setIsScrubbing)(false);
        });
      const tap = Gesture.Tap().onEnd((e) => {
        runOnJS(handleScrubAtX)(e.x, true);
      });
      return Gesture.Simultaneous(pan, tap);
    }, [handleScrubAtX]);

    useEffect(() => {
      const spring = scaleSpring(ISLAND_SPRING);
      if (expanded && active) {
        const m = getExpandedMetrics(active.kind, hasMediaScrub);
        widthVal.value = withSpring(m.width, spring);
        heightVal.value = withSpring(m.height, spring);
        radiusVal.value = withSpring(m.radius, spring);
      } else if (isToastBanner) {
        widthVal.value = withSpring(TOAST_WIDTH, spring);
        heightVal.value = withSpring(TOAST_HEIGHT, spring);
        radiusVal.value = withSpring(28, spring);
      } else {
        widthVal.value = withSpring(getCompactWidth(active?.kind), spring);
        heightVal.value = withSpring(COMPACT_HEIGHT, spring);
        radiusVal.value = withSpring(20, spring);
      }
    }, [
      expanded,
      isToastBanner,
      active?.kind,
      hasMediaScrub,
      widthVal,
      heightVal,
      radiusVal,
    ]);

    const needsLiveTick = Boolean(
      active?.usesChronometer ||
        (active?.countdownEndMs && active?.pausedRemainingMs === undefined)
    );
    useEffect(() => {
      if (!needsLiveTick) return;
      const interval = setInterval(() => setTick((t) => t + 1), 1000);
      return () => clearInterval(interval);
    }, [needsLiveTick]);

    const stepActivity = useCallback(
      (dir: 1 | -1, axis: 'x' | 'y' = 'x') => {
        if (activities.length <= 1) return;
        hapticSelection();
        setSelectedIdx(
          (i) => (i + dir + activities.length) % activities.length
        );
        const springCfg = scaleSpring(ISLAND_SPRING);
        if (axis === 'y') {
          swipeNudgeY.value = dir * -14;
          swipeNudgeY.value = withSpring(0, springCfg);
        } else {
          swipeNudgeX.value = dir * -10;
          swipeNudgeX.value = withSpring(0, springCfg);
        }
      },
      [activities.length, swipeNudgeX, swipeNudgeY]
    );

    const handleCompactTap = useCallback(() => {
      if (!active) return;
      hapticLight();
      if (active.kind === 'notification-toast') {
        onOpenActivity(active);
        return;
      }
      setExpanded((prev) => !prev);
    }, [active, onOpenActivity]);

    const compactGesture = useMemo(() => {
      const springCfg = scaleSpring(ISLAND_SPRING);
      const pan = Gesture.Pan()
        .enabled(!expanded && activities.length > 1)
        .minDistance(10)
        .onUpdate((e) => {
          if (Math.abs(e.translationY) > Math.abs(e.translationX)) {
            swipeNudgeY.value = Math.max(-18, Math.min(18, e.translationY * 0.4));
            swipeNudgeX.value = 0;
          } else {
            swipeNudgeX.value = Math.max(-22, Math.min(22, e.translationX * 0.4));
            swipeNudgeY.value = 0;
          }
        })
        .onEnd((e) => {
          const vertical = Math.abs(e.translationY) >= Math.abs(e.translationX);
          if (vertical) {
            if (e.translationY < -18 || e.velocityY < -350) {
              runOnJS(stepActivity)(1, 'y');
            } else if (e.translationY > 18 || e.velocityY > 350) {
              runOnJS(stepActivity)(-1, 'y');
            } else {
              swipeNudgeY.value = withSpring(0, springCfg);
            }
          } else if (e.translationX < -22 || e.velocityX < -350) {
            runOnJS(stepActivity)(1, 'x');
          } else if (e.translationX > 22 || e.velocityX > 350) {
            runOnJS(stepActivity)(-1, 'x');
          } else {
            swipeNudgeX.value = withSpring(0, springCfg);
          }
        })
        .onFinalize(() => {
          swipeNudgeX.value = withSpring(0, springCfg);
          swipeNudgeY.value = withSpring(0, springCfg);
        });

      const tap = Gesture.Tap()
        .enabled(!expanded)
        .onEnd(() => {
          runOnJS(handleCompactTap)();
        });

      return Gesture.Exclusive(pan, tap);
    }, [
      expanded,
      activities.length,
      swipeNudgeX,
      swipeNudgeY,
      stepActivity,
      handleCompactTap,
    ]);

    // Expanded card vertical swipe (swipe up or down to flip between active Dynamic Island cards)
    const expandedVerticalGesture = useMemo(() => {
      const springCfg = scaleSpring(ISLAND_SPRING);
      return Gesture.Pan()
        .enabled(expanded && activities.length > 1)
        .activeOffsetY([-14, 14])
        .failOffsetX([-18, 18])
        .onUpdate((e) => {
          swipeNudgeY.value = Math.max(-24, Math.min(24, e.translationY * 0.36));
        })
        .onEnd((e) => {
          if (e.translationY < -22 || e.velocityY < -350) {
            runOnJS(stepActivity)(1, 'y');
          } else if (e.translationY > 22 || e.velocityY > 350) {
            runOnJS(stepActivity)(-1, 'y');
          } else {
            swipeNudgeY.value = withSpring(0, springCfg);
          }
        })
        .onFinalize(() => {
          swipeNudgeY.value = withSpring(0, springCfg);
        });
    }, [expanded, activities.length, swipeNudgeY, stepActivity]);

    const containerStyle = useAnimatedStyle(() => ({
      width: widthVal.value,
      height: heightVal.value,
      borderRadius: radiusVal.value,
      transform: [
        { translateX: swipeNudgeX.value },
        { translateY: swipeNudgeY.value },
      ],
    }));

    if (!active) return null;

    const iconForKind = (kind: IslandActivityKind): keyof typeof Ionicons.glyphMap => {
      switch (kind) {
        case 'notification-toast':
          return 'notifications';
        case 'call':
          return 'call';
        case 'screen-recording':
          return 'radio-button-on';
        case 'navigation':
          return 'arrow-redo';
        case 'quick-timer':
        case 'timer':
          return 'timer';
        case 'media':
          return 'musical-notes';
        case 'bluetooth':
          return 'headset';
        case 'dnd':
          return 'moon';
        case 'silent':
          return 'notifications-off';
        case 'charging':
          return 'flash';
        case 'low-battery':
          return 'battery-dead';
        default:
          return 'radio';
      }
    };

    const liveTimeText =
      active.countdownEndMs || active.pausedRemainingMs !== undefined
        ? formatCountdown(active.countdownEndMs, active.pausedRemainingMs)
        : active.usesChronometer
          ? formatElapsed(active.whenTime)
          : '';

    const handleOpenDetail = () => {
      hapticLight();
      setExpanded(false);
      if (active.notificationKey) {
        onOpenActivity(active);
      } else if (active.packageName && onOpenAppPackage) {
        onOpenAppPackage(active.packageName);
      }
    };

    const renderCompactContent = () => {
      switch (active.kind) {
        case 'media':
          return (
            <View style={styles.compactRow}>
              <View style={styles.compactLeft}>
                {active.artworkUri ? (
                  <Image
                    source={{ uri: active.artworkUri }}
                    style={styles.compactArt}
                    resizeMode="cover"
                  />
                ) : (
                  <View
                    style={[
                      styles.compactArtFallback,
                      { backgroundColor: '#FF6B9D33' },
                    ]}
                  >
                    <Ionicons name="musical-notes" size={13} color="#FF6B9D" />
                  </View>
                )}
              </View>
              <AudioWaveform
                active={Boolean(active.isPlaying)}
                palette="music"
                size="compact"
              />
            </View>
          );

        case 'call':
          return (
            <View style={styles.compactRow}>
              <View style={styles.compactLeft}>
                <Ionicons name="call" size={14} color="#30D158" />
                <Text style={[styles.compactMetric, { color: '#30D158' }]}>
                  {liveTimeText || 'Call'}
                </Text>
              </View>
              <AudioWaveform active palette="call" size="compact" />
            </View>
          );

        case 'screen-recording':
          return (
            <View style={styles.compactRow}>
              <View style={styles.compactLeft}>
                <View style={styles.recOuterDot}>
                  <View style={styles.recInnerDot} />
                </View>
                <Text style={[styles.compactMetric, { color: '#FF453A' }]}>
                  {liveTimeText || 'REC'}
                </Text>
              </View>
              <AudioWaveform active palette="recording" size="compact" />
            </View>
          );

        case 'quick-timer':
        case 'timer':
          return (
            <View style={styles.compactRow}>
              <View style={styles.compactLeft}>
                <View style={styles.timerCompactRing}>
                  <Ionicons name="timer-outline" size={13} color="#FF9F0A" />
                </View>
              </View>
              <Text style={[styles.compactMetric, { color: '#FF9F0A' }]}>
                {liveTimeText || 'Done'}
              </Text>
            </View>
          );

        case 'low-battery':
          return (
            <View style={styles.compactRow}>
              <Text style={styles.compactLabel} numberOfLines={1}>
                Low Battery
              </Text>
              <View style={styles.compactRightGroup}>
                <Text style={[styles.compactMetric, { color: '#FF453A' }]}>
                  {active.batteryPercent ?? 20}%
                </Text>
                <AppleBatteryGauge
                  percent={active.batteryPercent ?? 20}
                  color="#FF453A"
                  compact
                />
              </View>
            </View>
          );

        case 'charging':
          return (
            <View style={styles.compactRow}>
              <View style={styles.compactLeft}>
                <Ionicons name="flash" size={14} color="#30D158" />
                <Text style={styles.compactLabel} numberOfLines={1}>
                  Charging
                </Text>
              </View>
              <View style={styles.compactRightGroup}>
                <Text style={[styles.compactMetric, { color: '#30D158' }]}>
                  {active.batteryPercent != null && active.batteryPercent >= 0
                    ? `${active.batteryPercent}%`
                    : ''}
                </Text>
                <AppleBatteryGauge
                  percent={active.batteryPercent ?? 80}
                  color="#30D158"
                  compact
                />
              </View>
            </View>
          );

        case 'dnd':
          return (
            <View style={styles.compactRow}>
              <View style={styles.compactLeft}>
                <View style={styles.dndCompactCircle}>
                  <Ionicons name="moon" size={12} color="#6366F1" />
                </View>
                <Text style={styles.compactLabel} numberOfLines={1}>
                  Do Not Disturb
                </Text>
              </View>
              <Text style={[styles.compactMetric, { color: '#818CF8' }]}>
                On
              </Text>
            </View>
          );

        case 'silent':
          return (
            <View style={styles.compactRow}>
              <View style={styles.silentCompactPill}>
                <Ionicons name="notifications-off" size={12} color="#FFFFFF" />
              </View>
              <Text style={[styles.compactMetric, { color: '#FF453A' }]}>
                Silent
              </Text>
            </View>
          );

        case 'bluetooth':
          return (
            <View style={styles.compactRow}>
              <View style={styles.compactLeft}>
                <Ionicons name="headset" size={15} color="#FFFFFF" />
                <Text style={styles.compactLabel} numberOfLines={1}>
                  {active.deviceName || 'Connected'}
                </Text>
              </View>
              {active.batteryPercent != null ? (
                <View style={styles.btCompactRing}>
                  <Text style={styles.btCompactPct}>
                    {active.batteryPercent}
                  </Text>
                </View>
              ) : (
                <Ionicons name="bluetooth" size={13} color="#30D158" />
              )}
            </View>
          );

        case 'navigation':
          return (
            <View style={styles.compactRow}>
              <Ionicons name="arrow-redo" size={15} color="#FFFFFF" />
              <Text style={styles.compactLabel} numberOfLines={1}>
                {active.title}
              </Text>
            </View>
          );

        default:
          return (
            <View style={styles.compactRow}>
              <View style={styles.compactLeft}>
                <Ionicons
                  name={iconForKind(active.kind)}
                  size={14}
                  color={active.accentColor}
                />
                <Text style={styles.compactLabel} numberOfLines={1}>
                  {active.title}
                </Text>
              </View>
              <View
                style={[
                  styles.pulseDot,
                  { backgroundColor: active.accentColor },
                ]}
              />
            </View>
          );
      }
    };

    const renderExpandedContent = () => {
      switch (active.kind) {
        case 'media': {
          const pct = Math.round(
            Math.max(
              0,
              Math.min(1, livePosMs / Math.max(1, active.durationMs ?? 1))
            ) * 100
          );
          return (
            <View style={styles.mediaExpandedWrap}>
              {/* Top Row: Album Art + Title/Artist + Live 6-Bar Spectrum */}
              <View style={styles.mediaTopRow}>
                <Pressable
                  style={styles.mediaIdentity}
                  onPress={handleOpenDetail}
                >
                  {active.artworkUri ? (
                    <Image
                      source={{ uri: active.artworkUri }}
                      style={styles.mediaArtLarge}
                      resizeMode="cover"
                    />
                  ) : (
                    <View
                      style={[
                        styles.mediaArtLarge,
                        styles.mediaArtPlaceholder,
                      ]}
                    >
                      <Ionicons
                        name="musical-notes"
                        size={24}
                        color="#FF6B9D"
                      />
                    </View>
                  )}
                  <View style={styles.mediaTextCol}>
                    <Text style={styles.mediaTitle} numberOfLines={1}>
                      {active.title}
                    </Text>
                    <Text style={styles.mediaArtist} numberOfLines={1}>
                      {active.subtitle}
                    </Text>
                  </View>
                </Pressable>
                <AudioWaveform
                  active={Boolean(active.isPlaying)}
                  palette="music"
                  size="expanded"
                />
              </View>

              {/* Middle Row: Inline Apple Scrubber (1:20 ━━━━━━ -2:15) */}
              {hasMediaScrub && (
                <View style={styles.inlineScrubRow}>
                  <Text style={styles.scrubTime}>{formatMs(livePosMs)}</Text>
                  <GestureDetector gesture={mediaScrubGesture}>
                    <View
                      style={styles.scrubTouchArea}
                      onLayout={(e: LayoutChangeEvent) => {
                        const w = e.nativeEvent.layout.width;
                        if (w > 0) setScrubWidth(w);
                      }}
                    >
                      <View style={styles.scrubTrack}>
                        <View
                          style={[styles.scrubFill, { width: `${pct}%` }]}
                        />
                      </View>
                    </View>
                  </GestureDetector>
                  <Text style={styles.scrubTime}>
                    -{formatMs(Math.max(0, (active.durationMs ?? 0) - livePosMs))}
                  </Text>
                </View>
              )}

              {/* Bottom Row: Centered Transport + Right Audio Output Wave Icon */}
              <View style={styles.mediaTransportRow}>
                <View style={styles.transportSideSlot} />
                <View style={styles.transportCenter}>
                  <Pressable
                    onPress={() => {
                      hapticLight();
                      onPreviousTrack();
                    }}
                    hitSlop={12}
                  >
                    <Ionicons name="play-back" size={24} color="#FFFFFF" />
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      hapticLight();
                      onPlayPause();
                    }}
                    hitSlop={12}
                  >
                    <Ionicons
                      name={active.isPlaying ? 'pause' : 'play'}
                      size={30}
                      color="#FFFFFF"
                    />
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      hapticLight();
                      onNextTrack();
                    }}
                    hitSlop={12}
                  >
                    <Ionicons name="play-forward" size={24} color="#FFFFFF" />
                  </Pressable>
                </View>
                <Pressable
                  style={styles.transportSideSlot}
                  onPress={() => {
                    hapticLight();
                    setExpanded(false);
                    onOpenAudioOutput?.();
                  }}
                  hitSlop={12}
                >
                  <Ionicons
                    name="radio-outline"
                    size={21}
                    color="rgba(255,255,255,0.82)"
                  />
                </Pressable>
              </View>
            </View>
          );
        }

        case 'quick-timer':
        case 'timer':
          return (
            <View style={styles.widePillRow}>
              <View style={styles.timerBtnCluster}>
                {active.kind === 'quick-timer' && onTogglePauseQuickTimer ? (
                  <Pressable
                    style={styles.timerAmberCircle}
                    onPress={() => {
                      hapticSelection();
                      onTogglePauseQuickTimer();
                    }}
                  >
                    <Ionicons
                      name={quickTimerPaused ? 'play' : 'pause'}
                      size={22}
                      color="#FF9F0A"
                    />
                  </Pressable>
                ) : (
                  <Pressable
                    style={styles.timerAmberCircle}
                    onPress={handleOpenDetail}
                  >
                    <Ionicons name="timer" size={22} color="#FF9F0A" />
                  </Pressable>
                )}

                {active.kind === 'quick-timer' && onCancelQuickTimer && (
                  <Pressable
                    style={styles.timerGrayCircle}
                    onPress={() => {
                      hapticLight();
                      onCancelQuickTimer();
                      setExpanded(false);
                    }}
                  >
                    <Ionicons name="close" size={22} color="#FFFFFF" />
                  </Pressable>
                )}

                {active.kind === 'quick-timer' && onAddQuickTimerMinute && (
                  <Pressable
                    style={styles.timerPlusOneBtn}
                    onPress={() => {
                      hapticSelection();
                      onAddQuickTimerMinute();
                    }}
                  >
                    <Text style={styles.timerPlusOneText}>+1m</Text>
                  </Pressable>
                )}
              </View>

              <View style={styles.timerRightReadout}>
                <Text style={styles.timerCaption}>Timer</Text>
                <Text style={styles.timerHeroDigits}>
                  {liveTimeText || '0:00'}
                </Text>
              </View>
            </View>
          );

        case 'call':
          return (
            <View style={styles.widePillRow}>
              <Pressable
                style={styles.callLeftIdentity}
                onPress={handleOpenDetail}
              >
                <View style={styles.callAvatarCircle}>
                  <Ionicons name="person" size={22} color="#FFFFFF" />
                </View>
                <View style={styles.callTextCol}>
                  <Text style={styles.callSubLabel} numberOfLines={1}>
                    {liveTimeText ? `mobile · ${liveTimeText}` : active.subtitle}
                  </Text>
                  <Text style={styles.callName} numberOfLines={1}>
                    {active.title}
                  </Text>
                </View>
              </Pressable>

              <View style={styles.callActionCluster}>
                <Pressable
                  style={styles.callRedCircle}
                  onPress={() => {
                    hapticLight();
                    setExpanded(false);
                  }}
                >
                  <Ionicons
                    name="call"
                    size={20}
                    color="#FFFFFF"
                    style={{ transform: [{ rotate: '135deg' }] }}
                  />
                </Pressable>
                <Pressable
                  style={styles.callGreenCircle}
                  onPress={handleOpenDetail}
                >
                  <Ionicons name="call" size={20} color="#FFFFFF" />
                </Pressable>
              </View>
            </View>
          );

        case 'screen-recording':
          return (
            <View style={styles.widePillRow}>
              <View style={styles.recExpandedLeft}>
                <View style={styles.recTimeRow}>
                  <View style={styles.recOuterDot}>
                    <View style={styles.recInnerDot} />
                  </View>
                  <Text style={styles.recExpandedTime}>
                    {liveTimeText || '0:00'}
                  </Text>
                </View>
                <Text style={styles.recExpandedTitle} numberOfLines={1}>
                  {active.title}
                </Text>
              </View>
              <Pressable
                style={styles.recStopRing}
                onPress={handleOpenDetail}
              >
                <View style={styles.recStopSquare} />
              </Pressable>
            </View>
          );

        case 'dnd':
          return (
            <Pressable
              style={styles.widePillRow}
              onPress={() => {
                hapticSelection();
                onToggleDnd?.();
                setExpanded(false);
              }}
            >
              <View style={styles.dndExpandedLeft}>
                <View style={styles.dndLargeCircle}>
                  <Ionicons name="moon" size={20} color="#6366F1" />
                </View>
                <Text style={styles.dndExpandedTitle}>Do Not Disturb</Text>
              </View>
              <Text style={styles.dndExpandedOn}>On</Text>
            </Pressable>
          );

        case 'silent':
          return (
            <Pressable
              style={styles.widePillRow}
              onPress={() => {
                hapticSelection();
                onCycleRingerMode?.();
                setExpanded(false);
              }}
            >
              <View style={styles.silentExpandedBadge}>
                <Ionicons name="notifications-off" size={18} color="#FFFFFF" />
              </View>
              <Text style={styles.silentExpandedText}>Silent</Text>
            </Pressable>
          );

        case 'bluetooth':
          return (
            <Pressable
              style={styles.widePillRow}
              onPress={() => {
                hapticLight();
                setExpanded(false);
                onOpenAudioOutput?.();
              }}
            >
              <View style={styles.btExpandedLeft}>
                <View style={styles.btIconBadge}>
                  <Ionicons name="headset" size={24} color="#FFFFFF" />
                </View>
                <View style={styles.btTextCol}>
                  <Text style={styles.btSubLabel}>Connected</Text>
                  <Text style={styles.btDeviceName} numberOfLines={1}>
                    {active.deviceName || active.subtitle}
                  </Text>
                </View>
              </View>
              {active.batteryPercent != null && (
                <View style={styles.btLargeRing}>
                  <Text style={styles.btLargePct}>{active.batteryPercent}%</Text>
                </View>
              )}
            </Pressable>
          );

        case 'navigation':
          return (
            <Pressable style={styles.navExpandedRow} onPress={handleOpenDetail}>
              <View style={styles.navArrowBox}>
                <Ionicons name="arrow-redo" size={30} color="#FFFFFF" />
              </View>
              <View style={styles.navTextCol}>
                <Text style={styles.navDistance} numberOfLines={1}>
                  {active.title}
                </Text>
                <Text style={styles.navStreet} numberOfLines={1}>
                  {active.subtitle}
                </Text>
              </View>
            </Pressable>
          );

        case 'charging':
        case 'low-battery': {
          const isLow = active.kind === 'low-battery';
          const col = isLow ? '#FF453A' : '#30D158';
          return (
            <View style={styles.widePillRow}>
              <View style={styles.battExpandedLeft}>
                <Ionicons
                  name={isLow ? 'battery-dead' : 'flash'}
                  size={20}
                  color={col}
                />
                <Text style={styles.battExpandedTitle}>{active.title}</Text>
              </View>
              <View style={styles.battExpandedRight}>
                <Text style={[styles.battExpandedPct, { color: col }]}>
                  {active.batteryPercent != null && active.batteryPercent >= 0
                    ? `${active.batteryPercent}%`
                    : ''}
                </Text>
                <AppleBatteryGauge
                  percent={active.batteryPercent ?? (isLow ? 15 : 80)}
                  color={col}
                />
              </View>
            </View>
          );
        }

        default:
          return (
            <Pressable style={styles.widePillRow} onPress={handleOpenDetail}>
              <View style={styles.btExpandedLeft}>
                <View
                  style={[
                    styles.btIconBadge,
                    { backgroundColor: `${active.accentColor}28` },
                  ]}
                >
                  <Ionicons
                    name={iconForKind(active.kind)}
                    size={22}
                    color={active.accentColor}
                  />
                </View>
                <View style={styles.btTextCol}>
                  <Text style={styles.btDeviceName} numberOfLines={1}>
                    {active.title}
                  </Text>
                  <Text style={styles.btSubLabel} numberOfLines={1}>
                    {active.subtitle}
                  </Text>
                </View>
              </View>
              <Ionicons
                name="chevron-forward"
                size={18}
                color="rgba(255,255,255,0.65)"
              />
            </Pressable>
          );
      }
    };

    return (
      <View style={styles.fixedLayer} pointerEvents="box-none">
        {expanded && (
          <Pressable
            style={styles.dismissBackdrop}
            onPress={() => {
              hapticLight();
              setExpanded(false);
            }}
            accessibilityLabel="Collapse Dynamic Island"
          />
        )}

        <View
          style={[styles.outerWrap, { top: topOffset }]}
          pointerEvents="box-none"
        >
          <View style={styles.islandRow} pointerEvents="box-none">
            <Animated.View style={[styles.pill, containerStyle]}>
              {!expanded && isToastBanner ? (
                <GestureDetector gesture={compactGesture}>
                  <View style={styles.toastRow}>
                    <View
                      style={[
                        styles.toastIconBadge,
                        { backgroundColor: `${active.accentColor}2A` },
                      ]}
                    >
                      <Ionicons
                        name="notifications"
                        size={17}
                        color={active.accentColor}
                      />
                    </View>
                    <View style={styles.toastTextCol}>
                      <Text style={styles.toastTitle} numberOfLines={1}>
                        {active.title}
                      </Text>
                      <Text style={styles.toastSub} numberOfLines={1}>
                        {active.subtitle}
                      </Text>
                    </View>
                  </View>
                </GestureDetector>
              ) : !expanded ? (
                <GestureDetector gesture={compactGesture}>
                  {renderCompactContent()}
                </GestureDetector>
              ) : (
                <GestureDetector gesture={expandedVerticalGesture}>
                  <View style={styles.expandedSwipeHost}>
                    {renderExpandedContent()}
                    {activities.length > 1 && (
                      <View
                        style={styles.verticalDotsRail}
                        pointerEvents="none"
                      >
                        {activities.map((item, idx) => (
                          <View
                            key={item.id}
                            style={[
                              styles.verticalDot,
                              idx === safeIdx && styles.verticalDotActive,
                            ]}
                          />
                        ))}
                      </View>
                    )}
                  </View>
                </GestureDetector>
              )}
            </Animated.View>

            {/* Detached Circular Split Bubble for Dual-Activity Switching (Apple iOS 16–26 signature) */}
            {secondary && (
              <Pressable
                style={styles.splitBubble}
                onPress={() => stepActivity(1)}
                hitSlop={6}
                accessibilityLabel={`Switch to ${secondary.title}`}
              >
                {secondary.kind === 'media' && secondary.artworkUri ? (
                  <Image
                    source={{ uri: secondary.artworkUri }}
                    style={styles.splitArt}
                    resizeMode="cover"
                  />
                ) : (
                  <Ionicons
                    name={iconForKind(secondary.kind)}
                    size={16}
                    color={secondary.accentColor}
                  />
                )}
              </Pressable>
            )}
          </View>
        </View>
      </View>
    );
  }
);

const styles = StyleSheet.create({
  fixedLayer: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 65,
    elevation: 20,
  },
  dismissBackdrop: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    backgroundColor: 'rgba(0, 0, 0, 0.001)',
  },
  outerWrap: {
    position: 'absolute',
    left: 0,
    right: 0,
    alignItems: 'center',
  },
  islandRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  expandedSwipeHost: {
    flex: 1,
    position: 'relative',
  },
  verticalDotsRail: {
    position: 'absolute',
    right: 6,
    top: 0,
    bottom: 0,
    justifyContent: 'center',
    alignItems: 'center',
    gap: 4,
  },
  verticalDot: {
    width: 3.5,
    height: 3.5,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.28)',
  },
  verticalDotActive: {
    height: 9,
    backgroundColor: 'rgba(255, 255, 255, 0.88)',
  },
  pill: {
    backgroundColor: '#000000',
    borderWidth: 0.75,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    overflow: 'hidden',
    boxShadow: '0px 10px 26px rgba(0, 0, 0, 0.52)',
    justifyContent: 'center',
  },
  splitBubble: {
    width: COMPACT_HEIGHT,
    height: COMPACT_HEIGHT,
    borderRadius: COMPACT_HEIGHT / 2,
    backgroundColor: '#000000',
    borderWidth: 0.75,
    borderColor: 'rgba(255, 255, 255, 0.14)',
    alignItems: 'center',
    justifyContent: 'center',
    boxShadow: '0px 8px 18px rgba(0, 0, 0, 0.45)',
    overflow: 'hidden',
  },
  splitArt: {
    width: 24,
    height: 24,
    borderRadius: 12,
  },

  /* Compact Pill Rows */
  compactRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 11,
    gap: 8,
  },
  compactLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    flexShrink: 1,
  },
  compactRightGroup: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  compactArt: {
    width: 22,
    height: 22,
    borderRadius: 6,
  },
  compactArtFallback: {
    width: 22,
    height: 22,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactLabel: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '600',
    letterSpacing: -0.2,
    maxWidth: 112,
  },
  compactMetric: {
    fontSize: 12.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  pulseDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  recOuterDot: {
    width: 14,
    height: 14,
    borderRadius: 7,
    borderWidth: 1.5,
    borderColor: '#FF453A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  recInnerDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
    backgroundColor: '#FF453A',
  },
  timerCompactRing: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(255, 159, 10, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dndCompactCircle: {
    width: 20,
    height: 20,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  silentCompactPill: {
    paddingHorizontal: 10,
    height: 22,
    borderRadius: 11,
    backgroundColor: '#FF453A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  btCompactRing: {
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: 1.8,
    borderColor: '#30D158',
    alignItems: 'center',
    justifyContent: 'center',
  },
  btCompactPct: {
    color: '#30D158',
    fontSize: 8.5,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },

  /* 6-Bar Spectrum Waveform */
  waveWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2.2,
  },
  waveBar: {
    borderRadius: 2,
  },

  /* Sculpted Apple Battery Gauge */
  battGaugeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 1.5,
  },
  battBody: {
    borderWidth: 1.3,
    padding: 1.5,
    justifyContent: 'center',
  },
  battFill: {
    height: '100%',
  },
  battNub: {
    width: 2,
    borderTopRightRadius: 1.5,
    borderBottomRightRadius: 1.5,
  },

  /* Notification Toast Pop-out */
  toastRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    gap: 11,
  },
  toastIconBadge: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toastTextCol: {
    flex: 1,
  },
  toastTitle: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  toastSub: {
    color: 'rgba(255, 255, 255, 0.68)',
    fontSize: 12,
    marginTop: 1,
  },

  /* Music Expanded ("Glow / Echo" Apple layout) */
  mediaExpandedWrap: {
    flex: 1,
    paddingHorizontal: 20,
    paddingVertical: 16,
    justifyContent: 'space-between',
  },
  mediaTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  mediaIdentity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    flex: 1,
  },
  mediaArtLarge: {
    width: 52,
    height: 52,
    borderRadius: 13,
  },
  mediaArtPlaceholder: {
    backgroundColor: 'rgba(255, 107, 157, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mediaTextCol: {
    flex: 1,
  },
  mediaTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.3,
  },
  mediaArtist: {
    color: 'rgba(255, 255, 255, 0.56)',
    fontSize: 13.5,
    fontWeight: '500',
    marginTop: 2,
  },
  inlineScrubRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  scrubTime: {
    color: 'rgba(255, 255, 255, 0.52)',
    fontSize: 11,
    fontWeight: '600',
    fontVariant: ['tabular-nums'],
    minWidth: 32,
  },
  scrubTouchArea: {
    flex: 1,
    height: 22,
    justifyContent: 'center',
  },
  scrubTrack: {
    height: 4.5,
    borderRadius: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    overflow: 'hidden',
  },
  scrubFill: {
    height: '100%',
    borderRadius: 3,
    backgroundColor: '#FFFFFF',
  },
  mediaTransportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  transportSideSlot: {
    width: 34,
    height: 34,
    alignItems: 'center',
    justifyContent: 'center',
  },
  transportCenter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 32,
  },

  /* Wide Pill Shared Row (Timer, Call, Recording, DND, Bluetooth, Battery) */
  widePillRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    gap: 12,
  },

  /* Timer Expanded ("Timer 0:22") */
  timerBtnCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  timerAmberCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(255, 159, 10, 0.26)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  timerGrayCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  timerPlusOneBtn: {
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 159, 10, 0.16)',
  },
  timerPlusOneText: {
    color: '#FF9F0A',
    fontSize: 12,
    fontWeight: '700',
  },
  timerRightReadout: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 7,
  },
  timerCaption: {
    color: '#FF9F0A',
    fontSize: 13.5,
    fontWeight: '600',
  },
  timerHeroDigits: {
    color: '#FF9F0A',
    fontSize: 34,
    fontWeight: '300',
    fontVariant: ['tabular-nums'],
    letterSpacing: -1,
  },

  /* Call Expanded ("mobile Tania Castillo") */
  callLeftIdentity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  callAvatarCircle: {
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  callTextCol: {
    flex: 1,
  },
  callSubLabel: {
    color: 'rgba(255, 255, 255, 0.56)',
    fontSize: 12,
    fontWeight: '500',
  },
  callName: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '700',
    letterSpacing: -0.3,
    marginTop: 1,
  },
  callActionCluster: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  callRedCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#FF453A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  callGreenCircle: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: '#30D158',
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* Screen Recording Expanded ("0:42 Screen Recording") */
  recExpandedLeft: {
    flex: 1,
  },
  recTimeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  recExpandedTime: {
    color: '#FF453A',
    fontSize: 14,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  recExpandedTitle: {
    color: 'rgba(255, 255, 255, 0.72)',
    fontSize: 15,
    fontWeight: '600',
    marginTop: 2,
  },
  recStopRing: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 2.5,
    borderColor: '#FF453A',
    backgroundColor: 'rgba(255, 69, 58, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  recStopSquare: {
    width: 17,
    height: 17,
    borderRadius: 4,
    backgroundColor: '#FF453A',
  },

  /* Do Not Disturb Expanded */
  dndExpandedLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
  },
  dndLargeCircle: {
    width: 42,
    height: 42,
    borderRadius: 21,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  dndExpandedTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  dndExpandedOn: {
    color: '#818CF8',
    fontSize: 15.5,
    fontWeight: '600',
  },

  /* Silent Mode Expanded */
  silentExpandedBadge: {
    paddingHorizontal: 18,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#FF453A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  silentExpandedText: {
    color: '#FF453A',
    fontSize: 16,
    fontWeight: '600',
  },

  /* Bluetooth Connected Expanded */
  btExpandedLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 13,
    flex: 1,
  },
  btIconBadge: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  btTextCol: {
    flex: 1,
  },
  btSubLabel: {
    color: 'rgba(255, 255, 255, 0.58)',
    fontSize: 12.5,
    fontWeight: '500',
  },
  btDeviceName: {
    color: '#FFFFFF',
    fontSize: 15.5,
    fontWeight: '700',
    letterSpacing: -0.2,
    marginTop: 1,
  },
  btLargeRing: {
    width: 44,
    height: 44,
    borderRadius: 22,
    borderWidth: 3,
    borderColor: '#30D158',
    alignItems: 'center',
    justifyContent: 'center',
  },
  btLargePct: {
    color: '#30D158',
    fontSize: 12,
    fontWeight: '800',
    fontVariant: ['tabular-nums'],
  },

  /* Navigation Expanded ("900 ft Page St") */
  navExpandedRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 22,
    gap: 16,
  },
  navArrowBox: {
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navTextCol: {
    flex: 1,
  },
  navDistance: {
    color: '#FFFFFF',
    fontSize: 22,
    fontWeight: '700',
    letterSpacing: -0.4,
  },
  navStreet: {
    color: 'rgba(255, 255, 255, 0.65)',
    fontSize: 15,
    fontWeight: '500',
    marginTop: 2,
  },

  /* Battery / Charging Expanded */
  battExpandedLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  battExpandedTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  battExpandedRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  battExpandedPct: {
    fontSize: 16,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
});
