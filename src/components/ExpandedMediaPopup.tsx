import React, { useEffect, useState } from 'react';
import {
  Image,
  LayoutChangeEvent,
  Pressable,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import {
  BlurTargetRef,
  COLORS,
  LiquidGlassSurface,
  RADII,
} from '../design-system';
import { ActiveMediaSession, MediaCustomAction } from '../native/systemBridge';
import { launchApp } from '../native/launcherBridge';
import {
  GLASS_SPRING_FLUID,
  GLASS_SPRING_SNAPPY,
  hapticLight,
  hapticSelection,
} from '../animations/springs';

export interface ExpandedMediaPopupProps {
  visible: boolean;
  media: ActiveMediaSession | null;
  volume: number;
  audioOutputName: string;
  audioOutputType: 'speaker' | 'bluetooth' | 'headphones';
  panelAlign?: 'left' | 'center' | 'right';
  blurTarget?: BlurTargetRef;
  onPlayPause: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onSeek: (positionMs: number) => void;
  onCustomAction: (actionId: string) => void;
  onChangeVolume: (normalized: number) => void;
  onOpenAudioOutput: () => void;
  onClose: () => void;
}

function resolveCustomActionIcon(item: MediaCustomAction): {
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
} {
  const key = `${item.action} ${item.name}`.toLowerCase();

  if (
    key.includes('remove') ||
    key.includes('unlike') ||
    key.includes('unfavorite') ||
    key.includes('in_collection')
  ) {
    if (key.includes('thumb')) {
      return { icon: 'thumbs-up', color: '#30D158' };
    }
    return { icon: 'heart', color: '#30D158' };
  }

  if (
    key.includes('like') ||
    key.includes('heart') ||
    key.includes('collection') ||
    key.includes('favorite') ||
    key.includes('save')
  ) {
    if (key.includes('thumb')) {
      return { icon: 'thumbs-up-outline', color: COLORS.textPrimary };
    }
    return { icon: 'heart-outline', color: COLORS.textPrimary };
  }

  if (key.includes('dislike') || key.includes('thumb_down')) {
    return { icon: 'thumbs-down-outline', color: COLORS.textPrimary };
  }

  if (key.includes('shuffle')) {
    const active = key.includes('off') || key.includes('disable');
    return {
      icon: 'shuffle',
      color: active ? '#30D158' : COLORS.textPrimary,
    };
  }

  if (key.includes('repeat')) {
    const active = key.includes('off') || key.includes('disable');
    return {
      icon: 'repeat',
      color: active ? '#30D158' : COLORS.textPrimary,
    };
  }

  return { icon: 'ellipsis-horizontal-circle-outline', color: COLORS.textPrimary };
}

function formatTime(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export const ExpandedMediaPopup: React.FC<ExpandedMediaPopupProps> = ({
  visible,
  media,
  volume,
  audioOutputName,
  audioOutputType,
  panelAlign = 'right',
  blurTarget,
  onPlayPause,
  onNext,
  onPrevious,
  onSeek,
  onCustomAction,
  onChangeVolume,
  onOpenAudioOutput,
  onClose,
}) => {
  const insets = useSafeAreaInsets();
  const { width: windowWidth } = useWindowDimensions();
  const isTablet = windowWidth >= 600;
  const [seekTrackWidth, setSeekTrackWidth] = useState(240);
  const [volTrackWidth, setVolTrackWidth] = useState(190);
  const [localPositionMs, setLocalPositionMs] = useState(media?.positionMs ?? 0);

  const openProgress = useSharedValue(0);
  const seekRatio = useSharedValue(0);
  const volRatio = useSharedValue(volume);
  const isSeeking = useSharedValue(false);
  const isDraggingVol = useSharedValue(false);

  const durationMs = media?.durationMs ?? 0;

  useEffect(() => {
    if (!visible) return;
    openProgress.value = 0;
    openProgress.value = withSpring(1, GLASS_SPRING_FLUID);
  }, [visible, openProgress]);

  useEffect(() => {
    if (!isSeeking.value) {
      const pos = media?.positionMs ?? 0;
      setLocalPositionMs(pos);
      seekRatio.value =
        durationMs > 0 ? Math.max(0, Math.min(1, pos / durationMs)) : 0;
    }
  }, [media?.positionMs, durationMs, isSeeking, seekRatio]);

  // Smoothly tick elapsed time while playing and popup is visible
  useEffect(() => {
    if (!visible || !media?.isPlaying || durationMs <= 0) return;
    const interval = setInterval(() => {
      if (isSeeking.value) return;
      setLocalPositionMs((prev) => {
        const next = Math.min(durationMs, prev + 1000);
        seekRatio.value = next / durationMs;
        return next;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [visible, media?.isPlaying, durationMs, isSeeking, seekRatio]);

  useEffect(() => {
    if (!isDraggingVol.value) {
      volRatio.value = withSpring(
        Math.max(0, Math.min(1, volume)),
        GLASS_SPRING_SNAPPY
      );
    }
  }, [volume, isDraggingVol, volRatio]);

  const cardAnimStyle = useAnimatedStyle(() => ({
    opacity: openProgress.value,
    transform: [{ scale: 0.84 + openProgress.value * 0.16 }],
  }));

  const seekFillStyle = useAnimatedStyle(() => ({
    width: `${Math.round(seekRatio.value * 100)}%`,
  }));

  const volFillStyle = useAnimatedStyle(() => ({
    width: `${Math.round(volRatio.value * 100)}%`,
  }));

  const commitSeek = (ratio: number) => {
    if (durationMs <= 0) return;
    const ms = Math.round(ratio * durationMs);
    setLocalPositionMs(ms);
    onSeek(ms);
  };

  const seekPan = Gesture.Pan()
    .onBegin((e) => {
      isSeeking.value = true;
      const r = Math.max(0, Math.min(1, e.x / Math.max(1, seekTrackWidth)));
      seekRatio.value = r;
      runOnJS(hapticLight)();
    })
    .onUpdate((e) => {
      const r = Math.max(0, Math.min(1, e.x / Math.max(1, seekTrackWidth)));
      seekRatio.value = r;
    })
    .onFinalize(() => {
      isSeeking.value = false;
      runOnJS(commitSeek)(seekRatio.value);
    });

  const seekTap = Gesture.Tap().onEnd((e) => {
    const r = Math.max(0, Math.min(1, e.x / Math.max(1, seekTrackWidth)));
    seekRatio.value = withSpring(r, GLASS_SPRING_SNAPPY);
    runOnJS(hapticLight)();
    runOnJS(commitSeek)(r);
  });

  const volPan = Gesture.Pan()
    .onBegin((e) => {
      isDraggingVol.value = true;
      const r = Math.max(0, Math.min(1, e.x / Math.max(1, volTrackWidth)));
      volRatio.value = r;
      runOnJS(hapticLight)();
      runOnJS(onChangeVolume)(r);
    })
    .onUpdate((e) => {
      const r = Math.max(0, Math.min(1, e.x / Math.max(1, volTrackWidth)));
      volRatio.value = r;
      runOnJS(onChangeVolume)(r);
    })
    .onFinalize(() => {
      isDraggingVol.value = false;
      runOnJS(onChangeVolume)(volRatio.value);
    });

  const volTap = Gesture.Tap().onEnd((e) => {
    const r = Math.max(0, Math.min(1, e.x / Math.max(1, volTrackWidth)));
    volRatio.value = withSpring(r, GLASS_SPRING_SNAPPY);
    runOnJS(hapticLight)();
    runOnJS(onChangeVolume)(r);
  });

  if (!visible) return null;

  const elapsedLabel = formatTime(localPositionMs);
  const remainingLabel =
    durationMs > 0
      ? `-${formatTime(Math.max(0, durationMs - localPositionMs))}`
      : '-0:00';

  const tabletAlignItems =
    panelAlign === 'left'
      ? 'flex-start'
      : panelAlign === 'center'
        ? 'center'
        : 'flex-end';

  return (
    <View style={styles.popupRoot}>
      {blurTarget && (
        <BlurView
          blurTarget={blurTarget}
          blurMethod="dimezisBlurViewSdk31Plus"
          intensity={34}
          blurReductionFactor={2}
          tint="default"
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
      )}
      <Pressable
        style={[
          styles.backdrop,
          isTablet && {
            justifyContent: 'flex-start',
            alignItems: tabletAlignItems,
            paddingTop: insets.top + 60,
            paddingHorizontal: 32,
          },
        ]}
        onPress={onClose}
      >
      <Animated.View
        style={[styles.cardWrap, cardAnimStyle]}
        onStartShouldSetResponder={() => true}
      >
        <LiquidGlassSurface
          variant="clear"
          borderRadius={36}
          blurTarget={blurTarget}
          style={styles.cardShadow}
          contentStyle={styles.cardContent}
        >
          {/* Large Square Rounded Album Art */}
          <Pressable
            onPress={() => {
              if (media?.packageName) {
                hapticLight();
                onClose();
                launchApp(media.packageName);
              }
            }}
            style={styles.artContainer}
          >
            {media?.artworkUri ? (
              <Image
                source={{ uri: media.artworkUri }}
                style={styles.artwork}
                resizeMode="cover"
              />
            ) : (
              <View style={styles.artPlaceholder}>
                <Ionicons
                  name="musical-notes"
                  size={64}
                  color="rgba(255, 255, 255, 0.55)"
                />
              </View>
            )}
          </Pressable>

          {/* Track Title + Artist + Open App */}
          <View style={styles.metaRow}>
            <View style={styles.metaTextWrap}>
              <Text style={styles.title} numberOfLines={1}>
                {media?.title || 'Not Playing'}
              </Text>
              <Text style={styles.artist} numberOfLines={1}>
                {media?.artist || media?.album || 'Open a music app to play'}
              </Text>
            </View>
            {Boolean(media?.packageName) && (
              <Pressable
                onPress={() => {
                  hapticLight();
                  onClose();
                  launchApp(media!.packageName);
                }}
                hitSlop={10}
              >
                <Ionicons
                  name="ellipsis-horizontal"
                  size={20}
                  color={COLORS.textSecondary}
                />
              </Pressable>
            )}
          </View>

          {/* Interactive Scrubber Progress Bar */}
          <View style={styles.scrubberSection}>
            <GestureDetector gesture={Gesture.Race(seekPan, seekTap)}>
              <View
                style={styles.scrubberHitArea}
                onLayout={(e: LayoutChangeEvent) =>
                  setSeekTrackWidth(e.nativeEvent.layout.width)
                }
              >
                <View style={styles.scrubberTrack}>
                  <Animated.View style={[styles.scrubberFill, seekFillStyle]} />
                </View>
              </View>
            </GestureDetector>
            <View style={styles.timeRow}>
              <Text style={styles.timeLabel}>{elapsedLabel}</Text>
              <Text style={styles.timeLabel}>{remainingLabel}</Text>
            </View>
          </View>

          {/* Real App Custom Action (Left) + Previous / Play-Pause / Next + Secondary Custom Action (Right) */}
          {(() => {
            const actions = media?.customActions ?? [];
            // Prefer Like / Collection / Favorite action on the left slot (Spotify, YouTube Music, etc.)
            const likeIdx = actions.findIndex((a) => {
              const k = `${a.action} ${a.name}`.toLowerCase();
              return (
                k.includes('like') ||
                k.includes('heart') ||
                k.includes('collection') ||
                k.includes('favorite') ||
                k.includes('thumb_up')
              );
            });
            const primaryAction =
              likeIdx >= 0 ? actions[likeIdx] : actions[0] ?? null;
            const secondaryAction =
              actions.find((a) => a.action !== primaryAction?.action) ?? null;

            const primaryVisual = primaryAction
              ? resolveCustomActionIcon(primaryAction)
              : null;
            const secondaryVisual = secondaryAction
              ? resolveCustomActionIcon(secondaryAction)
              : null;

            return (
              <View style={styles.transportRow}>
                {primaryAction && primaryVisual ? (
                  <Pressable
                    onPress={() => {
                      hapticSelection();
                      onCustomAction(primaryAction.action);
                    }}
                    hitSlop={10}
                    style={styles.sideAction}
                    accessibilityLabel={primaryAction.name || primaryAction.action}
                  >
                    <Ionicons
                      name={primaryVisual.icon}
                      size={23}
                      color={primaryVisual.color}
                    />
                  </Pressable>
                ) : (
                  <View style={styles.sideAction} />
                )}

                <View style={styles.centerTransport}>
                  <Pressable
                    onPress={() => {
                      hapticLight();
                      onPrevious();
                    }}
                    hitSlop={10}
                  >
                    <Ionicons
                      name="play-back"
                      size={30}
                      color={COLORS.textPrimary}
                    />
                  </Pressable>

                  <Pressable
                    onPress={() => {
                      hapticSelection();
                      onPlayPause();
                    }}
                    hitSlop={12}
                  >
                    <Ionicons
                      name={media?.isPlaying ? 'pause' : 'play'}
                      size={38}
                      color={COLORS.textPrimary}
                    />
                  </Pressable>

                  <Pressable
                    onPress={() => {
                      hapticLight();
                      onNext();
                    }}
                    hitSlop={10}
                  >
                    <Ionicons
                      name="play-forward"
                      size={30}
                      color={COLORS.textPrimary}
                    />
                  </Pressable>
                </View>

                {secondaryAction && secondaryVisual ? (
                  <Pressable
                    onPress={() => {
                      hapticSelection();
                      onCustomAction(secondaryAction.action);
                    }}
                    hitSlop={10}
                    style={styles.sideAction}
                    accessibilityLabel={
                      secondaryAction.name || secondaryAction.action
                    }
                  >
                    <Ionicons
                      name={secondaryVisual.icon}
                      size={22}
                      color={secondaryVisual.color}
                    />
                  </Pressable>
                ) : (
                  <View style={styles.sideAction} />
                )}
              </View>
            );
          })()}

          {/* Horizontal Volume Slider Row */}
          <View style={styles.volumeRow}>
            <Ionicons
              name="volume-low"
              size={16}
              color="rgba(255, 255, 255, 0.72)"
            />
            <GestureDetector gesture={Gesture.Race(volPan, volTap)}>
              <View
                style={styles.volumeHitArea}
                onLayout={(e: LayoutChangeEvent) =>
                  setVolTrackWidth(e.nativeEvent.layout.width)
                }
              >
                <View style={styles.volumeTrack}>
                  <Animated.View style={[styles.volumeFill, volFillStyle]} />
                </View>
              </View>
            </GestureDetector>
            <Ionicons
              name="volume-high"
              size={16}
              color="rgba(255, 255, 255, 0.72)"
            />
          </View>

          {/* Bottom Output Device Pill */}
          <View style={styles.outputRow}>
            <Pressable
              onPress={() => {
                hapticLight();
                onOpenAudioOutput();
              }}
              style={styles.outputPill}
            >
              <Ionicons
                name={
                  audioOutputType === 'bluetooth'
                    ? 'bluetooth'
                    : audioOutputType === 'headphones'
                      ? 'headset-outline'
                      : 'phone-portrait-outline'
                }
                size={14}
                color={COLORS.textPrimary}
              />
              <Text style={styles.outputText} numberOfLines={1}>
                {audioOutputName || 'Phone Speaker'}
              </Text>
            </Pressable>
          </View>
        </LiquidGlassSurface>
      </Animated.View>
      </Pressable>
    </View>
  );
};

const styles = StyleSheet.create({
  popupRoot: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 120,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 12, 24, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  cardWrap: {
    width: '100%',
    maxWidth: 320,
  },
  cardShadow: {
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 22 },
    shadowOpacity: 0.4,
    shadowRadius: 32,
    elevation: 20,
  },
  cardContent: {
    padding: 20,
    gap: 16,
  },
  artContainer: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.35,
    shadowRadius: 16,
    elevation: 10,
  },
  artwork: {
    width: '100%',
    height: '100%',
  },
  artPlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  metaRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 12,
  },
  metaTextWrap: {
    flex: 1,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    color: COLORS.textPrimary,
    letterSpacing: -0.2,
  },
  artist: {
    fontSize: 14,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  scrubberSection: {
    gap: 6,
  },
  scrubberHitArea: {
    paddingVertical: 6,
  },
  scrubberTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.28)',
    overflow: 'hidden',
  },
  scrubberFill: {
    height: '100%',
    borderRadius: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.94)',
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  timeLabel: {
    fontSize: 11,
    fontWeight: '500',
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  transportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 2,
  },
  sideAction: {
    width: 32,
    alignItems: 'center',
  },
  centerTransport: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 28,
  },
  volumeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  volumeHitArea: {
    flex: 1,
    paddingVertical: 8,
  },
  volumeTrack: {
    height: 5,
    borderRadius: 2.5,
    backgroundColor: 'rgba(255, 255, 255, 0.28)',
    overflow: 'hidden',
  },
  volumeFill: {
    height: '100%',
    borderRadius: 2.5,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
  },
  outputRow: {
    alignItems: 'center',
    marginTop: 2,
  },
  outputPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.34)',
  },
  outputText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
});
