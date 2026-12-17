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
  interpolate,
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
import { IslandActivity } from '../hooks/useDynamicIsland';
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
  onStartQuickTimer?: (minutes: number) => void;
  onAddQuickTimerMinute?: () => void;
  onCancelQuickTimer?: () => void;
  onPlayPause: () => void;
  onNextTrack: () => void;
  onPreviousTrack: () => void;
  onSeekTo?: (positionMs: number) => void;
  onOpenActivity: (activity: IslandActivity) => void;
  onOpenAppPackage?: (packageName: string) => void;
}

const COMPACT_WIDTH = 178;
const TOAST_WIDTH = 316;
const EXPANDED_WIDTH = 336;
const COMPACT_HEIGHT = 34;
const TOAST_HEIGHT = 56;
const EXPANDED_HEIGHT = 172;
const EXPANDED_MEDIA_HEIGHT = 204;

const ISLAND_SPRING = {
  damping: 19,
  stiffness: 270,
  mass: 0.78,
  overshootClamping: false,
};

function formatElapsed(whenTime?: number): string {
  if (!whenTime || whenTime <= 0) return '';
  const diffSec = Math.max(0, Math.round(Math.abs(Date.now() - whenTime) / 1000));
  const mins = Math.floor(diffSec / 60);
  const secs = diffSec % 60;
  return `${mins}:${secs < 10 ? '0' : ''}${secs}`;
}

