import React, {
  ComponentRef,
  RefObject,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from 'react';
import {
  Image,
  LayoutChangeEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  cancelAnimation,
  Easing,
  Extrapolation,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Ionicons } from '@expo/vector-icons';
import {
  Blur,
  Canvas,
  Circle,
  Image as SkiaImage,
  LinearGradient as SkiaLinearGradient,
  Mask,
  Rect,
  RoundedRect,
  useImage,
  vec,
} from '@shopify/react-native-skia';
import {
  COLORS,
  GlassEnvironmentProvider,
  LiquidGlassSurface,
  RADII,
} from '../design-system';
import { useGlassEnvironment } from '../design-system/GlassBlurContext';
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
import { LiquidBackdrop } from '../components/LiquidBackdrop';
import { BackdropMode } from '../services/layoutService';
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
  /** Real app icons (packageName -> iconUri) so Lock Screen notifications show true app icons */
  appIcons?: Record<string, string>;
  backdropMode?: BackdropMode;
  customWallpaperUri?: string | null;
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

/** Crisp 6-bar pure-white animated waveform (top-right of Lock Screen Now Playing card) */
const LockWhiteWaveform: React.FC<{ playing: boolean }> = React.memo(
  ({ playing }) => {
    const b1 = useSharedValue(0.32);
    const b2 = useSharedValue(0.62);
    const b3 = useSharedValue(0.95);
    const b4 = useSharedValue(0.74);
    const b5 = useSharedValue(0.52);
    const b6 = useSharedValue(0.30);

    useEffect(() => {
      const bars = [b1, b2, b3, b4, b5, b6];
      const durations = [340, 270, 390, 250, 360, 300];
      const highs = [0.68, 0.92, 1.0, 0.96, 0.82, 0.64];
      const lows = [0.24, 0.34, 0.42, 0.36, 0.28, 0.22];
      const rest = [0.30, 0.58, 0.92, 0.76, 0.52, 0.30];

      if (playing) {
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
          sv.value = withTiming(rest[idx], { duration: 200 });
        });
      }
      return () => {
        bars.forEach((sv) => cancelAnimation(sv));
      };
    }, [playing, b1, b2, b3, b4, b5, b6]);

    const s1 = useAnimatedStyle(() => ({ transform: [{ scaleY: b1.value }] }));
    const s2 = useAnimatedStyle(() => ({ transform: [{ scaleY: b2.value }] }));
    const s3 = useAnimatedStyle(() => ({ transform: [{ scaleY: b3.value }] }));
    const s4 = useAnimatedStyle(() => ({ transform: [{ scaleY: b4.value }] }));
    const s5 = useAnimatedStyle(() => ({ transform: [{ scaleY: b5.value }] }));
    const s6 = useAnimatedStyle(() => ({ transform: [{ scaleY: b6.value }] }));
    const barStyles = [s1, s2, s3, s4, s5, s6];

    return (
      <View style={styles.lockWaveRow}>
        {barStyles.map((st, i) => (
          <Animated.View key={i} style={[styles.lockWaveBar, st]} />
        ))}
      </View>
    );
  }
);

/** Crisp Apple dual wireless-earbuds silhouette (bottom-right Audio Output icon) */
const WirelessEarbudsGlyph: React.FC = React.memo(() => (
  <Canvas style={{ width: 26, height: 24 }}>
    {/* Left earbud head + stem */}
    <Circle cx={8} cy={7.5} r={5} color="#FFFFFF" />
    <Circle cx={6.2} cy={7.2} r={1.3} color="rgba(0,0,0,0.45)" />
    <RoundedRect x={8.4} y={10.5} width={2.7} height={11} r={1.35} color="#FFFFFF" />
    {/* Right earbud head + stem */}
    <Circle cx={18} cy={7.5} r={5} color="#FFFFFF" />
    <Circle cx={19.8} cy={7.2} r={1.3} color="rgba(0,0,0,0.45)" />
    <RoundedRect x={14.9} y={10.5} width={2.7} height={11} r={1.35} color="#FFFFFF" />
  </Canvas>
));

