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
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, LiquidGlassSurface, RADII } from '../design-system';
import { ActiveMediaSession, MediaCustomAction } from '../native/systemBridge';
import { launchApp } from '../native/launcherBridge';
import {
  GLASS_SPRING_SNAPPY,
  hapticLight,
  hapticSelection,
} from '../animations/springs';

export interface ControlCentreMediaPageProps {
  media: ActiveMediaSession | null;
  volume: number;
  audioOutputName: string;
  audioOutputType: 'speaker' | 'bluetooth' | 'headphones';
  isActive: boolean;
  onPlayPause: () => void;
  onNext: () => void;
  onPrevious: () => void;
  onSeek: (positionMs: number) => void;
  onCustomAction: (actionId: string) => void;
  onChangeVolume: (normalized: number) => void;
  onOpenAudioOutput: () => void;
  onClosePanel: () => void;
}

function formatTime(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function resolveActionIcon(item: MediaCustomAction): {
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
    return {
      icon: key.includes('thumb') ? 'thumbs-up' : 'heart',
      color: '#30D158',
    };
  }
  if (
    key.includes('like') ||
    key.includes('heart') ||
    key.includes('collection') ||
    key.includes('favorite') ||
    key.includes('save')
  ) {
    return {
      icon: key.includes('thumb') ? 'thumbs-up-outline' : 'heart-outline',
      color: COLORS.textPrimary,
    };
  }
  if (key.includes('dislike') || key.includes('thumb_down')) {
    return { icon: 'thumbs-down-outline', color: COLORS.textPrimary };
  }
  if (key.includes('shuffle')) {
    const active = key.includes('off') || key.includes('disable');
    return { icon: 'shuffle', color: active ? '#30D158' : COLORS.textPrimary };
  }
  if (key.includes('repeat')) {
    const active = key.includes('off') || key.includes('disable');
    return { icon: 'repeat', color: active ? '#30D158' : COLORS.textPrimary };
  }
  return {
    icon: 'ellipsis-horizontal-circle-outline',
    color: COLORS.textPrimary,
  };
}

