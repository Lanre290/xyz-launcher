import React, { ComponentRef, RefObject, useEffect, useMemo, useState } from 'react';
import {
  Image,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';
import { useImage } from '@shopify/react-native-skia';
import {
  Gesture,
  GestureDetector,
} from 'react-native-gesture-handler';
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
  NotificationsBridge,
  SystemControlBridge,
} from '../native/systemBridge';
import {
  BluetoothBatteryDevice,
  isWidgetsModuleAvailable,
  WidgetsBridge,
} from '../native/widgetsBridge';
import {
  getLiveWeather,
  subscribeWeatherChanged,
  weatherCodeToDisplay,
  WeatherSnapshot,
} from '../services/weatherService';
import { WeatherCityPickerModal } from '../components/widgets/WeatherCityPickerModal';
import { LiquidGlassClockText } from '../components/LiquidGlassClockText';
import { LockClockCustomizerSheet } from '../components/LockClockCustomizerSheet';
import {
  DEFAULT_LOCK_CLOCK_CONFIG,
  loadLockClockConfig,
  LockClockConfig,
  saveLockClockConfig,
} from '../services/lockClockService';
import { LockScreenBridge } from '../native/lockScreenBridge';
import { launchApp } from '../native/launcherBridge';
import { useNotificationsAndMedia } from '../hooks/useNotificationsAndMedia';
import { useSystemControls } from '../hooks/useSystemControls';
import { useLiveClock } from '../hooks/useLiveClock';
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
  if (diffMin < 60) return `${diffMin}m ago`;
  const diffHr = Math.floor(diffMin / 60);
  if (diffHr < 24) return `${diffHr}h ago`;
  return `${Math.floor(diffHr / 24)}d ago`;
}

function formatMs(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
}