function formatCountdown(endMs?: number): string {
  if (!endMs) return '0:00';
  const diffSec = Math.max(0, Math.ceil((endMs - Date.now()) / 1000));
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

const MiniEqBars: React.FC<{ playing: boolean; color: string }> = React.memo(
  ({ playing, color }) => {
    const b1 = useSharedValue(0.4);
    const b2 = useSharedValue(0.8);
    const b3 = useSharedValue(0.5);

    useEffect(() => {
      if (playing && getAnimationSpeed() !== 'reduced') {
        b1.value = withRepeat(
          withSequence(
            withTiming(1, { duration: 360, easing: Easing.inOut(Easing.ease) }),
            withTiming(0.28, { duration: 360, easing: Easing.inOut(Easing.ease) })
          ),
          -1,
          true
        );
        b2.value = withRepeat(
          withSequence(
            withTiming(0.32, { duration: 290, easing: Easing.inOut(Easing.ease) }),
            withTiming(1, { duration: 290, easing: Easing.inOut(Easing.ease) })
          ),
          -1,
          true
        );
        b3.value = withRepeat(
          withSequence(
            withTiming(0.95, { duration: 420, easing: Easing.inOut(Easing.ease) }),
            withTiming(0.25, { duration: 420, easing: Easing.inOut(Easing.ease) })
          ),
          -1,
          true
        );
      } else {
        cancelAnimation(b1);
        cancelAnimation(b2);
        cancelAnimation(b3);
        b1.value = withTiming(0.35, { duration: 150 });
        b2.value = withTiming(0.55, { duration: 150 });
        b3.value = withTiming(0.35, { duration: 150 });
      }
      return () => {
        cancelAnimation(b1);
        cancelAnimation(b2);
        cancelAnimation(b3);
      };
    }, [playing, b1, b2, b3]);

    const s1 = useAnimatedStyle(() => ({ transform: [{ scaleY: b1.value }] }));
    const s2 = useAnimatedStyle(() => ({ transform: [{ scaleY: b2.value }] }));
    const s3 = useAnimatedStyle(() => ({ transform: [{ scaleY: b3.value }] }));

    return (
      <View style={styles.eqWrap}>
        <Animated.View style={[styles.eqBar, { backgroundColor: color }, s1]} />
        <Animated.View style={[styles.eqBar, { backgroundColor: color }, s2]} />
        <Animated.View style={[styles.eqBar, { backgroundColor: color }, s3]} />
      </View>
    );
  }
);

export const DynamicIslandPill: React.FC<DynamicIslandPillProps> = React.memo(
  ({
    activities,
    topOffset = 10,
    hasQuickTimer = false,
    onStartQuickTimer,
    onAddQuickTimerMinute,
    onCancelQuickTimer,
    onPlayPause,
    onNextTrack,
    onPreviousTrack,
    onSeekTo,
    onOpenActivity,
    onOpenAppPackage,
  }) => {
    const [expanded, setExpanded] = useState(false);
    const [selectedIdx, setSelectedIdx] = useState(0);
    const [, setTick] = useState(0);
    const [livePosMs, setLivePosMs] = useState(0);
    const [scrubWidth, setScrubWidth] = useState(260);
    const [isScrubbing, setIsScrubbing] = useState(false);

    // modeProgress: 0 = compact, 0.5 = notification toast banner, 1 = expanded
    const widthVal = useSharedValue(COMPACT_WIDTH);
    const heightVal = useSharedValue(COMPACT_HEIGHT);
    const radiusVal = useSharedValue(20);
    const swipeNudgeX = useSharedValue(0);

    const hasToast = activities[0]?.kind === 'notification-toast';
    const safeIdx = hasToast
      ? 0
      : activities.length > 0
        ? Math.min(selectedIdx, activities.length - 1)
        : 0;
    const active = activities[safeIdx] ?? null;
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
    }, [expanded, hasMediaScrub, active?.isPlaying, active?.durationMs, isScrubbing]);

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
      if (expanded) {
        widthVal.value = withSpring(EXPANDED_WIDTH, spring);
        heightVal.value = withSpring(
          hasMediaScrub ? EXPANDED_MEDIA_HEIGHT : EXPANDED_HEIGHT,
          spring
        );
        radiusVal.value = withSpring(30, spring);
      } else if (isToastBanner) {
        widthVal.value = withSpring(TOAST_WIDTH, spring);
        heightVal.value = withSpring(TOAST_HEIGHT, spring);
        radiusVal.value = withSpring(24, spring);
      } else {
        widthVal.value = withSpring(COMPACT_WIDTH, spring);
        heightVal.value = withSpring(COMPACT_HEIGHT, spring);
        radiusVal.value = withSpring(20, spring);
      }
    }, [expanded, isToastBanner, hasMediaScrub, widthVal, heightVal, radiusVal]);

    // 1-second tick ONLY when a live chronometer or quick-timer countdown is active
    const needsLiveTick = Boolean(
      active?.usesChronometer || active?.countdownEndMs
    );
    useEffect(() => {
      if (!needsLiveTick) return;
      const interval = setInterval(() => setTick((t) => t + 1), 1000);
      return () => clearInterval(interval);
    }, [needsLiveTick]);

    const stepActivity = useCallback(
      (dir: 1 | -1) => {
        if (activities.length <= 1) return;
        hapticSelection();
        setSelectedIdx(
          (i) => (i + dir + activities.length) % activities.length
        );
        swipeNudgeX.value = dir * -12;
        swipeNudgeX.value = withSpring(0, scaleSpring(ISLAND_SPRING));
      },
      [activities.length, swipeNudgeX]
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

    // Swipe left/right on compact pill to switch activities; tap to expand
    const compactGesture = useMemo(() => {
      const springCfg = scaleSpring(ISLAND_SPRING);
      const pan = Gesture.Pan()
        .enabled(!expanded && activities.length > 1)
        .activeOffsetX([-16, 16])
        .onUpdate((e) => {
          swipeNudgeX.value = Math.max(-22, Math.min(22, e.translationX * 0.4));
        })
        .onEnd((e) => {
          if (e.translationX < -24) {
            runOnJS(stepActivity)(1);
          } else if (e.translationX > 24) {
            runOnJS(stepActivity)(-1);
          } else {
            swipeNudgeX.value = withSpring(0, springCfg);
          }
        })
        .onFinalize(() => {
          swipeNudgeX.value = withSpring(0, springCfg);
        });

      const tap = Gesture.Tap()
        .enabled(!expanded)
        .onEnd(() => {
          runOnJS(handleCompactTap)();
        });

      return Gesture.Exclusive(pan, tap);
    }, [expanded, activities.length, swipeNudgeX, stepActivity, handleCompactTap]);

    const containerStyle = useAnimatedStyle(() => ({
      width: widthVal.value,
      height: heightVal.value,
      borderRadius: radiusVal.value,
      transform: [{ translateX: swipeNudgeX.value }],
    }));

    if (!active) return null;

    const iconForKind = (): keyof typeof Ionicons.glyphMap => {
      switch (active.kind) {
        case 'notification-toast':
          return 'notifications';
        case 'call':
          return 'call';
        case 'charging':
          return 'flash';
        case 'low-battery':
          return 'battery-dead';
        case 'quick-timer':
        case 'timer':
          return 'timer';
        case 'media':
          return 'musical-notes';
        default:
          return 'radio';
      }
    };

    const liveTimeText = active.countdownEndMs
      ? formatCountdown(active.countdownEndMs)
      : active.usesChronometer
        ? formatElapsed(active.whenTime)
        : '';

    const handleCycleActivity = () => {
      stepActivity(1);
    };

    const handleOpenDetail = () => {
      hapticLight();
      setExpanded(false);
      if (active.notificationKey) {
        onOpenActivity(active);
      } else if (active.packageName && onOpenAppPackage) {
        onOpenAppPackage(active.packageName);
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
          <Animated.View style={[styles.pill, containerStyle]}>
            {!expanded && isToastBanner ? (
              /* INCOMING NOTIFICATION POP-OUT BANNER */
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
                      size={16}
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
              /* COMPACT PILL (swipe left/right to switch, tap to expand) */
              <GestureDetector gesture={compactGesture}>
                <View style={styles.compactRow}>
                  <View style={styles.compactLeft}>
                    {active.kind === 'media' && active.artworkUri ? (
                      <Image
                        source={{ uri: active.artworkUri }}
                        style={styles.compactArt}
                        resizeMode="cover"
                      />
                    ) : (
                      <View
                        style={[
                          styles.compactIconBadge,
                          { backgroundColor: `${active.accentColor}28` },
                        ]}
                      >
                        <Ionicons
                          name={iconForKind()}
                          size={13}
                          color={active.accentColor}
                        />
                      </View>
                    )}
                    <Text style={styles.compactTitle} numberOfLines={1}>
                      {active.title}
                    </Text>
                  </View>

                  <View style={styles.compactRight}>
                    {active.kind === 'media' ? (
                      <MiniEqBars
                        playing={Boolean(active.isPlaying)}
                        color={active.accentColor}
                      />
                    ) : active.kind === 'charging' ||
                      active.kind === 'low-battery' ? (
                      <Text
                        style={[
                          styles.compactMetric,
                          { color: active.accentColor },
                        ]}
                      >
                        {active.batteryPercent != null &&
                        active.batteryPercent >= 0
                          ? `${active.batteryPercent}%`
                          : ''}
                      </Text>
                    ) : liveTimeText ? (
                      <Text
                        style={[
                          styles.compactMetric,
                          { color: active.accentColor },
                        ]}
                      >
                        {liveTimeText}
                      </Text>
                    ) : (
                      <View
                        style={[
                          styles.pulseDot,
                          { backgroundColor: active.accentColor },
                        ]}
                      />
                    )}
                  </View>
                </View>
              </GestureDetector>
            ) : (
              /* EXPANDED LIVE ACTIVITY CARD + BUILT-IN QUICK TIMER */
                <View style={styles.expandedWrap}>
                  <View style={styles.expandedHeader}>
                    <Pressable
                      style={styles.expandedIdentity}
                      onPress={handleOpenDetail}
                    >
                      {active.kind === 'media' && active.artworkUri ? (
                        <Image
                          source={{ uri: active.artworkUri }}
                          style={styles.expandedArt}
                          resizeMode="cover"
                        />
                      ) : (
                        <View
                          style={[
                            styles.expandedIconBox,
                            { backgroundColor: `${active.accentColor}26` },
                          ]}
                        >
                          <Ionicons
                            name={iconForKind()}
                            size={22}
                            color={active.accentColor}
                          />
                        </View>
                      )}

                      <View style={styles.expandedTextCol}>
                        <Text style={styles.expandedTitle} numberOfLines={1}>
                          {active.title}
                        </Text>
                        <Text style={styles.expandedSub} numberOfLines={1}>
                          {liveTimeText
                            ? `${liveTimeText} · ${active.subtitle}`
                            : active.subtitle}
                        </Text>
                      </View>
                    </Pressable>

                    <View style={styles.expandedTopRight}>
                      {activities.length > 1 && (
                        <Pressable
                          onPress={handleCycleActivity}
                          hitSlop={8}
                          style={styles.cyclePill}
                        >
                          <Text style={styles.cycleText}>
                            {safeIdx + 1}/{activities.length}
                          </Text>
                        </Pressable>
                      )}
                      <Pressable
                        onPress={() => {
                          hapticLight();
                          setExpanded(false);
                        }}
                        hitSlop={8}
                      >
                        <Ionicons
                          name="chevron-up"
                          size={18}
                          color={COLORS.textSecondary}
                        />
                      </Pressable>
                    </View>
                  </View>

                  {/* Context-aware middle controls */}
                  {active.kind === 'media' ? (
                    <View style={styles.mediaExpandedCol}>
                      {hasMediaScrub && (
                        <View style={styles.scrubWrap}>
                          <GestureDetector gesture={mediaScrubGesture}>
                            <View
                              style={styles.scrubTouch}
                              onLayout={(e: LayoutChangeEvent) => {
                                const w = e.nativeEvent.layout.width;
                                if (w > 0) setScrubWidth(w);
                              }}
                            >
                              <View style={styles.scrubTrack}>
                                <View
                                  style={[
                                    styles.scrubFill,
                                    {
                                      width: `${Math.round(
                                        Math.max(
                                          0,
                                          Math.min(
                                            1,
                                            livePosMs /
                                              Math.max(1, active.durationMs ?? 1)
                                          )
                                        ) * 100
                                      )}%`,
                                    },
                                  ]}
                                />
                              </View>
                            </View>
                          </GestureDetector>
                          <View style={styles.scrubTimesRow}>
                            <Text style={styles.scrubTimeText}>
                              {formatMs(livePosMs)}
                            </Text>
                            <Text style={styles.scrubTimeText}>
                              -
                              {formatMs(
                                Math.max(
                                  0,
                                  (active.durationMs ?? 0) - livePosMs
                                )
                              )}
                            </Text>
                          </View>
                        </View>
                      )}
                      <View style={styles.mediaControlsRow}>
                        <Pressable
                          onPress={() => {
                            hapticLight();
                            onPreviousTrack();
                          }}
                          style={styles.mediaBtn}
                          hitSlop={8}
                        >
                          <Ionicons
                            name="play-skip-back"
                            size={20}
                            color={COLORS.textPrimary}
                          />
                        </Pressable>
                        <Pressable
                          onPress={() => {
                            hapticLight();
                            onPlayPause();
                          }}
                          style={[styles.mediaBtn, styles.mediaPlayBtn]}
                          hitSlop={8}
                        >
                          <Ionicons
                            name={active.isPlaying ? 'pause' : 'play'}
                            size={20}
                            color="#0B1120"
                          />
                        </Pressable>
                        <Pressable
                          onPress={() => {
                            hapticLight();
                            onNextTrack();
                          }}
                          style={styles.mediaBtn}
                          hitSlop={8}
                        >
                          <Ionicons
                            name="play-skip-forward"
                            size={20}
                            color={COLORS.textPrimary}
                          />
                        </Pressable>
                      </View>
                    </View>
                  ) : active.kind === 'charging' ||
                    active.kind === 'low-battery' ? (
                    <View style={styles.batteryBarWrap}>
                      <View style={styles.batteryTrack}>
                        <View
                          style={[
                            styles.batteryFill,
                            {
                              width: `${Math.max(
                                4,
                                Math.min(100, active.batteryPercent ?? 0)
                              )}%`,
                              backgroundColor: active.accentColor,
                            },
                          ]}
                        />
                      </View>
                      <Text
                        style={[
                          styles.batteryPctText,
                          { color: active.accentColor },
                        ]}
                      >
                        {active.batteryPercent != null &&
                        active.batteryPercent >= 0
                          ? `${active.batteryPercent}%`
                          : ''}
                      </Text>
                    </View>
                  ) : active.kind === 'quick-timer' ? (
                    <View style={styles.timerReadoutRow}>
                      <Text
                        style={[
                          styles.timerBigDigits,
                          { color: active.accentColor },
                        ]}
                      >
                        {active.countdownEndMs ? liveTimeText : 'Done!'}
                      </Text>
                    </View>
                  ) : (
                    <Pressable
                      onPress={handleOpenDetail}
                      style={[
                        styles.openActivityBtn,
                        { borderColor: `${active.accentColor}66` },
                      ]}
                    >
                      <Text
                        style={[
                          styles.openActivityText,
                          { color: active.accentColor },
                        ]}
                      >
                        Open {active.kind === 'call' ? 'Call' : 'Activity'}
                      </Text>
                      <Ionicons
                        name="arrow-forward"
                        size={14}
                        color={active.accentColor}
                      />
                    </Pressable>
                  )}

                  {/* Built-in Quick Timer Strip */}
                  {onStartQuickTimer && (
                    <View style={styles.quickTimerBar}>
                      <Ionicons
                        name="timer-outline"
                        size={13}
                        color={COLORS.textMuted}
                      />
                      {hasQuickTimer ? (
                        <>
                          <Pressable
                            style={styles.timerChip}
                            onPress={() => {
                              hapticSelection();
                              onAddQuickTimerMinute?.();
                            }}
                          >
                            <Text style={styles.timerChipText}>+1m</Text>
                          </Pressable>
                          <Pressable
                            style={[styles.timerChip, styles.timerStopChip]}
                            onPress={() => {
                              hapticLight();
                              onCancelQuickTimer?.();
                            }}
                          >
                            <Text
                              style={[
                                styles.timerChipText,
                                { color: COLORS.accentRed },
                              ]}
                            >
                              Stop Timer
                            </Text>
                          </Pressable>
                        </>
                      ) : (
                        [1, 5, 10, 15].map((mins) => (
                          <Pressable
                            key={mins}
                            style={styles.timerChip}
                            onPress={() => {
                              hapticSelection();
                              onStartQuickTimer(mins);
                            }}
                          >
                            <Text style={styles.timerChipText}>{mins}m</Text>
                          </Pressable>
                        ))
                      )}
                    </View>
                  )}
                </View>
              )}
          </Animated.View>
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
  pill: {
    backgroundColor: 'rgba(8, 12, 22, 0.88)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.24)',
    overflow: 'hidden',
    boxShadow: '0px 8px 18px rgba(0, 0, 0, 0.34)',
    justifyContent: 'center',
  },
  toastRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    gap: 10,
  },
  toastIconBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  toastTextCol: {
    flex: 1,
  },
  toastTitle: {
    fontSize: 12.5,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  toastSub: {
    fontSize: 11.5,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  compactRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
    gap: 6,
  },
  compactLeft: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
  },
  compactArt: {
    width: 22,
    height: 22,
    borderRadius: 6,
  },
  compactIconBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
  },
  compactTitle: {
    flex: 1,
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  compactRight: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingRight: 2,
  },
  compactMetric: {
    fontSize: 11.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  pulseDot: {
    width: 7,
    height: 7,
    borderRadius: 3.5,
  },
  eqWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2.5,
    height: 14,
  },
  eqBar: {
    width: 2.5,
    height: 13,
    borderRadius: 2,
  },
  expandedWrap: {
    flex: 1,
    paddingHorizontal: 14,
    paddingVertical: 12,
    justifyContent: 'space-between',
  },
  expandedHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  expandedIdentity: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  expandedArt: {
    width: 44,
    height: 44,
    borderRadius: 12,
  },
  expandedIconBox: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  expandedTextCol: {
    flex: 1,
  },
  expandedTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  expandedSub: {
    fontSize: 12,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  expandedTopRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cyclePill: {
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  cycleText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  mediaExpandedCol: {
    gap: 4,
  },
  scrubWrap: {
    gap: 1,
  },
  scrubTouch: {
    height: 18,
    justifyContent: 'center',
  },
  scrubTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    overflow: 'hidden',
  },
  scrubFill: {
    height: '100%',
    borderRadius: 2,
    backgroundColor: '#FFFFFF',
  },
  scrubTimesRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  scrubTimeText: {
    fontSize: 10,
    fontWeight: '600',
    color: COLORS.textMuted,
    fontVariant: ['tabular-nums'],
  },
  mediaControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 22,
  },
  mediaBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mediaPlayBtn: {
    backgroundColor: COLORS.textPrimary,
  },
  batteryBarWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  batteryTrack: {
    flex: 1,
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    overflow: 'hidden',
  },
  batteryFill: {
    height: '100%',
    borderRadius: 4,
  },
  batteryPctText: {
    fontSize: 13,
    fontWeight: '700',
  },
  timerReadoutRow: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  timerBigDigits: {
    fontSize: 28,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    letterSpacing: 1,
  },
  openActivityBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 7,
    borderRadius: 14,
    borderWidth: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  openActivityText: {
    fontSize: 13,
    fontWeight: '700',
  },
  quickTimerBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingTop: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.14)',
  },
  timerChip: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  timerStopChip: {
    backgroundColor: 'rgba(248, 113, 113, 0.16)',
  },
  timerChipText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
});