function resolveCustomActionVisual(ca: MediaCustomAction): {
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
} {
  const key = `${ca.action} ${ca.name}`.toLowerCase();

  if (
    key.includes('remove') ||
    key.includes('unlike') ||
    key.includes('unfavorite') ||
    key.includes('unheart') ||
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
    key.includes('save') ||
    key.includes('thumb_up') ||
    key.includes('thumbs_up') ||
    key.includes('upvote')
  ) {
    if (key.includes('thumb')) {
      return { icon: 'thumbs-up-outline', color: COLORS.textPrimary };
    }
    return { icon: 'heart-outline', color: COLORS.textPrimary };
  }

  if (
    key.includes('dislike') ||
    key.includes('thumb_down') ||
    key.includes('thumbs_down')
  ) {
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
    const active =
      key.includes('off') || key.includes('disable') || key.includes('one');
    return {
      icon: 'repeat',
      color: active ? '#30D158' : COLORS.textPrimary,
    };
  }

  return {
    icon: 'ellipsis-horizontal-circle-outline',
    color: COLORS.textPrimary,
  };
}

/**
 * Filters out noisy Android system/ongoing/media-duplicate notifications
 * (like "Charging", "MediaOngoingActivity", and Spotify's duplicate transport card)
 * so only clean, real user alerts show on the Lock Screen — just like Apple iOS 26.
 */
function isRealLockScreenAlert(
  item: GlassNotificationItem,
  activeMediaPackage?: string
): boolean {
  if (item.isOngoing) return false;
  if (
    item.category === 'transport' ||
    item.category === 'sys' ||
    item.category === 'service'
  ) {
    return false;
  }
  const titleLower = item.title.toLowerCase();
  const pkgLower = item.packageName.toLowerCase();
  if (
    titleLower.includes('mediaongoingactivity') ||
    titleLower.startsWith('charging') ||
    pkgLower === 'android' ||
    pkgLower === 'com.android.systemui'
  ) {
    return false;
  }
  if (activeMediaPackage && item.packageName === activeMediaPackage) {
    return false;
  }
  return true;
}