export const LockCoverOverlay: React.FC<LockCoverOverlayProps> = ({
  visible,
  blurTarget,
  onClose,
}) => {
  const insets = useSafeAreaInsets();
  const [mounted, setMounted] = useState(visible);
  const [clockConfig, setClockConfig] = useState<LockClockConfig>(
    DEFAULT_LOCK_CLOCK_CONFIG
  );
  const [customizerVisible, setCustomizerVisible] = useState(false);
  const [notifTab, setNotifTab] = useState<'active' | 'history'>('active');
  const [historyItems, setHistoryItems] = useState<GlassNotificationItem[]>([]);
  const [expandedKeys, setExpandedKeys] = useState<Record<string, boolean>>({});
  const [weatherSnap, setWeatherSnap] = useState<WeatherSnapshot | null>(null);
  const [weatherPickerVisible, setWeatherPickerVisible] = useState(false);
  const [nextAlarmLabel, setNextAlarmLabel] = useState<string | null>(null);
  const [btBattery, setBtBattery] = useState<BluetoothBatteryDevice | null>(null);
  const now = useLiveClock(mounted);
  const {
    available,
    accessEnabled,
    notifications,
    media,
    openAccessSettings,
    dismissNotification,
    dismissAll,
    openNotification,
    playPause,
    nextTrack,
    previousTrack,
  } = useNotificationsAndMedia(mounted);
  const sys = useSystemControls(mounted);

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
    if (!mounted || notifTab !== 'history') return;
    NotificationsBridge.getNotificationHistory()
      .then(setHistoryItems)
      .catch(() => {});
  }, [mounted, notifTab, notifications.length]);

  // Fetch compact Lock Cover mini widgets (Weather, Next Alarm, Bluetooth Battery)
  useEffect(() => {
    if (!mounted) return;
    let active = true;
    const loadWeather = (force = false) => {
      getLiveWeather(force)
        .then((res) => {
          if (active && res) setWeatherSnap(res);
        })
        .catch(() => {});
    };
    loadWeather(false);
    const unsubWeather = subscribeWeatherChanged(() => loadWeather(true));

    if (isWidgetsModuleAvailable) {
      WidgetsBridge.getNextAlarm()
        .then((info) => {
          if (!active) return;
          if (info?.triggerTimeMs) {
            setNextAlarmLabel(
              new Date(info.triggerTimeMs).toLocaleTimeString([], {
                hour: 'numeric',
                minute: '2-digit',
              })
            );
          } else {
            setNextAlarmLabel(null);
          }
        })
        .catch(() => {});

      WidgetsBridge.getBluetoothDeviceBatteries()
        .then((devs) => {
          if (!active) return;
          setBtBattery(devs[0] ?? null);
        })
        .catch(() => {});
    }

    return () => {
      active = false;
      unsubWeather();
    };
  }, [mounted]);

  const progress = useSharedValue(0);
  const dragY = useSharedValue(0);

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
    [dragY, onClose]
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
      interpolate(progress.value, [0, 1], [-84, 0], Extrapolation.CLAMP) +
      dragY.value;
    const scale = interpolate(
      progress.value,
      [0, 1],
      [0.9, 1],
      Extrapolation.CLAMP
    );
    return {
      opacity: interpolate(
        progress.value,
        [0, 0.45],
        [0, 1],
        Extrapolation.CLAMP
      ),
      transform: [{ translateY }, { scale }],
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

  const hours = now.getHours().toString().padStart(2, '0');
  const minutes = now.getMinutes().toString().padStart(2, '0');
  const dateLabel = now.toLocaleDateString(undefined, {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
  });

  const mediaProgress =
    media && media.durationMs > 0
      ? Math.max(0, Math.min(1, media.positionMs / media.durationMs))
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
      <BlurView
        blurTarget={blurTarget}
        blurMethod="dimezisBlurViewSdk31Plus"
        intensity={76}
        blurReductionFactor={2}
        tint="dark"
        style={StyleSheet.absoluteFill}
      />
      {showAlbumArtBg && media?.artworkUri && (
        <View style={StyleSheet.absoluteFill} pointerEvents="none">
          <Image
            source={{ uri: media.artworkUri }}
            style={styles.albumBgImage}
            resizeMode="cover"
            blurRadius={14}
          />
          <LinearGradient
            colors={[
              'rgba(4, 8, 18, 0.36)',
              'rgba(4, 8, 18, 0.18)',
              'rgba(4, 8, 18, 0.56)',
            ]}
            locations={[0, 0.45, 1]}
            style={StyleSheet.absoluteFill}
          />
        </View>
      )}
      <GestureDetector gesture={dismissGesture}>
      <View style={styles.backdrop}>
        <Animated.View
          style={[
            styles.container,
            animStyle,
            {
              paddingTop: insets.top + SPACING.lg,
              paddingBottom: Math.max(insets.bottom, SPACING.lg),
            },
          ]}
        >
          {/* iOS 26.2 Stretched Liquid Glass Clock + Customize Pill */}
          <View style={styles.clockBlock}>
            <View style={styles.datePillRow}>
              <Text style={styles.dateText}>{dateLabel}</Text>
              {sys.state.batteryPercent >= 0 && (
                <View style={styles.lockBatteryPill}>
                  <Ionicons
                    name={sys.state.isCharging ? 'flash' : 'battery-half'}
                    size={12}
                    color={
                      sys.state.isCharging
                        ? COLORS.accentGreen
                        : COLORS.textSecondary
                    }
                  />
                  <Text
                    style={[
                      styles.lockBatteryText,
                      sys.state.isCharging && { color: COLORS.accentGreen },
                    ]}
                  >
                    {sys.state.batteryPercent}%
                  </Text>
                </View>
              )}
              <Pressable
                onPress={() => {
                  hapticSelection();
                  setCustomizerVisible((v) => !v);
                }}
                style={[
                  styles.lockBatteryPill,
                  customizerVisible && styles.customizeActivePill,
                ]}
                hitSlop={8}
              >
                <Ionicons
                  name="color-wand-outline"
                  size={12}
                  color={COLORS.textPrimary}
                />
                <Text style={styles.customizePillText}>
                  {customizerVisible ? 'Done' : 'Glass'}
                </Text>
              </Pressable>
            </View>

            <Pressable
              onPress={handleDismissAndUnlock}
              onLongPress={() => {
                hapticSelection();
                setCustomizerVisible(true);
              }}
              delayLongPress={260}
            >
              <LiquidGlassClockText
                timeString={`${hours}:${minutes}`}
                config={clockConfig}
              />
            </Pressable>

            {/* Lock Cover Mini Widget Chips: Weather, Next Alarm & Bluetooth Battery */}
            <View style={styles.miniWidgetsRow}>
              <Pressable
                style={styles.miniWidgetChip}
                onPress={() => {
                  hapticLight();
                  setWeatherPickerVisible(true);
                }}
              >
                <Ionicons
                  name={weatherCodeToDisplay(weatherSnap?.code ?? 1).icon}
                  size={13}
                  color="#FDE047"
                />
                <Text style={styles.miniWidgetText} numberOfLines={1}>
                  {weatherSnap
                    ? `${weatherSnap.temp}° ${weatherSnap.city}`
                    : 'Weather'}
                </Text>
              </Pressable>

              {nextAlarmLabel && (
                <Pressable
                  style={styles.miniWidgetChip}
                  onPress={() => {
                    hapticLight();
                    onClose();
                    SystemControlBridge.openAlarms();
                  }}
                >
                  <Ionicons
                    name="alarm-outline"
                    size={13}
                    color={COLORS.textPrimary}
                  />
                  <Text style={styles.miniWidgetText}>{nextAlarmLabel}</Text>
                </Pressable>
              )}

              {btBattery && (
                <View style={styles.miniWidgetChip}>
                  <Ionicons
                    name="headset-outline"
                    size={13}
                    color={COLORS.accentBlue}
                  />
                  <Text style={styles.miniWidgetText} numberOfLines={1}>
                    {btBattery.name.slice(0, 10)} {btBattery.batteryPercent}%
                  </Text>
                </View>
              )}
            </View>
          </View>

          {/* Live iOS 26.2 Font & Color Liquid Glass Slider Sheet OR Notification Feed */}
          {customizerVisible ? (
            <ScrollView
              style={styles.feed}
              contentContainerStyle={styles.feedContent}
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
            style={styles.feed}
            contentContainerStyle={styles.feedContent}
            showsVerticalScrollIndicator={false}
          >
            {/* Active Liquid Glass Media Player (Reference #6) — tapping opens the playing app */}
            {media && (media.title || media.artist) && (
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
                  borderRadius={RADII.widget}
                  refract
                  style={styles.mediaCard}
                  contentStyle={styles.mediaContent}
                >
                  <View style={styles.mediaHeader}>
                    {media.artworkUri ? (
                      <View style={styles.mediaArtworkPlaceholder}>
                        <Image
                          source={{ uri: media.artworkUri }}
                          style={styles.mediaArtwork}
                          resizeMode="cover"
                        />
                      </View>
                    ) : (
                      <View style={styles.mediaArtworkPlaceholder}>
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
                    <Ionicons
                      name="pulse"
                      size={18}
                      color={COLORS.textSecondary}
                    />
                  </View>

                  {media.durationMs > 0 && (
                    <View style={styles.progressRow}>
                      <Text style={styles.timeStamp}>
                        {formatMs(media.positionMs)}
                      </Text>
                      <View style={styles.progressTrack}>
                        <View
                          style={[
                            styles.progressFill,
                            { width: `${Math.round(mediaProgress * 100)}%` },
                          ]}
                        />
                      </View>
                      <Text style={styles.timeStamp}>
                        -{formatMs(Math.max(0, media.durationMs - media.positionMs))}
                      </Text>
                    </View>
                  )}

                  <View style={styles.mediaControls}>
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
                        size={26}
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
                        size={32}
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
                        size={26}
                        color={COLORS.textPrimary}
                      />
                    </Pressable>
                  </View>
                </LiquidGlassSurface>
              </Pressable>
            )}

            {/* Notification Center Header + Active/History Switcher */}
            <View style={styles.sectionHeader}>
              <View style={styles.notifHeaderTabs}>
                <Pressable
                  onPress={() => {
                    hapticSelection();
                    setNotifTab('active');
                  }}
                >
                  <Text
                    style={[
                      styles.sectionTitle,
                      notifTab !== 'active' && styles.sectionTitleMuted,
                    ]}
                  >
                    Notifications
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    hapticSelection();
                    setNotifTab('history');
                  }}
                >
                  <Text
                    style={[
                      styles.sectionTitle,
                      notifTab !== 'history' && styles.sectionTitleMuted,
                    ]}
                  >
                    History
                  </Text>
                </Pressable>
              </View>
              {((notifTab === 'active' && groupedNotifications.length > 0) ||
                (notifTab === 'history' && historyItems.length > 0)) && (
                <Pressable
                  onPress={async () => {
                    hapticSelection();
                    if (notifTab === 'history') {
                      await NotificationsBridge.clearNotificationHistory();
                      setHistoryItems([]);
                    } else {
                      dismissAll();
                    }
                  }}
                >
                  <LiquidGlassSurface
                    variant="pill"
                    borderRadius={RADII.pill}
                    refract
                    contentStyle={styles.clearBtn}
                  >
                    <Ionicons
                      name="close"
                      size={16}
                      color={COLORS.textPrimary}
                    />
                  </LiquidGlassSurface>
                </Pressable>
              )}
            </View>

            {/* Permission Onboarding or Real Grouped Notification Cards */}
            {!accessEnabled ? (
              <LiquidGlassSurface
                variant="dock"
                borderRadius={RADII.card}
                refract
                contentStyle={styles.onboardingCard}
              >
                <Ionicons
                  name="notifications-outline"
                  size={26}
                  color={COLORS.textPrimary}
                />
                <Text style={styles.onboardingTitle}>
                  Enable Notification Access
                </Text>
                <Text style={styles.onboardingBody}>
                  Grant xyz permission in Android settings to show real grouped
                  notifications and live media controls here.
                </Text>
                {available && (
                  <Pressable
                    onPress={() => {
                      hapticLight();
                      openAccessSettings();
                    }}
                    style={styles.onboardingBtn}
                  >
                    <Text style={styles.onboardingBtnText}>
                      Open Notification Access
                    </Text>
                  </Pressable>
                )}
              </LiquidGlassSurface>
            ) : notifTab === 'history' ? (
              historyItems.length === 0 ? (
                <LiquidGlassSurface
                  variant="dock"
                  borderRadius={RADII.card}
                  refract
                  contentStyle={styles.emptyNotifCard}
                >
                  <Text style={styles.emptyNotifText}>
                    No recent notification history yet
                  </Text>
                </LiquidGlassSurface>
              ) : (
                historyItems.map((item) => (
                  <Pressable
                    key={item.key}
                    onPress={() => {
                      hapticLight();
                      if (item.packageName) {
                        onClose();
                        launchApp(item.packageName);
                      }
                    }}
                  >
                    <LiquidGlassSurface
                      variant="dock"
                      borderRadius={RADII.card}
                      refract
                      style={styles.notifCard}
                      contentStyle={styles.notifContent}
                    >
                      <View style={styles.notifTopRow}>
                        <Text style={styles.notifAppName} numberOfLines={1}>
                          {item.appName}
                        </Text>
                        <Text style={styles.notifTime}>
                          {formatRelativeTime(item.postTime)}
                        </Text>
                      </View>
                      {Boolean(item.title) && (
                        <Text style={styles.notifTitle} numberOfLines={1}>
                          {item.title}
                        </Text>
                      )}
                      {Boolean(item.text) && (
                        <Text style={styles.notifBody} numberOfLines={3}>
                          {item.text}
                        </Text>
                      )}
                    </LiquidGlassSurface>
                  </Pressable>
                ))
              )
            ) : groupedNotifications.length === 0 ? (
              <LiquidGlassSurface
                variant="clear"
                borderRadius={RADII.card}
                blurEnabled={false}
                contentStyle={styles.emptyNotifCard}
              >
                <Text style={styles.emptyNotifText}>
                  No active notifications
                </Text>
              </LiquidGlassSurface>
            ) : (
              groupedNotifications.map((group) => {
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
                >
                  <LiquidGlassSurface
                    variant="clear"
                    borderRadius={RADII.card}
                    blurEnabled={false}
                    style={styles.notifCard}
                    contentStyle={styles.notifContent}
                  >
                    <View style={styles.notifTopRow}>
                      <View style={styles.notifAppRow}>
                        <Text style={styles.notifAppName} numberOfLines={1}>
                          {group.primary.appName}
                        </Text>
                        {group.count > 1 && (
                          <View style={styles.groupBadge}>
                            <Text style={styles.groupBadgeText}>
                              +{group.count - 1}
                            </Text>
                          </View>
                        )}
                      </View>
                      <View style={styles.notifRightRow}>
                        <Text style={styles.notifTime}>
                          {formatRelativeTime(group.primary.postTime)}
                        </Text>
                        <Pressable
                          onPress={(e) => {
                            e.stopPropagation();
                            hapticSelection();
                            setExpandedKeys((prev) => ({
                              ...prev,
                              [group.id]: !prev[group.id],
                            }));
                          }}
                          hitSlop={8}
                        >
                          <Ionicons
                            name={isExpanded ? 'chevron-up' : 'chevron-down'}
                            size={16}
                            color={COLORS.textSecondary}
                          />
                        </Pressable>
                        {group.primary.isClearable && (
                          <Pressable
                            onPress={() => {
                              hapticLight();
                              dismissNotification(group.primary.key);
                            }}
                            hitSlop={8}
                          >
                            <Ionicons
                              name="close-circle"
                              size={17}
                              color={COLORS.textMuted}
                            />
                          </Pressable>
                        )}
                      </View>
                    </View>

                    {Boolean(group.primary.title) && (
                      <Text
                        style={styles.notifTitle}
                        numberOfLines={isExpanded ? undefined : 1}
                      >
                        {group.primary.title}
                      </Text>
                    )}
                    {Boolean(group.primary.text) && (
                      <Text
                        style={styles.notifBody}
                        numberOfLines={isExpanded ? undefined : 3}
                      >
                        {group.primary.text}
                      </Text>
                    )}

                    {isExpanded && (
                      <View style={styles.expandedActionsRow}>
                        <Pressable
                          style={styles.notifSoundBtn}
                          onPress={(e) => {
                            e.stopPropagation();
                            hapticLight();
                            NotificationsBridge.openAppNotificationSettings(
                              group.primary.packageName
                            );
                          }}
                        >
                          <Ionicons
                            name="volume-medium-outline"
                            size={13}
                            color={COLORS.textSecondary}
                          />
                          <Text style={styles.notifSoundText}>
                            Sound & Vibration
                          </Text>
                        </Pressable>
                      </View>
                    )}
                  </LiquidGlassSurface>
                </Pressable>
                );
              })
            )}

            <Text style={styles.boundaryNote}>
              Launcher Notification Cover · Android biometric lock screen
              remains secured by One UI
            </Text>
          </ScrollView>
          )}

          {/* Bottom Lock-Style Circular Flashlight & Camera Shortcuts */}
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
                  size={22}
                  color={sys.state.torchEnabled ? '#1C1C1E' : COLORS.textPrimary}
                />
              </LiquidGlassSurface>
            </Pressable>

            <Pressable onPress={onClose} style={styles.homeBarHitbox}>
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
                <Ionicons name="camera" size={22} color={COLORS.textPrimary} />
              </LiquidGlassSurface>
            </Pressable>
          </View>
        </Animated.View>
      </View>
      </GestureDetector>
      <WeatherCityPickerModal
        visible={weatherPickerVisible}
        onClose={() => setWeatherPickerVisible(false)}
      />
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
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 16, 34, 0.36)',
  },
  albumBgImage: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    transform: [{ scale: 1.08 }],
  },
  container: {
    flex: 1,
    paddingHorizontal: SPACING.lg,
  },
  clockBlock: {
    alignItems: 'center',
    marginBottom: 18,
  },
  dateText: {
    fontSize: 18,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.88)',
    letterSpacing: -0.2,
  },
  timeText: {
    fontSize: 82,
    fontWeight: '200',
    letterSpacing: -3,
    color: 'rgba(255, 255, 255, 0.86)',
    fontVariant: ['tabular-nums'],
    lineHeight: 90,
  },
  datePillRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  lockBatteryPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  lockBatteryText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
  },
  customizeActivePill: {
    backgroundColor: 'rgba(255, 255, 255, 0.28)',
  },
  customizePillText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  miniWidgetsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginTop: 8,
  },
  miniWidgetChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.30)',
  },
  miniWidgetText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  timeTallGlass: {
    fontSize: 98,
    fontWeight: '100',
    letterSpacing: -4,
    lineHeight: 104,
    color: 'rgba(255, 255, 255, 0.72)',
  },
  timeBoldEditorial: {
    fontSize: 84,
    fontWeight: '700',
    fontFamily: 'serif',
    letterSpacing: -2,
  },
  timeMinimalMono: {
    fontSize: 74,
    fontWeight: '300',
    fontFamily: 'monospace',
    letterSpacing: 2,
  },
  notifHeaderTabs: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 16,
  },
  sectionTitleMuted: {
    color: COLORS.textMuted,
  },
  expandedActionsRow: {
    flexDirection: 'row',
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.16)',
  },
  notifSoundBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  notifSoundText: {
    fontSize: 11.5,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  feed: {
    flex: 1,
  },
  feedContent: {
    gap: 12,
    paddingBottom: 20,
    width: '100%',
    maxWidth: 460,
    alignSelf: 'center',
  },
  mediaCard: {
    marginBottom: 4,
  },
  mediaContent: {
    padding: 16,
    gap: 12,
  },
  mediaHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  mediaArtwork: {
    width: '100%',
    height: '100%',
  },
  mediaArtworkPlaceholder: {
    width: 44,
    height: 44,
    borderRadius: 10,
    overflow: 'hidden',
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  mediaMeta: {
    flex: 1,
  },
  mediaTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  mediaArtist: {
    fontSize: 13,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
  progressRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  timeStamp: {
    fontSize: 11,
    color: COLORS.textSecondary,
    fontVariant: ['tabular-nums'],
  },
  progressTrack: {
    flex: 1,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: '#FFFFFF',
  },
  mediaControls: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-evenly',
    paddingTop: 2,
  },
  sectionHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  sectionTitle: {
    fontSize: 20,
    fontWeight: '600',
    color: COLORS.textPrimary,
    letterSpacing: -0.3,
  },
  clearBtn: {
    width: 30,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  onboardingCard: {
    padding: 20,
    alignItems: 'center',
    gap: 8,
  },
  onboardingTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  onboardingBody: {
    fontSize: 13,
    lineHeight: 19,
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  onboardingBtn: {
    marginTop: 6,
    backgroundColor: 'rgba(255, 255, 255, 0.24)',
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.5)',
  },
  onboardingBtnText: {
    color: COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '700',
  },
  emptyNotifCard: {
    padding: 18,
    alignItems: 'center',
  },
  emptyNotifText: {
    color: COLORS.textSecondary,
    fontSize: 14,
  },
  notifCard: {
    width: '100%',
  },
  notifContent: {
    padding: 14,
    gap: 4,
  },
  notifTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  notifAppRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  notifAppName: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.textSecondary,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  groupBadge: {
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    borderRadius: 99,
    paddingHorizontal: 6,
    paddingVertical: 1,
  },
  groupBadgeText: {
    fontSize: 11,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  notifRightRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  notifTime: {
    fontSize: 11,
    color: COLORS.textMuted,
  },
  notifTitle: {
    fontSize: 15,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  notifBody: {
    fontSize: 13,
    lineHeight: 18,
    color: COLORS.textSecondary,
  },
  boundaryNote: {
    fontSize: 11,
    color: COLORS.textMuted,
    textAlign: 'center',
    marginTop: 8,
  },
  bottomRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingTop: 12,
    paddingHorizontal: 10,
  },
  shortcutCircle: {
    width: 54,
    height: 54,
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
    paddingVertical: 16,
    paddingHorizontal: 24,
  },
  homeBar: {
    width: 128,
    height: 5,
    borderRadius: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.72)',
  },
});
