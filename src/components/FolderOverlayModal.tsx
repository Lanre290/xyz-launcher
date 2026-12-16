import React, { useEffect, useState } from 'react';
import {
  Dimensions,
  FlatList,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { BlurView } from 'expo-blur';
import Animated, {
  Easing,
  Extrapolation,
  SharedValue,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withTiming,
} from 'react-native-reanimated';
import { InstalledApp } from '../native/launcherBridge';
import {
  BlurTargetRef,
  COLORS,
  LiquidGlassSurface,
  RADII,
  SPACING,
} from '../design-system';
import { AppIconTile } from './AppIconTile';
import { IconShapePreset, IconStyleMode } from '../services/layoutService';

const { width: SCREEN_WIDTH, height: SCREEN_HEIGHT } = Dimensions.get('window');

export interface OriginRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface FolderOverlayModalProps {
  visible: boolean;
  title: string;
  apps: InstalledApp[];
  iconStyle: IconStyleMode;
  iconShape?: IconShapePreset;
  originRect?: OriginRect | null;
  blurTarget?: BlurTargetRef;
  editableTitle?: boolean;
  /** When true (App Library clusters), floats icons directly on backdrop with no box background */
  borderless?: boolean;
  onRename?: (newName: string) => void;
  onLaunchApp: (app: InstalledApp) => void;
  onLongPressApp?: (app: InstalledApp) => void;
  onClose: () => void;
}

interface ExpandingAppCellProps {
  app: InstalledApp;
  index: number;
  progress: SharedValue<number>;
  iconStyle: IconStyleMode;
  iconShape?: IconShapePreset;
  onLaunch: (app: InstalledApp) => void;
  onLongPress?: (app: InstalledApp) => void;
}

const ExpandingAppCell: React.FC<ExpandingAppCellProps> = React.memo(
  ({ app, index, progress, iconStyle, iconShape = 'squircle', onLaunch, onLongPress }) => {
    const delayStart = Math.min(index * 0.035, 0.22);

    const iconAnimStyle = useAnimatedStyle(() => {
      const localProgress = interpolate(
        progress.value,
        [delayStart, Math.min(1, delayStart + 0.72)],
        [0, 1],
        Extrapolation.CLAMP
      );
      const scale = interpolate(
        localProgress,
        [0, 1],
        [0.56, 1],
        Extrapolation.CLAMP
      );
      return {
        // Keep icons visible throughout the shrink-back; fade only at the very end
        opacity: interpolate(
          progress.value,
          [0, 0.22],
          [0, 1],
          Extrapolation.CLAMP
        ),
        transform: [{ scale }],
      };
    }, [delayStart]);

    return (
      <Animated.View style={[styles.cell, iconAnimStyle]}>
        <AppIconTile
          app={app}
          size={58}
          iconStyle={iconStyle}
          iconShape={iconShape}
          onPress={onLaunch}
          onLongPress={onLongPress}
        />
      </Animated.View>
    );
  }
);

export const FolderOverlayModal: React.FC<FolderOverlayModalProps> = ({
  visible,
  title,
  apps,
  iconStyle,
  iconShape = 'squircle',
  originRect,
  blurTarget,
  editableTitle = false,
  borderless = false,
  onRename,
  onLaunchApp,
  onLongPressApp,
  onClose,
}) => {
  // Snapshot title & apps so closing never clears icons before the shrink-back finishes
  const [cachedTitle, setCachedTitle] = useState(title);
  const [cachedApps, setCachedApps] = useState<InstalledApp[]>(apps);
  const [draftTitle, setDraftTitle] = useState(title);
  const [mounted, setMounted] = useState(visible);

  const progress = useSharedValue(0);
  const startX = useSharedValue(0);
  const startY = useSharedValue(0);
  const startScale = useSharedValue(0.52);

  useEffect(() => {
    if (visible) {
      setCachedTitle(title);
      setCachedApps(apps);
      setDraftTitle(title);
    }
  }, [visible, title, apps]);

  useEffect(() => {
    if (visible) {
      if (originRect) {
        const podCenterX = originRect.x + originRect.width / 2;
        const podCenterY = originRect.y + originRect.height / 2;
        startX.value = podCenterX - SCREEN_WIDTH / 2;
        startY.value = podCenterY - SCREEN_HEIGHT / 2;
        startScale.value = Math.max(
          0.35,
          Math.min(0.7, originRect.width / 320)
        );
      } else {
        startX.value = 0;
        startY.value = 0;
        startScale.value = 0.78;
      }

      setMounted(true);
      progress.value = 0;
      progress.value = withTiming(1, {
        duration: 330,
        easing: Easing.bezier(0.22, 1, 0.36, 1),
      });
    } else if (mounted) {
      progress.value = withTiming(
        0,
        {
          duration: 220,
          easing: Easing.bezier(0.4, 0, 0.8, 1),
        },
        (finished) => {
          if (finished) {
            runOnJS(setMounted)(false);
          }
        }
      );
    }
  }, [visible, mounted, originRect, progress, startX, startY, startScale]);

  const backdropAnimStyle = useAnimatedStyle(() => ({
    opacity: progress.value,
  }));

  const cardAnimStyle = useAnimatedStyle(() => {
    const tx = interpolate(
      progress.value,
      [0, 1],
      [startX.value, 0],
      Extrapolation.CLAMP
    );
    const ty = interpolate(
      progress.value,
      [0, 1],
      [startY.value, 0],
      Extrapolation.CLAMP
    );
    const sc = interpolate(
      progress.value,
      [0, 1],
      [startScale.value, 1],
      Extrapolation.CLAMP
    );
    return {
      opacity: interpolate(
        progress.value,
        [0, 0.18, 1],
        [0, 1, 1],
        Extrapolation.CLAMP
      ),
      transform: [{ translateX: tx }, { translateY: ty }, { scale: sc }],
    };
  });

  const titleAnimStyle = useAnimatedStyle(() => ({
    opacity: interpolate(
      progress.value,
      [0.2, 1],
      [0, 1],
      Extrapolation.CLAMP
    ),
    transform: [
      {
        translateY: interpolate(
          progress.value,
          [0.2, 1],
          [12, 0],
          Extrapolation.CLAMP
        ),
      },
    ],
  }));

  if (!mounted) return null;

  return (
    <Animated.View
      style={[styles.overlayRoot, backdropAnimStyle]}
      pointerEvents={visible ? 'auto' : 'none'}
      renderToHardwareTextureAndroid
    >
      {blurTarget && (
        <BlurView
          blurTarget={blurTarget}
          blurMethod="dimezisBlurViewSdk31Plus"
          intensity={74}
          blurReductionFactor={2}
          tint="dark"
          style={StyleSheet.absoluteFill}
        />
      )}
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />

        <Animated.View
          style={[styles.wrapper, cardAnimStyle]}
          onStartShouldSetResponder={() => true}
        >
          <Animated.View style={titleAnimStyle}>
            {editableTitle ? (
              <TextInput
                value={draftTitle}
                onChangeText={setDraftTitle}
                onEndEditing={() => {
                  const cleaned = draftTitle.trim();
                  if (cleaned && cleaned !== title) {
                    onRename?.(cleaned);
                  }
                }}
                style={styles.titleInput}
                placeholderTextColor={COLORS.textMuted}
                returnKeyType="done"
              />
            ) : (
              <Text style={styles.titleText}>{cachedTitle}</Text>
            )}
          </Animated.View>

          {borderless ? (
            <View style={styles.borderlessContainer}>
              <FlatList
                data={cachedApps}
                keyExtractor={(item) => item.id}
                numColumns={3}
                showsVerticalScrollIndicator={false}
                columnWrapperStyle={styles.row}
                contentContainerStyle={styles.listContent}
                renderItem={({ item, index }) => (
                  <ExpandingAppCell
                    app={item}
                    index={index}
                    progress={progress}
                    iconStyle={iconStyle}
                    iconShape={iconShape}
                    onLaunch={(app) => {
                      onClose();
                      onLaunchApp(app);
                    }}
                    onLongPress={onLongPressApp}
                  />
                )}
                ListEmptyComponent={
                  <Text style={styles.emptyText}>No apps in this folder</Text>
                }
              />
            </View>
          ) : (
            <LiquidGlassSurface
              variant="frosted"
              borderRadius={RADII.dock}
              blurEnabled={false}
              style={styles.glassCard}
              contentStyle={styles.glassContent}
            >
              <FlatList
                data={cachedApps}
                keyExtractor={(item) => item.id}
                numColumns={3}
                showsVerticalScrollIndicator={false}
                columnWrapperStyle={styles.row}
                contentContainerStyle={styles.listContent}
                renderItem={({ item, index }) => (
                  <ExpandingAppCell
                    app={item}
                    index={index}
                    progress={progress}
                    iconStyle={iconStyle}
                    iconShape={iconShape}
                    onLaunch={(app) => {
                      onClose();
                      onLaunchApp(app);
                    }}
                    onLongPress={onLongPressApp}
                  />
                )}
                ListEmptyComponent={
                  <Text style={styles.emptyText}>No apps in this folder</Text>
                }
              />
            </LiquidGlassSurface>
          )}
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
    zIndex: 110,
    elevation: 22,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(6, 12, 26, 0.36)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: SPACING.xl,
  },
  wrapper: {
    width: '100%',
    maxWidth: 340,
    alignItems: 'center',
  },
  titleText: {
    fontSize: 28,
    fontWeight: '600',
    letterSpacing: -0.5,
    color: COLORS.textPrimary,
    marginBottom: 18,
    textShadowColor: COLORS.textShadow,
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 6,
  },
  titleInput: {
    fontSize: 28,
    fontWeight: '600',
    letterSpacing: -0.5,
    color: COLORS.textPrimary,
    marginBottom: 18,
    textAlign: 'center',
    minWidth: 160,
  },
  borderlessContainer: {
    width: '100%',
    maxHeight: 440,
    backgroundColor: 'transparent',
  },
  glassCard: {
    width: '100%',
    maxHeight: 380,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 18 },
    shadowOpacity: 0.36,
    shadowRadius: 28,
    elevation: 16,
  },
  glassContent: {
    paddingVertical: 22,
    paddingHorizontal: 14,
  },
  listContent: {
    gap: 16,
  },
  row: {
    justifyContent: 'flex-start',
  },
  cell: {
    alignItems: 'center',
    width: '33.33%',
  },
  emptyText: {
    color: COLORS.textSecondary,
    textAlign: 'center',
    paddingVertical: 24,
  },
});
