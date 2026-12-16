import React, { useEffect, useState } from 'react';
import { Image, Pressable, StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  Easing,
  interpolate,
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
  onPlayPause: () => void;
  onNextTrack: () => void;
  onPreviousTrack: () => void;
  onOpenActivity: (activity: IslandActivity) => void;
  onOpenAppPackage?: (packageName: string) => void;
}

const COMPACT_WIDTH = 176;
const EXPANDED_WIDTH = 334;
const COMPACT_HEIGHT = 34;
const EXPANDED_HEIGHT = 138;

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
    onPlayPause,
    onNextTrack,
    onPreviousTrack,
    onOpenActivity,
    onOpenAppPackage,
  }) => {
    const [expanded, setExpanded] = useState(false);
    const [selectedIdx, setSelectedIdx] = useState(0);
    const [, setTick] = useState(0);

    const progress = useSharedValue(0);

    const safeIdx =
      activities.length > 0 ? Math.min(selectedIdx, activities.length - 1) : 0;
    const active = activities[safeIdx] ?? null;

    useEffect(() => {
      if (!active && expanded) {
        setExpanded(false);
      }
    }, [active, expanded]);

    useEffect(() => {
      progress.value = withSpring(expanded ? 1 : 0, scaleSpring(ISLAND_SPRING));
    }, [expanded, progress]);

    // 1-second tick ONLY when a live chronometer/timer/call is displayed
    useEffect(() => {
      if (!active?.usesChronometer) return;
      const interval = setInterval(() => setTick((t) => t + 1), 1000);
      return () => clearInterval(interval);
    }, [active?.usesChronometer]);

    const containerStyle = useAnimatedStyle(() => ({
      width: interpolate(progress.value, [0, 1], [COMPACT_WIDTH, EXPANDED_WIDTH]),
      height: interpolate(progress.value, [0, 1], [COMPACT_HEIGHT, EXPANDED_HEIGHT]),
      borderRadius: interpolate(progress.value, [0, 1], [20, 30]),
    }));

    if (!active) return null;

    const iconForKind = (): keyof typeof Ionicons.glyphMap => {
      switch (active.kind) {
        case 'call':
          return 'call';
        case 'charging':
          return 'flash';
        case 'low-battery':
          return 'battery-dead';
        case 'timer':
          return 'timer';
        case 'media':
          return 'musical-notes';
        default:
          return 'radio';
      }
    };

    const elapsedText = active.usesChronometer
      ? formatElapsed(active.whenTime)
      : '';

    const handleCompactPress = () => {
      hapticLight();
      setExpanded((prev) => !prev);
    };

    const handleCycleActivity = () => {
      if (activities.length <= 1) return;
      hapticSelection();
      setSelectedIdx((i) => (i + 1) % activities.length);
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
          <Pressable
            onPress={handleCompactPress}
            accessibilityRole="button"
            accessibilityLabel={`Dynamic Island: ${active.title}`}
          >
          <Animated.View style={[styles.pill, containerStyle]}>
            {!expanded ? (
              /* COMPACT PILL */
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
                  ) : active.kind === 'charging' || active.kind === 'low-battery' ? (
                    <Text
                      style={[
                        styles.compactMetric,
                        { color: active.accentColor },
                      ]}
                    >
                      {active.batteryPercent != null && active.batteryPercent >= 0
                        ? `${active.batteryPercent}%`
                        : ''}
                    </Text>
                  ) : elapsedText ? (
                    <Text
                      style={[
                        styles.compactMetric,
                        { color: active.accentColor },
                      ]}
                    >
                      {elapsedText}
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
            ) : (
              /* EXPANDED LIVE ACTIVITY CARD */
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
                        {elapsedText
                          ? `${elapsedText} · ${active.subtitle}`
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

                {/* Context-aware bottom bar */}
                {active.kind === 'media' ? (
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
                      {active.batteryPercent != null && active.batteryPercent >= 0
                        ? `${active.batteryPercent}%`
                        : ''}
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
              </View>
            )}
          </Animated.View>
        </Pressable>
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
    backgroundColor: 'rgba(8, 12, 22, 0.86)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.24)',
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 8 },
    shadowOpacity: 0.34,
    shadowRadius: 16,
    elevation: 12,
    justifyContent: 'center',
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
  openActivityBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 8,
    borderRadius: 14,
    borderWidth: 1,
    backgroundColor: 'rgba(255, 255, 255, 0.08)',
  },
  openActivityText: {
    fontSize: 13,
    fontWeight: '700',
  },
});