export const LockCoverOverlay: React.FC<LockCoverOverlayProps> = ({
  visible,
  appIcons,
  backdropMode = 'liquid-ocean',
  customWallpaperUri = null,
  onClose,
}) => {
  const insets = useSafeAreaInsets();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const [mounted, setMounted] = useState(visible);
  const [clockConfig, setClockConfig] = useState<LockClockConfig>(
    DEFAULT_LOCK_CLOCK_CONFIG
  );
  const [customizerVisible, setCustomizerVisible] = useState(false);
  const [notifStackExpanded, setNotifStackExpanded] = useState(false);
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

  const overlayRootRef = useRef<ComponentRef<typeof View>>(null);
  const [overlayBounds, setOverlayBounds] = useState<{
    x: number;
    y: number;
    w: number;
    h: number;
  }>({ x: 0, y: 0, w: screenWidth, h: screenHeight });
  const [layoutEpoch, setLayoutEpoch] = useState(0);

  const measureOverlayBounds = useCallback(() => {
    const node = overlayRootRef.current;
    if (node && typeof node.measureInWindow === 'function') {
      node.measureInWindow((x: number, y: number, w: number, h: number) => {
        if (w <= 0 || h <= 0) return;
        setOverlayBounds((prev) =>
          Math.abs(prev.x - x) < 1 &&
          Math.abs(prev.y - y) < 1 &&
          Math.abs(prev.w - w) < 1 &&
          Math.abs(prev.h - h) < 1
            ? prev
            : { x, y, w, h }
        );
      });
    }
  }, []);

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
        hay.includes('save') ||
        hay.includes('remove') ||
        hay.includes('unlike') ||
        hay.includes('unfavorite') ||
        hay.includes('in_collection') ||
        hay.includes('thumb_up') ||
        hay.includes('thumbs_up') ||
        hay.includes('upvote')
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
      setNotifStackExpanded(false);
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

  // Unlock gesture: ONLY triggers when swiping up from the bottom edge / home bar
  const dismissGesture = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetY(-18)
        .onUpdate((e) => {
          if (e.translationY < 0) {
            dragY.value = e.translationY;
          }
        })
        .onEnd((e) => {
          if (e.translationY < -64 || e.velocityY < -550) {
            runOnJS(hapticLight)();
            runOnJS(handleDismissAndUnlock)();
          } else {
            dragY.value = withSpring(0, GLASS_SPRING_FLUID);
          }
        }),
    [dragY]
  );

  // Swipe up from the first notification card -> reveal the full notification stack;
  // Swipe down -> tuck back down to just the 1 latest notification
  const notifRevealGesture = useMemo(
    () =>
      Gesture.Pan()
        .activeOffsetY([-22, 22])
        .onEnd((e) => {
          if (e.translationY < -28 && !notifStackExpanded) {
            runOnJS(hapticSelection)();
            runOnJS(setNotifStackExpanded)(true);
          } else if (e.translationY > 36 && notifStackExpanded) {
            runOnJS(hapticLight)();
            runOnJS(setNotifStackExpanded)(false);
          }
        }),
    [notifStackExpanded]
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
      if (!isRealLockScreenAlert(item, media?.packageName)) continue;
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
  }, [notifications, media?.packageName]);

  // Clean 12-hour Apple Lock Screen clock format ("9:41", "1:51")
  const rawHour = now.getHours() % 12;
  const displayHour = rawHour === 0 ? '12' : String(rawHour);
  const minutes = now.getMinutes().toString().padStart(2, '0');
  const dateLabel = now.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });

  const hasMedia = Boolean(media && (media.title || media.artist));
  const mediaProgress =
    media && media.durationMs > 0
      ? Math.max(0, Math.min(1, livePosMs / media.durationMs))
      : 0;

  useEffect(() => {
    if (!mounted) return;
    const raf = requestAnimationFrame(() => {
      measureOverlayBounds();
      setLayoutEpoch((n) => n + 1);
    });
    const t1 = setTimeout(() => {
      measureOverlayBounds();
      setLayoutEpoch((n) => n + 1);
    }, 320);
    const t2 = setTimeout(() => {
      measureOverlayBounds();
      setLayoutEpoch((n) => n + 1);
    }, 620);
    return () => {
      cancelAnimationFrame(raf);
      clearTimeout(t1);
      clearTimeout(t2);
    };
  }, [
    mounted,
    visible,
    screenWidth,
    screenHeight,
    notifStackExpanded,
    notifications.length,
    media?.title,
    media?.artworkUri,
    customizerVisible,
    measureOverlayBounds,
  ]);

  const showAlbumArtBg = Boolean(
    clockConfig.albumArtWallpaper && media?.artworkUri
  );
  const parentGlassEnv = useGlassEnvironment();
  const albumBgSkImage = useImage(
    showAlbumArtBg && media?.artworkUri ? media.artworkUri : undefined
  );

  const bgWidth = overlayBounds.w > 0 ? overlayBounds.w : screenWidth;
  const bgHeight = overlayBounds.h > 0 ? overlayBounds.h : screenHeight;

  const heroRect = useMemo<[number, number, number, number]>(() => {
    if (!albumBgSkImage) {
      return [0, 0, bgWidth, bgHeight];
    }
    const imgW = Math.max(1, albumBgSkImage.width());
    const imgH = Math.max(1, albumBgSkImage.height());
    const imgAspect = imgW / imgH;
    const maxHeroH = Math.round(bgHeight * 0.68);
    let heroW = bgWidth;
    let heroH = Math.round(heroW / imgAspect);
    if (heroH > maxHeroH) {
      heroH = maxHeroH;
      heroW = Math.round(heroH * imgAspect);
    }
    const heroX = Math.round((bgWidth - heroW) / 2);
    const heroY = Math.round((bgHeight - heroH) * 0.43);
    return [heroX, heroY, heroW, heroH];
  }, [albumBgSkImage, bgWidth, bgHeight]);

  const lockGlassEnv = useMemo(
    () =>
      showAlbumArtBg && albumBgSkImage
        ? {
            ...parentGlassEnv,
            backdropMode: 'custom-photo',
            wallpaperImage: albumBgSkImage,
            screenSize: [bgWidth, bgHeight] as [number, number],
            rootOrigin: [overlayBounds.x, overlayBounds.y] as [number, number],
            heroMode: true,
            heroRect,
            layoutEpoch,
          }
        : {
            ...parentGlassEnv,
            backdropMode:
              backdropMode === 'system-wallpaper'
                ? 'liquid-ocean'
                : backdropMode,
            screenSize: [bgWidth, bgHeight] as [number, number],
            rootOrigin: [overlayBounds.x, overlayBounds.y] as [number, number],
            heroMode: false,
            layoutEpoch,
          },
    [
      showAlbumArtBg,
      albumBgSkImage,
      parentGlassEnv,
      backdropMode,
      bgWidth,
      bgHeight,
      overlayBounds.x,
      overlayBounds.y,
      heroRect,
      layoutEpoch,
    ]
  );

  if (!mounted) return null;

  return (
    <Animated.View
      ref={overlayRootRef}
      collapsable={false}
      onLayout={measureOverlayBounds}
      style={[styles.overlayRoot, backdropAnimStyle]}
      pointerEvents={visible ? 'auto' : 'none'}
      renderToHardwareTextureAndroid
    >
      {/* Seamless Full-Bleed Uncropped Album Cover Wallpaper + Atmospheric Color Bleed */}
      {showAlbumArtBg && media?.artworkUri ? (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          {albumBgSkImage ? (
            (() => {
              const [heroX, heroY, heroW, heroH] = heroRect;
              const needsSideFeather = heroX > 2;

              const verticalFeatherMask = (
                <Rect x={heroX} y={heroY} width={heroW} height={heroH}>
                  <SkiaLinearGradient
                    start={vec(heroX, heroY)}
                    end={vec(heroX, heroY + heroH)}
                    positions={[0, 0.16, 0.84, 1]}
                    colors={[
                      'rgba(255, 255, 255, 0)',
                      'rgba(255, 255, 255, 1)',
                      'rgba(255, 255, 255, 1)',
                      'rgba(255, 255, 255, 0)',
                    ]}
                  />
                </Rect>
              );

              const horizontalFeatherMask = (
                <Rect x={heroX} y={heroY} width={heroW} height={heroH}>
                  <SkiaLinearGradient
                    start={vec(heroX, heroY)}
                    end={vec(heroX + heroW, heroY)}
                    positions={[0, 0.14, 0.86, 1]}
                    colors={[
                      'rgba(255, 255, 255, 0)',
                      'rgba(255, 255, 255, 1)',
                      'rgba(255, 255, 255, 1)',
                      'rgba(255, 255, 255, 0)',
                    ]}
                  />
                </Rect>
              );

              const sharpHeroImage = (
                <SkiaImage
                  image={albumBgSkImage}
                  x={heroX}
                  y={heroY}
                  width={heroW}
                  height={heroH}
                  fit="cover"
                />
              );

              return (
                <Canvas style={StyleSheet.absoluteFill}>
                  {/* 1. Full-screen lush blurred atmospheric color bleed of the cover art */}
                  <SkiaImage
                    image={albumBgSkImage}
                    x={0}
                    y={0}
                    width={bgWidth}
                    height={bgHeight}
                    fit="cover"
                  >
                    <Blur blur={44} mode="clamp" />
                  </SkiaImage>

                  {/* 2. 100% uncropped razor-sharp cover art seamlessly alpha-feathered into the bleed */}
                  <Mask mode="alpha" mask={verticalFeatherMask}>
                    {needsSideFeather ? (
                      <Mask mode="alpha" mask={horizontalFeatherMask}>
                        {sharpHeroImage}
                      </Mask>
                    ) : (
                      sharpHeroImage
                    )}
                  </Mask>
                </Canvas>
              );
            })()
          ) : (
            /* First-frame instant fallback while Skia decodes the bitmap */
            <>
              <Image
                source={{ uri: media.artworkUri }}
                style={styles.albumBgImage}
                resizeMode="cover"
                blurRadius={36}
              />
              <Image
                source={{ uri: media.artworkUri }}
                style={styles.albumBgImage}
                resizeMode="contain"
              />
            </>
          )}
          <LinearGradient
            colors={[
              'rgba(0, 0, 0, 0.20)',
              'rgba(0, 0, 0, 0.02)',
              'rgba(0, 0, 0, 0.40)',
            ]}
            locations={[0, 0.45, 1]}
            style={StyleSheet.absoluteFill}
          />
        </View>
      ) : (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <LiquidBackdrop
            mode={backdropMode === 'system-wallpaper' ? 'liquid-ocean' : backdropMode}
            customWallpaperUri={customWallpaperUri}
          />
          <LinearGradient
            colors={[
              'rgba(0, 0, 0, 0.20)',
              'rgba(0, 0, 0, 0.04)',
              'rgba(0, 0, 0, 0.34)',
            ]}
            locations={[0, 0.45, 1]}
            style={StyleSheet.absoluteFill}
          />
        </View>
      )}

      <GlassEnvironmentProvider value={lockGlassEnv}>
        <Animated.View
          style={[
            styles.container,
            animStyle,
            {
              paddingTop: insets.top + 18,
              paddingBottom: Math.max(insets.bottom, 16),
            },
          ]}
        >
        {/* TOP: Clean Apple Date + Ultra-Tall Stretched Liquid Glass Clock (Long-press to customize) */}
        <Pressable
          onPress={() => {
            if (notifStackExpanded) {
              hapticLight();
              setNotifStackExpanded(false);
            }
          }}
          onLongPress={() => {
            hapticSelection();
            setCustomizerVisible((v) => !v);
          }}
          delayLongPress={260}
          style={styles.clockBlock}
        >
          <Text style={styles.dateText}>{dateLabel}</Text>
          <LiquidGlassClockText
            timeString={`${displayHour}:${minutes}`}
            config={clockConfig}
            backgroundImageUri={showAlbumArtBg ? media?.artworkUri : null}
          />
        </Pressable>

        {/* OPEN MIDDLE SPACE — tap to collapse expanded notifications back to 1 card */}
        <Pressable
          style={styles.openSpacer}
          onPress={() => {
            if (notifStackExpanded) {
              hapticLight();
              setNotifStackExpanded(false);
            }
          }}
        />

          {/* BOTTOM STACK: Either Font & Color Customizer OR Compact Bottom-Third Notifications + Now Playing */}
          {customizerVisible ? (
            <View style={styles.customizerArea}>
              <ScrollView showsVerticalScrollIndicator={false}>
                <LockClockCustomizerSheet
                  visible={customizerVisible}
                  config={clockConfig}
                  onUpdate={handleUpdateClockConfig}
                  onClose={() => setCustomizerVisible(false)}
                />
              </ScrollView>
            </View>
          ) : (
            <View style={styles.bottomArea}>
              {/* Stacked Notifications: ONLY 1 card visible by default; swipe up from it to reveal the rest */}
              {groupedNotifications.length > 0 && (
                <GestureDetector gesture={notifRevealGesture}>
                  <View style={styles.notifStackWrap}>
                    {notifStackExpanded ? (
                      <ScrollView
                        style={styles.notifScrollExpanded}
                        contentContainerStyle={styles.notifScrollContent}
                        showsVerticalScrollIndicator={false}
                      >
                        {groupedNotifications.map((group) => {
                          const isExpanded = Boolean(expandedKeys[group.id]);
                          const appIconUri =
                            appIcons?.[group.primary.packageName];
                          return (
                            <Pressable
                              key={group.id}
                              style={styles.appleNotifCard}
                              onPress={async () => {
                                hapticLight();
                                const opened = await openNotification(
                                  group.primary.key
                                );
                                if (!opened && group.primary.packageName) {
                                  await launchApp(group.primary.packageName);
                                }
                                onClose();
                              }}
                              onLongPress={() => {
                                hapticSelection();
                                if (group.primary.isClearable) {
                                  dismissNotification(group.primary.key);
                                } else {
                                  setExpandedKeys((prev) => ({
                                    ...prev,
                                    [group.id]: !prev[group.id],
                                  }));
                                }
                              }}
                            >
                              {appIconUri ? (
                                <Image
                                  source={{ uri: appIconUri }}
                                  style={styles.notifAppIcon}
                                  resizeMode="cover"
                                />
                              ) : (
                                <View style={styles.notifAppIconFallback}>
                                  <Ionicons
                                    name="notifications"
                                    size={16}
                                    color={COLORS.textPrimary}
                                  />
                                </View>
                              )}

                              <View style={styles.notifTextCol}>
                                <View style={styles.notifHeaderRow}>
                                  <Text
                                    style={styles.notifTitle}
                                    numberOfLines={1}
                                  >
                                    {group.primary.title ||
                                      group.primary.appName}
                                  </Text>
                                  <Text style={styles.notifTime}>
                                    {formatRelativeTime(group.primary.postTime)}
                                  </Text>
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
                            </Pressable>
                          );
                        })}
                      </ScrollView>
                    ) : (
                      (() => {
                        const topGroup = groupedNotifications[0];
                        const extraCount = groupedNotifications.length - 1;
                        const appIconUri =
                          appIcons?.[topGroup.primary.packageName];
                        return (
                          <View style={styles.collapsedStackBox}>
                            {extraCount > 0 && (
                              <View
                                style={styles.stackedPeekCard}
                                pointerEvents="none"
                              />
                            )}
                            <Pressable
                              style={styles.appleNotifCard}
                              onPress={async () => {
                                hapticLight();
                                const opened = await openNotification(
                                  topGroup.primary.key
                                );
                                if (!opened && topGroup.primary.packageName) {
                                  await launchApp(topGroup.primary.packageName);
                                }
                                onClose();
                              }}
                              onLongPress={() => {
                                hapticSelection();
                                if (topGroup.primary.isClearable) {
                                  dismissNotification(topGroup.primary.key);
                                }
                              }}
                            >
                              {appIconUri ? (
                                <Image
                                  source={{ uri: appIconUri }}
                                  style={styles.notifAppIcon}
                                  resizeMode="cover"
                                />
                              ) : (
                                <View style={styles.notifAppIconFallback}>
                                  <Ionicons
                                    name="notifications"
                                    size={16}
                                    color={COLORS.textPrimary}
                                  />
                                </View>
                              )}

                              <View style={styles.notifTextCol}>
                                <View style={styles.notifHeaderRow}>
                                  <Text
                                    style={styles.notifTitle}
                                    numberOfLines={1}
                                  >
                                    {topGroup.primary.title ||
                                      topGroup.primary.appName}
                                  </Text>
                                  <Text style={styles.notifTime}>
                                    {extraCount > 0
                                      ? `+${extraCount} · ${formatRelativeTime(topGroup.primary.postTime)}`
                                      : formatRelativeTime(
                                          topGroup.primary.postTime
                                        )}
                                  </Text>
                                </View>
                                {Boolean(topGroup.primary.text) && (
                                  <Text
                                    style={styles.notifBody}
                                    numberOfLines={2}
                                  >
                                    {topGroup.primary.text}
                                  </Text>
                                )}
                              </View>
                            </Pressable>
                          </View>
                        );
                      })()
                    )}
                  </View>
                </GestureDetector>
              )}

              {/* Apple iOS 26 Liquid Glass Now Playing Card ("Seagulls / Butcher Brown" exact layout) */}
              {hasMedia && media && (
                <GlassEnvironmentProvider value={lockGlassEnv}>
                  <LiquidGlassSurface
                    variant="clear"
                    borderRadius={28}
                    refract
                    contentStyle={styles.appleMediaCard}
                  >
                    <View style={styles.mediaCardInner}>
                      {/* Row 1: Centered Title & Artist + Top-Right White 6-Bar Waveform */}
                      <Pressable
                        style={styles.mediaHeader}
                        onPress={() => {
                          if (media.packageName) {
                            hapticLight();
                            onClose();
                            launchApp(media.packageName);
                          }
                        }}
                      >
                        <View style={styles.mediaHeaderSide} />
                        <View style={styles.mediaMetaCentered}>
                          <Text style={styles.mediaTitle} numberOfLines={1}>
                            {media.title || 'Now Playing'}
                          </Text>
                          <Text style={styles.mediaArtist} numberOfLines={1}>
                            {media.artist || media.album || media.packageName}
                          </Text>
                        </View>
                        <View style={styles.mediaHeaderSideRight}>
                          <LockWhiteWaveform playing={Boolean(media.isPlaying)} />
                        </View>
                      </Pressable>

                      {/* Row 2: Single-Line Inline Pill Scrubber (1:05 ━━━━━━━━ -0:37) */}
                      <View
                        style={styles.inlineProgressRow}
                        onStartShouldSetResponder={() => true}
                      >
                        <Text style={styles.timeStampLeft}>
                          {formatMs(livePosMs)}
                        </Text>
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
                        <Text style={styles.timeStampRight}>
                          -
                          {formatMs(
                            Math.max(0, (media.durationMs || 0) - livePosMs)
                          )}
                        </Text>
                      </View>

                      {/* Row 3: 5-Slot Apple Controls (Favorite/Like · Rewind · Pause/Play · Forward · Earbuds/Output) */}
                      <View style={styles.mediaControls}>
                        <Pressable
                          style={styles.edgeControlHit}
                          onPress={() => {
                            if (primaryCustomAction) {
                              hapticSelection();
                              triggerCustomAction(primaryCustomAction.action);
                            } else if (media.packageName) {
                              hapticLight();
                              onClose();
                              launchApp(media.packageName);
                            }
                          }}
                          hitSlop={10}
                        >
                          {primaryCustomAction ? (
                            <Ionicons
                              name={
                                resolveCustomActionVisual(primaryCustomAction)
                                  .icon
                              }
                              size={24}
                              color={
                                resolveCustomActionVisual(primaryCustomAction)
                                  .color
                              }
                            />
                          ) : (
                            <Ionicons
                              name="star-outline"
                              size={24}
                              color="rgba(255, 255, 255, 0.90)"
                            />
                          )}
                        </Pressable>

                        <Pressable
                          onPress={() => {
                            hapticLight();
                            previousTrack();
                          }}
                          hitSlop={12}
                        >
                          <Ionicons
                            name="play-back"
                            size={30}
                            color="#FFFFFF"
                          />
                        </Pressable>

                        <Pressable
                          onPress={() => {
                            hapticSelection();
                            playPause();
                          }}
                          hitSlop={12}
                        >
                          <Ionicons
                            name={media.isPlaying ? 'pause' : 'play'}
                            size={40}
                            color="#FFFFFF"
                          />
                        </Pressable>

                        <Pressable
                          onPress={() => {
                            hapticLight();
                            nextTrack();
                          }}
                          hitSlop={12}
                        >
                          <Ionicons
                            name="play-forward"
                            size={30}
                            color="#FFFFFF"
                          />
                        </Pressable>

                        <Pressable
                          style={styles.edgeControlHit}
                          onPress={() => {
                            hapticLight();
                            SystemControlBridge.openBluetoothSettings();
                          }}
                          hitSlop={10}
                        >
                          {sys.state.audioOutputType === 'bluetooth' ||
                          sys.state.audioOutputType === 'headphones' ? (
                            <WirelessEarbudsGlyph />
                          ) : (
                            <Ionicons
                              name="radio-outline"
                              size={24}
                              color="#FFFFFF"
                            />
                          )}
                        </Pressable>
                      </View>
                    </View>
                  </LiquidGlassSurface>
                </GlassEnvironmentProvider>
              )}
            </View>
          )}

          {/* BOTTOM EDGE UNLOCK ZONE: Swiping up from the exact bottom unlocks / hands off to lock screen */}
          <GlassEnvironmentProvider value={lockGlassEnv}>
            <GestureDetector gesture={dismissGesture}>
              <View style={styles.bottomRow}>
                <LiquidGlassSurface
                  variant="clear"
                  borderRadius={25}
                  refract
                  style={styles.appleCircleGlass}
                >
                  <Pressable
                    onPress={() => {
                      hapticSelection();
                      sys.toggleTorch();
                    }}
                    style={[
                      styles.appleCircleInner,
                      sys.state.torchEnabled && styles.appleCircleBtnActive,
                    ]}
                  >
                    <Ionicons
                      name="flashlight"
                      size={22}
                      color={
                        sys.state.torchEnabled ? '#1C1C1E' : COLORS.textPrimary
                      }
                    />
                  </Pressable>
                </LiquidGlassSurface>

                <Pressable
                  onPress={handleDismissAndUnlock}
                  style={styles.homeBarHitbox}
                >
                  <View style={styles.homeBar} />
                </Pressable>

                <LiquidGlassSurface
                  variant="clear"
                  borderRadius={25}
                  refract
                  style={styles.appleCircleGlass}
                >
                  <Pressable
                    onPress={() => {
                      hapticLight();
                      onClose();
                      sys.openCamera();
                    }}
                    style={styles.appleCircleInner}
                  >
                    <Ionicons
                      name="camera"
                      size={22}
                      color={COLORS.textPrimary}
                    />
                  </Pressable>
                </LiquidGlassSurface>
              </View>
            </GestureDetector>
          </GlassEnvironmentProvider>
        </Animated.View>
      </GlassEnvironmentProvider>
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
    zIndex: 100,
    elevation: 24,
  },
  albumBgImage: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
  },
  container: {
    flex: 1,
    paddingHorizontal: 16,
  },
  clockBlock: {
    alignItems: 'center',
  },
  dateText: {
    fontSize: 19.5,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.96)',
    letterSpacing: -0.2,
    marginBottom: 4,
    textShadowColor: 'rgba(0, 0, 0, 0.28)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
  openSpacer: {
    flex: 1,
  },
  customizerArea: {
    maxHeight: '52%',
    marginBottom: 10,
  },
  bottomArea: {
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
    gap: 10,
    marginBottom: 14,
  },
  notifStackWrap: {
    width: '100%',
  },
  collapsedStackBox: {
    position: 'relative',
    paddingBottom: 6,
  },
  stackedPeekCard: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 0,
    height: 28,
    borderRadius: 18,
    backgroundColor: 'rgba(20, 24, 34, 0.34)',
    borderWidth: 0.8,
    borderColor: 'rgba(255, 255, 255, 0.22)',
  },
  notifScrollExpanded: {
    maxHeight: 280,
  },
  notifScrollContent: {
    gap: 9,
  },
  appleNotifCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderRadius: 22,
    backgroundColor: 'rgba(20, 24, 34, 0.48)',
    borderWidth: 0.9,
    borderColor: 'rgba(255, 255, 255, 0.30)',
  },
  notifAppIcon: {
    width: 38,
    height: 38,
    borderRadius: 10,
  },
  notifAppIconFallback: {
    width: 38,
    height: 38,
    borderRadius: 10,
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
  notifTitle: {
    flex: 1,
    fontSize: 14,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  notifTime: {
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.65)',
  },
  notifBody: {
    fontSize: 13,
    lineHeight: 17.5,
    color: 'rgba(255, 255, 255, 0.88)',
  },
  appleMediaCard: {
    paddingHorizontal: 20,
    paddingTop: 16,
    paddingBottom: 18,
  },
  mediaCardInner: {
    gap: 13,
  },
  mediaHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  mediaHeaderSide: {
    width: 26,
  },
  mediaHeaderSideRight: {
    width: 26,
    alignItems: 'flex-end',
    justifyContent: 'center',
  },
  mediaMetaCentered: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  mediaTitle: {
    fontSize: 16.5,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -0.25,
    textAlign: 'center',
  },
  mediaArtist: {
    fontSize: 15,
    fontWeight: '400',
    color: 'rgba(255, 255, 255, 0.78)',
    letterSpacing: -0.15,
    marginTop: 1,
    textAlign: 'center',
  },
  lockWaveRow: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 17,
    gap: 2,
  },
  lockWaveBar: {
    width: 2.3,
    height: 17,
    borderRadius: 1.5,
    backgroundColor: '#FFFFFF',
  },
  inlineProgressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
  },
  scrubTouchArea: {
    flex: 1,
    height: 22,
    justifyContent: 'center',
  },
  progressTrack: {
    height: 6.5,
    borderRadius: 3.5,
    backgroundColor: 'rgba(255, 255, 255, 0.28)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 3.5,
    backgroundColor: '#FFFFFF',
  },
  timeStampLeft: {
    fontSize: 12,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.86)',
    fontVariant: ['tabular-nums'],
    minWidth: 30,
  },
  timeStampRight: {
    fontSize: 12,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.86)',
    fontVariant: ['tabular-nums'],
    minWidth: 36,
    textAlign: 'right',
  },
  mediaControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 6,
    marginTop: 2,
  },
  edgeControlHit: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingHorizontal: 22,
  },
  appleCircleGlass: {
    width: 50,
    height: 50,
  },
  appleCircleInner: {
    width: 50,
    height: 50,
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
  },
  appleCircleBtnActive: {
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
