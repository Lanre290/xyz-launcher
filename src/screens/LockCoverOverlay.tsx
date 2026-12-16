import React, { ComponentRef, RefObject, useEffect, useMemo, useState } from 'react';
import {
  Image,
  LayoutChangeEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { useImage } from '@shopify/react-native-skia';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  Easing,
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import {
  COLORS,
  GlassEnvironmentProvider,
  LiquidGlassSurface,
  RADII,
  SPACING,
  useGlassEnvironment,
} from '../design-system';
import {
  GlassNotificationItem,
  MediaCustomAction,
  NotificationsBridge,
  SystemControlBridge,
} from '../native/systemBridge';
import { launchApp } from '../native/launcherBridge';
import { useNotificationsAndMedia } from '../hooks/useNotificationsAndMedia';
import { useSystemControls } from '../hooks/useSystemControls';
import { useLiveClock } from '../hooks/useLiveClock';
import { LiquidGlassClockText } from '../components/LiquidGlassClockText';
import { LockClockCustomizerSheet } from '../components/LockClockCustomizerSheet';
import {
  DEFAULT_LOCK_CLOCK_CONFIG,
  loadLockClockConfig,
  LockClockConfig,
  saveLockClockConfig,
} from '../services/lockClockService';
import { LockScreenBridge } from '../native/lockScreenBridge';
import {
  GLASS_SPRING_FLUID,
  hapticLight,
  hapticSelection,
} from '../animations/springs';

export interface LockCoverOverlayProps {
  visible: boolean;
  blurTarget?: RefObject<ComponentRef<typeof View> | null>;
  onClose: () => void;
}

interface NotificationGroup {
  id: string;
  primary: GlassNotificationItem;
  count: number;
  items: GlassNotificationItem[];
}

function formatRelativeTime(postTime: number): string {
  const diffSec = Math.max(0, Math.floor((Date.now() - postTime) / 1000));
  if (diffSec < 60) return 'now';
  const diffMin = Math.floor(diffSec / 60);
  if (diffMin < 60) return `${diffMin}m`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h`;
  return `${Math.floor(diffHr / 24)}d`;
}

function formatMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

function resolveCustomActionVisual(ca: MediaCustomAction): {
  icon: keyof typeof Ionicons.glyphMap;
  active: boolean;
} {
  const hay = `${ca.action} ${ca.name}`.toLowerCase();
  if (
    hay.includes('unlike') ||
    hay.includes('remove_from') ||
    hay.includes('saved') ||
    hay.includes('unheart')
  ) {
    return { icon: 'heart', active: true };
  }
  if (
    hay.includes('like') ||
    hay.includes('heart') ||
    hay.includes('favorite') ||
    hay.includes('add_to_collection')
  ) {
    return { icon: 'heart-outline', active: false };
  }
  if (hay.includes('thumbs_up') || hay.includes('upvote')) {
    return { icon: 'thumbs-up-outline', active: false };
  }
  if (hay.includes('thumbs_down') || hay.includes('dislike')) {
    return { icon: 'thumbs-down-outline', active: false };
  }
  if (hay.includes('shuffle')) {
    return {
      icon: 'shuffle',
      active: hay.includes('on') || hay.includes('disable'),
    };
  }
  if (hay.includes('repeat')) {
    return {
      icon: 'repeat',
      active: hay.includes('on') || hay.includes('one') || hay.includes('all'),
    };
  }
  return { icon: 'sparkles-outline', active: false };
}

export const LockCoverOverlay: React.FC<LockCoverOverlayProps> = ({
  visible,
  onClose,
}) => {
  const insets = useSafeAreaInsets();
  const [mounted, setMounted] = useState(visible);
  const [clockConfig, setClockConfig] = useState<LockClockConfig>(
    DEFAULT_LOCK_CLOCK_CONFIG
  );
  const [customizerVisible, setCustomizerVisible] = useState(false);
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});
  const now = useLiveClock(mounted);

  const {
    notifications,
    media,
    dismissNotification,
    openNotification,
    playPause,
    nextTrack,
    previousTrack,
    triggerCustomAction,
  } = useNotificationsAndMedia(mounted);
  const sys = useSystemControls(mounted);

  const [livePosMs, setLivePosMs] = useState(0);
  const [scrubWidth, setScrubWidth] = useState(240);
  const [isScrubbing, setIsScrubbing] = useState(false);

  const progress = useSharedValue(0);
  const dragY = useSharedValue(0);

  useEffect(() => {
    loadLockClockConfig().then((loaded) => {
      setClockConfig(loaded);
      LockScreenBridge.setShowWhenLocked(loaded.showOnScreenWake).catch(() => {});
    });
  }, []);

  const handleUpdateClockConfig = (patch: Partial<LockClockConfig>) => {
    setClockConfig((prev) => {
      const next = { ...prev, ...patch };
      saveLockClockConfig(next);
      if (patch.showOnScreenWake !== undefined) {
        LockScreenBridge.setShowWhenLocked(next.showOnScreenWake).catch(() => {});
      }
      return next;
    });
  };

  const handleDismissAndUnlock = () => {
    setCustomizerVisible(false);
    LockScreenBridge.requestUnlock().catch(() => {});
    onClose();
  };

  useEffect(() => {
    if (!isScrubbing) {
      setLivePosMs(media?.positionMs ?? 0);
    }
  }, [media?.positionMs, media?.title, isScrubbing]);

  useEffect(() => {
    if (!mounted || !media?.isPlaying || isScrubbing || !media?.durationMs) {
      return;
    }
    const t = setInterval(() => {
      setLivePosMs((p) => Math.min(media.durationMs, p + 1000));
    }, 1000);
    return () => clearInterval(t);
  }, [mounted, media?.isPlaying, media?.durationMs, isScrubbing]);

  const handleScrubAtX = (x: number, commit: boolean) => {
    if (!media?.durationMs || media.durationMs <= 0) return;
    const ratio = Math.max(0, Math.min(1, x / Math.max(1, scrubWidth)));
    const targetMs = Math.round(ratio * media.durationMs);
    setLivePosMs(targetMs);
    if (commit) {
      setIsScrubbing(false);
      hapticSelection();
      NotificationsBridge.mediaSeekTo(targetMs).catch(() => {});
    }
  };

  const scrubGesture = useMemo(() => {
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
  }, [scrubWidth, media?.durationMs]);

  const { primaryCustomAction, secondaryCustomAction } = useMemo(() => {
    const actions = media?.customActions ?? [];
    if (actions.length === 0) {
      return { primaryCustomAction: null, secondaryCustomAction: null };
    }
    const likeIdx = actions.findIndex((a) => {
      const hay = `${a.action} ${a.name}`.toLowerCase();
      return (
        hay.includes('like') ||
        hay.includes('heart') ||
        hay.includes('favorite') ||
        hay.includes('collection') ||
        hay.includes('thumbs_up')
      );
    });
    const primary = likeIdx >= 0 ? actions[likeIdx] : actions[0];
    const secondary = actions.find((a) => a.action !== primary.action) ?? null;
    return { primaryCustomAction: primary, secondaryCustomAction: secondary };
  }, [media?.customActions]);

  const finishUnmount = () => {
    requestAnimationFrame(() => {
      setMounted(false);
    });
  };

  useEffect(() => {
    if (visible) {
      setMounted(true);
      dragY.value = 0;
      progress.value = 0;
      progress.value = withSpring(1, {
        damping: 22,
        stiffness: 290,
        mass: 0.74,
        overshootClamping: false,
      });
    } else if (mounted) {
      progress.value = withTiming(
        0,
        {
          duration: 200,
          easing: Easing.bezier(0.4, 0, 0.8, 1),
        },
        (finished) => {
          if (finished) {
            runOnJS(finishUnmount)();
          }
        }
      );
    }
  }, [visible, mounted, progress, dragY]);

  const dismissGesture = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetY(-28)
        .onUpdate((e) => {
          if (e.translationY < 0) {
            dragY.value = e.translationY;
          }
        })
        .onEnd((e) => {
          if (e.translationY < -76 || e.velocityY < -650) {
            runOnJS(hapticLight)();
            runOnJS(handleDismissAndUnlock)();
          } else {
            dragY.value = withSpring(0, GLASS_SPRING_FLUID);
          }
        }),
    [dragY]
  );

  const backdropAnimStyle = useAnimatedStyle(() => {
    const dragFade = interpolate(
      dragY.value,
      [-280, 0],
      [0.15, 1],
      Extrapolation.CLAMP
    );
    return {
      opacity: progress.value * dragFade,
    };
  });

  const animStyle = useAnimatedStyle(() => {
    const translateY =
      interpolate(progress.value, [0, 1], [-56, 0], Extrapolation.CLAMP) +
      dragY.value;
    return {
      opacity: interpolate(
        progress.value,
        [0, 0.45],
        [0, 1],
        Extrapolation.CLAMP
      ),
      transform: [{ translateY }],
    };
  });

  const groupedNotifications = useMemo<NotificationGroup[]>(() => {
    const map = new Map<string, GlassNotificationItem[]>();
    for (const item of notifications) {
      const groupId = item.groupKey || item.packageName;
      const existing = map.get(groupId) ?? [];
      existing.push(item);
      map.set(groupId, existing);
    }
    return Array.from(map.entries()).map(([id, items]) => ({
      id,
      primary: items[0],
      count: items.length,
      items,
    }));
  }, [notifications]);

  const hours = now.getHours().toString();
  const minutes = now.getMinutes().toString().padStart(2, '0');
  const dateLabel = now.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });

  const hasMedia = Boolean(media && (media.title || media.artist));
  const hasBottomContent = hasMedia || groupedNotifications.length > 0;
  const mediaProgress =
    media && media.durationMs > 0
      ? Math.max(0, Math.min(1, livePosMs / media.durationMs))
      : 0;

  const parentGlassEnv = useGlassEnvironment();
  const showAlbumArtBg = Boolean(
    clockConfig.albumArtWallpaper && media?.artworkUri
  );
  const albumArtSkImage = useImage(showAlbumArtBg ? media!.artworkUri : null);

  const lockGlassEnv = useMemo(
    () =>
      showAlbumArtBg && albumArtSkImage
        ? {
            ...parentGlassEnv,
            backdropMode: 'custom-photo' as const,
            wallpaperImage: albumArtSkImage,
          }
        : parentGlassEnv,
    [showAlbumArtBg, albumArtSkImage, parentGlassEnv]
  );

  if (!mounted) return null;

  return (
    <GlassEnvironmentProvider value={lockGlassEnv}>
      <Animated.View
        style={[styles.overlayRoot, backdropAnimStyle]}
        pointerEvents={visible ? 'auto' : 'none'}
        renderToHardwareTextureAndroid
      >
        {/* Crisp Full-Bleed Wallpaper (Active Album Cover when playing, or clean transparent view over Home Wallpaper) */}
        {showAlbumArtBg && media?.artworkUri ? (
          <View style={StyleSheet.absoluteFill} pointerEvents="none">
            <Image
              source={{ uri: media.artworkUri }}
              style={styles.albumBgImage}
              resizeMode="cover"
            />
            <LinearGradient
              colors={[
                'rgba(0, 0, 0, 0.24)',
                'rgba(0, 0, 0, 0.04)',
                'rgba(0, 0, 0, 0.42)',
              ]}
              locations={[0, 0.45, 1]}
              style={StyleSheet.absoluteFill}
            />
          </View>
        ) : (
          <LinearGradient
            colors={[
              'rgba(0, 0, 0, 0.22)',
              'rgba(0, 0, 0, 0.05)',
              'rgba(0, 0, 0, 0.34)',
            ]}
            locations={[0, 0.45, 1]}
            style={StyleSheet.absoluteFill}
            pointerEvents="none"
          />
        )}

        <GestureDetector gesture={dismissGesture}>
          <Animated.View
            style={[
              styles.container,
              animStyle,
              {
                paddingTop: insets.top + 22,
                paddingBottom: Math.max(insets.bottom, 16),
              },
            ]}
          >
            {/* TOP: Clean Apple Date + Giant Stretched Liquid Glass Clock (Long-press clock to customize) */}
            <Pressable
              onLongPress={() => {
                hapticSelection();
                setCustomizerVisible((v) => !v);
              }}
              delayLongPress={260}
              style={styles.clockBlock}
            >
              <Text style={styles.dateText}>{dateLabel}</Text>
              <LiquidGlassClockText
                timeString={`${hours}:${minutes}`}
                config={clockConfig}
                compact={hasBottomContent || customizerVisible}
              />
            </Pressable>

            {/* MIDDLE/BOTTOM: Either Font & Color Customizer Sheet OR Bottom-Anchored Notifications + Media */}
            {customizerVisible ? (
              <ScrollView
                style={styles.bottomStack}
                contentContainerStyle={styles.bottomStackContent}
                showsVerticalScrollIndicator={false}
              >
                <LockClockCustomizerSheet
                  visible={customizerVisible}
                  config={clockConfig}
                  onUpdate={handleUpdateClockConfig}
                  onClose={() => setCustomizerVisible(false)}
                />
              </ScrollView>
            ) : (
              <ScrollView
                style={styles.bottomStack}
                contentContainerStyle={styles.bottomStackContent}
                showsVerticalScrollIndicator={false}
              >
                {/* Compact Apple-Style Liquid Glass Notifications Stack (anchored at bottom) */}
                {groupedNotifications.map((group) => {
                  const isExpanded = Boolean(expandedKeys[group.id]);
                  return (
                    <Pressable
                      key={group.id}
                      onPress={async () => {
                        hapticLight();
                        const opened = await openNotification(group.primary.key);
                        if (!opened && group.primary.packageName) {
                          await launchApp(group.primary.packageName);
                        }
                        onClose();
                      }}
                      onLongPress={() => {
                        hapticSelection();
                        setExpandedKeys((prev) => ({
                          ...prev,
                          [group.id]: !prev[group.id],
                        }));
                      }}
                    >
                      <LiquidGlassSurface
                        variant="dock"
                        borderRadius={24}
                        refract
                        style={styles.notifCard}
                        contentStyle={styles.notifContent}
                      >
                        <View style={styles.notifIconCircle}>
                          <Ionicons
                            name="notifications"
                            size={16}
                            color={COLORS.textPrimary}
                          />
                        </View>
                        <View style={styles.notifTextCol}>
                          <View style={styles.notifHeaderRow}>
                            <Text style={styles.notifTitle} numberOfLines={1}>
                              {group.primary.title || group.primary.appName}
                            </Text>
                            <View style={styles.notifRightMeta}>
                              <Text style={styles.notifTime}>
                                {formatRelativeTime(group.primary.postTime)}
                              </Text>
                              {group.primary.isClearable && (
                                <Pressable
                                  onPress={(e) => {
                                    e.stopPropagation();
                                    hapticLight();
                                    dismissNotification(group.primary.key);
                                  }}
                                  hitSlop={8}
                                >
                                  <Ionicons
                                    name="close"
                                    size={14}
                                    color="rgba(255,255,255,0.55)"
                                  />
                                </Pressable>
                              )}
                            </View>
                          </View>
                          {Boolean(group.primary.text) && (
                            <Text
                              style={styles.notifBody}
                              numberOfLines={isExpanded ? undefined : 3}
                            >
                              {group.primary.text}
                            </Text>
                          )}
                        </View>
                      </LiquidGlassSurface>
                    </Pressable>
                  );
                })}

                {/* Active Liquid Glass Now Playing Card (only when music is playing) */}
                {hasMedia && media && (
                  <Pressable
                    onPress={() => {
                      if (media.packageName) {
                        hapticLight();
                        onClose();
                        launchApp(media.packageName);
                      }
                    }}
                  >
                    <LiquidGlassSurface
                      variant="dock"
                      borderRadius={26}
                      refract
                      style={styles.mediaCard}
                      contentStyle={styles.mediaContent}
                    >
                      <View style={styles.mediaHeader}>
                        {media.artworkUri ? (
                          <Image
                            source={{ uri: media.artworkUri }}
                            style={styles.mediaArtwork}
                            resizeMode="cover"
                          />
                        ) : (
                          <View style={styles.mediaArtworkFallback}>
                            <Ionicons
                              name="musical-notes"
                              size={20}
                              color={COLORS.textPrimary}
                            />
                          </View>
                        )}
                        <View style={styles.mediaMeta}>
                          <Text style={styles.mediaTitle} numberOfLines={1}>
                            {media.title || 'Now Playing'}
                          </Text>
                          <Text style={styles.mediaArtist} numberOfLines={1}>
                            {media.artist || media.album || media.packageName}
                          </Text>
                        </View>
                        <Pressable
                          onPress={(e) => {
                            e.stopPropagation();
                            hapticLight();
                            SystemControlBridge.openBluetoothSettings();
                          }}
                          hitSlop={8}
                          style={styles.outputIconBtn}
                        >
                          <Ionicons
                            name={
                              sys.state.audioOutputType === 'bluetooth'
                                ? 'bluetooth'
                                : sys.state.audioOutputType === 'headphones'
                                  ? 'headset-outline'
                                  : 'volume-medium-outline'
                            }
                            size={16}
                            color={
                              sys.state.audioOutputType === 'bluetooth'
                                ? COLORS.accentBlue
                                : COLORS.textSecondary
                            }
                          />
                        </Pressable>
                      </View>

                      {media.durationMs > 0 && (
                        <View
                          style={styles.progressBlock}
                          onStartShouldSetResponder={() => true}
                        >
                          <GestureDetector gesture={scrubGesture}>
                            <View
                              style={styles.scrubTouchArea}
                              onLayout={(e: LayoutChangeEvent) => {
                                const w = e.nativeEvent.layout.width;
                                if (w > 0) setScrubWidth(w);
                              }}
                            >
                              <View style={styles.progressTrack}>
                                <View
                                  style={[
                                    styles.progressFill,
                                    {
                                      width: `${Math.round(mediaProgress * 100)}%`,
                                    },
                                  ]}
                                />
                              </View>
                            </View>
                          </GestureDetector>
                          <View style={styles.timeRow}>
                            <Text style={styles.timeStamp}>
                              {formatMs(livePosMs)}
                            </Text>
                            <Text style={styles.timeStamp}>
                              -{formatMs(Math.max(0, media.durationMs - livePosMs))}
                            </Text>
                          </View>
                        </View>
                      )}

                      <View style={styles.mediaControls}>
                        {primaryCustomAction ? (
                          <Pressable
                            onPress={(e) => {
                              e.stopPropagation();
                              hapticSelection();
                              triggerCustomAction(primaryCustomAction.action);
                            }}
                            hitSlop={10}
                          >
                            <Ionicons
                              name={
                                resolveCustomActionVisual(primaryCustomAction).icon
                              }
                              size={20}
                              color={
                                resolveCustomActionVisual(primaryCustomAction)
                                  .active
                                  ? COLORS.accentGreen
                                  : COLORS.textSecondary
                              }
                            />
                          </Pressable>
                        ) : (
                          <View style={styles.controlSpacer} />
                        )}

                        <Pressable
                          onPress={(e) => {
                            e.stopPropagation();
                            hapticLight();
                            previousTrack();
                          }}
                          hitSlop={10}
                        >
                          <Ionicons
                            name="play-back"
                            size={24}
                            color={COLORS.textPrimary}
                          />
                        </Pressable>
                        <Pressable
                          onPress={(e) => {
                            e.stopPropagation();
                            hapticSelection();
                            playPause();
                          }}
                          hitSlop={10}
                        >
                          <Ionicons
                            name={media.isPlaying ? 'pause' : 'play'}
                            size={30}
                            color={COLORS.textPrimary}
                          />
                        </Pressable>
                        <Pressable
                          onPress={(e) => {
                            e.stopPropagation();
                            hapticLight();
                            nextTrack();
                          }}
                          hitSlop={10}
                        >
                          <Ionicons
                            name="play-forward"
                            size={24}
                            color={COLORS.textPrimary}
                          />
                        </Pressable>

                        {secondaryCustomAction ? (
                          <Pressable
                            onPress={(e) => {
                              e.stopPropagation();
                              hapticSelection();
                              triggerCustomAction(secondaryCustomAction.action);
                            }}
                            hitSlop={10}
                          >
                            <Ionicons
                              name={
                                resolveCustomActionVisual(secondaryCustomAction)
                                  .icon
                              }
                              size={19}
                              color={
                                resolveCustomActionVisual(secondaryCustomAction)
                                  .active
                                  ? COLORS.accentGreen
                                  : COLORS.textSecondary
                              }
                            />
                          </Pressable>
                        ) : (
                          <View style={styles.controlSpacer} />
                        )}
                      </View>
                    </LiquidGlassSurface>
                  </Pressable>
                )}
              </ScrollView>
            )}

            {/* BOTTOM: Exact Apple Circular Liquid Glass Flashlight & Camera Buttons + Home Indicator */}
            <View style={styles.bottomRow}>
              <Pressable
                onPress={() => {
                  hapticSelection();
                  sys.toggleTorch();
                }}
              >
                <LiquidGlassSurface
                  variant="dock"
                  borderRadius={RADII.pill}
                  refract
                  style={styles.shortcutCircle}
                  contentStyle={[
                    styles.shortcutInner,
                    sys.state.torchEnabled && styles.shortcutActive,
                  ]}
                >
                  <Ionicons
                    name="flashlight"
                    size={21}
                    color={
                      sys.state.torchEnabled ? '#1C1C1E' : COLORS.textPrimary
                    }
                  />
                </LiquidGlassSurface>
              </Pressable>

              <Pressable
                onPress={handleDismissAndUnlock}
                style={styles.homeBarHitbox}
              >
                <View style={styles.homeBar} />
              </Pressable>

              <Pressable
                onPress={() => {
                  hapticLight();
                  onClose();
                  sys.openCamera();
                }}
              >
                <LiquidGlassSurface
                  variant="dock"
                  borderRadius={RADII.pill}
                  refract
                  style={styles.shortcutCircle}
                  contentStyle={styles.shortcutInner}
                >
                  <Ionicons
                    name="camera"
                    size={21}
                    color={COLORS.textPrimary}
                  />
                </LiquidGlassSurface>
              </Pressable>
            </View>
          </Animated.View>
        </GestureDetector>
      </Animated.View>
    </GlassEnvironmentProvider>
  );
};

const styles = StyleSheet.create({
  overlayRoot: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    zIndex: 100,
    elevation: 24,
  },
  albumBgImage: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    transform: [{ scale: 1.04 }],
  },
  container: {
    flex: 1,
    paddingHorizontal: 18,
    justifyContent: 'space-between',
  },
  clockBlock: {
    alignItems: 'center',
    paddingTop: 4,
  },
  dateText: {
    fontSize: 19,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.94)',
    letterSpacing: -0.2,
    marginBottom: -4,
  },
  bottomStack: {
    flex: 1,
    marginTop: 12,
  },
  bottomStackContent: {
    flexGrow: 1,
    justifyContent: 'flex-end',
    gap: 10,
    paddingBottom: 14,
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
  },
  notifCard: {
    width: '100%',
  },
  notifContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    backgroundColor: 'rgba(10, 14, 24, 0.28)',
  },
  notifIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 11,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  notifTextCol: {
    flex: 1,
    gap: 2,
  },
  notifHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  notifRightMeta: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  notifTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  notifTime: {
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.68)',
  },
  notifBody: {
    fontSize: 13,
    lineHeight: 17.5,
    color: 'rgba(255, 255, 255, 0.88)',
  },
  mediaCard: {
    width: '100%',
  },
  mediaContent: {
    padding: 14,
    gap: 10,
    backgroundColor: 'rgba(10, 14, 24, 0.26)',
  },
  mediaHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  mediaArtwork: {
    width: 44,
    height: 44,
    borderRadius: 10,
  },
  mediaArtworkFallback: {
    width: 44,
    height: 44,
    borderRadius: 10,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mediaMeta: {
    flex: 1,
  },
  mediaTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  mediaArtist: {
    fontSize: 12.5,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  outputIconBtn: {
    width: 30,
    height: 30,
    borderRadius: 15,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  progressBlock: {
    gap: 2,
  },
  scrubTouchArea: {
    height: 20,
    justifyContent: 'center',
  },
  progressTrack: {
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 2,
    backgroundColor: '#FFFFFF',
  },
  timeRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  timeStamp: {
    fontSize: 10.5,
    color: 'rgba(255, 255, 255, 0.7)',
    fontVariant: ['tabular-nums'],
  },
  mediaControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
  },
  controlSpacer: {
    width: 22,
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingHorizontal: 22,
    paddingTop: 6,
  },
  shortcutCircle: {
    width: 50,
    height: 50,
  },
  shortcutInner: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  shortcutActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
  },
  homeBarHitbox: {
    paddingVertical: 10,
    paddingHorizontal: 28,
  },
  homeBar: {
    width: 134,
    height: 5,
    borderRadius: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.88)',
  },
});