export const ControlCentreMediaPage: React.FC<ControlCentreMediaPageProps> =
  React.memo(
    ({
      media,
      volume,
      audioOutputName,
      audioOutputType,
      isActive,
      onPlayPause,
      onNext,
      onPrevious,
      onSeek,
      onCustomAction,
      onChangeVolume,
      onOpenAudioOutput,
      onClosePanel,
    }) => {
      const { width: windowWidth } = useWindowDimensions();
      const isTablet = windowWidth >= 600;
      const [seekTrackWidth, setSeekTrackWidth] = useState(240);
      const [volTrackWidth, setVolTrackWidth] = useState(190);
      const [localPositionMs, setLocalPositionMs] = useState(
        media?.positionMs ?? 0
      );

      const seekRatio = useSharedValue(0);
      const volRatio = useSharedValue(volume);
      const isSeeking = useSharedValue(false);
      const isDraggingVol = useSharedValue(false);

      const durationMs = media?.durationMs ?? 0;

      useEffect(() => {
        if (!isSeeking.value) {
          const pos = media?.positionMs ?? 0;
          setLocalPositionMs(pos);
          seekRatio.value =
            durationMs > 0 ? Math.max(0, Math.min(1, pos / durationMs)) : 0;
        }
      }, [media?.positionMs, durationMs, isSeeking, seekRatio]);

      useEffect(() => {
        if (!isActive || !media?.isPlaying || durationMs <= 0) return;
        const interval = setInterval(() => {
          if (isSeeking.value) return;
          setLocalPositionMs((prev) => {
            const next = Math.min(durationMs, prev + 1000);
            seekRatio.value = next / durationMs;
            return next;
          });
        }, 1000);
        return () => clearInterval(interval);
      }, [isActive, media?.isPlaying, durationMs, isSeeking, seekRatio]);

      useEffect(() => {
        if (!isDraggingVol.value) {
          volRatio.value = withSpring(
            Math.max(0, Math.min(1, volume)),
            GLASS_SPRING_SNAPPY
          );
        }
      }, [volume, isDraggingVol, volRatio]);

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
          seekRatio.value = Math.max(
            0,
            Math.min(1, e.x / Math.max(1, seekTrackWidth))
          );
          runOnJS(hapticLight)();
        })
        .onUpdate((e) => {
          seekRatio.value = Math.max(
            0,
            Math.min(1, e.x / Math.max(1, seekTrackWidth))
          );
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

      const actions = media?.customActions ?? [];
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
      const primaryAction = likeIdx >= 0 ? actions[likeIdx] : actions[0] ?? null;
      const secondaryAction =
        actions.find((a) => a.action !== primaryAction?.action) ?? null;
      const primaryVisual = primaryAction
        ? resolveActionIcon(primaryAction)
        : null;
      const secondaryVisual = secondaryAction
        ? resolveActionIcon(secondaryAction)
        : null;

      return (
        <View
          style={[
            styles.pageCenter,
            isTablet && styles.pageTopTablet,
          ]}
        >
          <View
            style={styles.cardWrap}
            onStartShouldSetResponder={() => true}
          >
            <LiquidGlassSurface
              variant="clear"
              borderRadius={34}
              blurEnabled={false}
              contentStyle={styles.cardContent}
            >
              <Text style={styles.sectionKicker}>Now Playing</Text>

              <Pressable
                onPress={() => {
                  if (media?.packageName) {
                    hapticLight();
                    onClosePanel();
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
                      size={56}
                      color="rgba(255, 255, 255, 0.55)"
                    />
                  </View>
                )}
              </Pressable>

              <View style={styles.metaRow}>
                <View style={styles.metaTextWrap}>
                  <Text style={styles.title} numberOfLines={1}>
                    {media?.title || 'Not Playing'}
                  </Text>
                  <Text style={styles.artist} numberOfLines={1}>
                    {media?.artist || media?.album || 'Start audio in any app'}
                  </Text>
                </View>
                {Boolean(media?.packageName) && (
                  <Pressable
                    onPress={() => {
                      hapticLight();
                      onClosePanel();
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

              <View style={styles.scrubberSection}>
                <GestureDetector gesture={Gesture.Race(seekPan, seekTap)}>
                  <View
                    style={styles.scrubberHitArea}
                    onLayout={(e: LayoutChangeEvent) =>
                      setSeekTrackWidth(e.nativeEvent.layout.width)
                    }
                  >
                    <View style={styles.scrubberTrack}>
                      <Animated.View
                        style={[styles.scrubberFill, seekFillStyle]}
                      />
                    </View>
                  </View>
                </GestureDetector>
                <View style={styles.timeRow}>
                  <Text style={styles.timeLabel}>
                    {formatTime(localPositionMs)}
                  </Text>
                  <Text style={styles.timeLabel}>
                    {durationMs > 0
                      ? `-${formatTime(Math.max(0, durationMs - localPositionMs))}`
                      : '-0:00'}
                  </Text>
                </View>
              </View>

              <View style={styles.transportRow}>
                {primaryAction && primaryVisual ? (
                  <Pressable
                    onPress={() => {
                      hapticSelection();
                      onCustomAction(primaryAction.action);
                    }}
                    hitSlop={10}
                    style={styles.sideAction}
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
                      size={28}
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
                      size={36}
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
                      size={28}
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
          </View>
        </View>
      );
    }
  );

const styles = StyleSheet.create({
  pageCenter: {
    flex: 1,
    justifyContent: 'center',
  },
  pageTopTablet: {
    justifyContent: 'flex-start',
    paddingTop: 4,
  },
  cardWrap: {
    width: '100%',
  },
  cardContent: {
    padding: 18,
    gap: 14,
  },
  sectionKicker: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  artContainer: {
    width: '78%',
    alignSelf: 'center',
    aspectRatio: 1,
    borderRadius: 20,
    overflow: 'hidden',
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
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
  },
  artist: {
    fontSize: 13,
    color: COLORS.textSecondary,
    marginTop: 2,
  },
  scrubberSection: {
    gap: 4,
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
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  transportRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  sideAction: {
    width: 32,
    alignItems: 'center',
  },
  centerTransport: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 26,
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
  },
  outputPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 7,
    borderRadius: RADII.pill,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.34)',
  },
  outputText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
});
