import React, { useMemo, useState } from 'react';
import { LayoutChangeEvent, Platform, Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import { runOnJS } from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, LiquidGlassSurface, RADII } from '../design-system';
import {
  LOCK_CLOCK_COLORS,
  LockClockConfig,
  LockClockFontId,
  LockClockMaterial,
} from '../services/lockClockService';
import { hapticLight, hapticSelection } from '../animations/springs';

interface HorizontalGlassSliderProps {
  value: number; // 0..1
  label: string;
  onChange: (next: number) => void;
}

const HorizontalGlassSlider: React.FC<HorizontalGlassSliderProps> = ({
  value,
  label,
  onChange,
}) => {
  const [trackWidth, setTrackWidth] = useState(260);

  const clampUpdate = (x: number) => {
    const ratio = Math.max(0, Math.min(1, x / Math.max(1, trackWidth)));
    onChange(ratio);
  };

  const gesture = useMemo(() => {
    const pan = Gesture.Pan()
      .minDistance(1)
      .onBegin((e) => {
        runOnJS(clampUpdate)(e.x);
      })
      .onUpdate((e) => {
        runOnJS(clampUpdate)(e.x);
      });
    const tap = Gesture.Tap().onEnd((e) => {
      runOnJS(clampUpdate)(e.x);
    });
    return Gesture.Simultaneous(pan, tap);
  }, [trackWidth, onChange]);

  const handleLayout = (e: LayoutChangeEvent) => {
    const w = e.nativeEvent.layout.width;
    if (w > 0) setTrackWidth(w);
  };

  const clamped = Math.max(0, Math.min(1, value));

  return (
    <View style={styles.sliderBlock}>
      <View style={styles.sliderLabelRow}>
        <Text style={styles.sliderLabel}>{label}</Text>
        <Text style={styles.sliderPct}>{Math.round(clamped * 100)}%</Text>
      </View>
      <GestureDetector gesture={gesture}>
        <View style={styles.sliderTouch} onLayout={handleLayout}>
          <View style={styles.sliderTrack}>
            <View
              style={[
                styles.sliderFill,
                { width: `${Math.round(clamped * 100)}%` },
              ]}
            />
          </View>
          <View
            style={[
              styles.sliderThumb,
              { left: Math.max(0, clamped * trackWidth - 13) },
            ]}
          />
        </View>
      </GestureDetector>
    </View>
  );
};

export interface LockClockCustomizerSheetProps {
  visible: boolean;
  config: LockClockConfig;
  onUpdate: (patch: Partial<LockClockConfig>) => void;
  onClose: () => void;
}

const FONT_TILES: Array<{
  id: LockClockFontId;
  label: string;
  fontFamily?: string;
  fontWeight: '200' | '300' | '400' | '500' | '600' | '700';
  fontStyle?: 'normal' | 'italic';
  scaleY?: number;
  scaleX?: number;
}> = [
  { id: 'tall', label: 'Tall', fontWeight: '600', scaleY: 1.24 },
  {
    id: 'classic',
    label: 'Light',
    fontFamily: Platform.OS === 'android' ? 'sans-serif-light' : undefined,
    fontWeight: '200',
  },
  {
    id: 'rounded',
    label: 'Soft',
    fontFamily: Platform.OS === 'android' ? 'sans-serif-medium' : undefined,
    fontWeight: '700',
    scaleX: 1.08,
  },
  {
    id: 'condensed',
    label: 'Poster',
    fontFamily: Platform.OS === 'android' ? 'sans-serif-condensed' : undefined,
    fontWeight: '700',
    scaleY: 1.18,
  },
  { id: 'editorial', label: 'Serif', fontFamily: 'serif', fontWeight: '700' },
  { id: 'serif-light', label: 'Classic', fontFamily: 'serif', fontWeight: '400' },
  {
    id: 'italic',
    label: 'Italic',
    fontFamily: 'serif',
    fontWeight: '600',
    fontStyle: 'italic',
  },
  { id: 'mono', label: 'Tech', fontFamily: 'monospace', fontWeight: '400' },
];

export const LockClockCustomizerSheet: React.FC<
  LockClockCustomizerSheetProps
> = ({ visible, config, onUpdate, onClose }) => {
  if (!visible) return null;

  const stretchNorm = Math.max(0, Math.min(1, (config.stretchY - 1.15) / 2.10));

  return (
    <View style={styles.sheetWrap}>
      <LiquidGlassSurface
        variant="dock"
        borderRadius={RADII.dock}
        refract
        contentStyle={styles.content}
      >
        <View style={styles.header}>
          <Text style={styles.title}>Font & Color</Text>
          <Pressable
            onPress={() => {
              hapticLight();
              onClose();
            }}
            hitSlop={10}
          >
            <Ionicons name="close-circle" size={24} color={COLORS.textSecondary} />
          </Pressable>
        </View>

        {/* 8 Font Preview Tiles ("12" x 4x2 grid) */}
        <View style={styles.fontGrid}>
          {FONT_TILES.map((tile) => {
            const active = config.font === tile.id;
            const transforms: Array<{ scaleY: number } | { scaleX: number }> = [];
            if (tile.scaleY) transforms.push({ scaleY: tile.scaleY });
            if (tile.scaleX) transforms.push({ scaleX: tile.scaleX });
            return (
              <Pressable
                key={tile.id}
                onPress={() => {
                  hapticSelection();
                  onUpdate({ font: tile.id });
                }}
                style={[styles.fontTile, active && styles.fontTileActive]}
              >
                <Text
                  style={[
                    styles.fontSample,
                    {
                      fontWeight: tile.fontWeight,
                      fontFamily: tile.fontFamily,
                      fontStyle: tile.fontStyle ?? 'normal',
                      transform: transforms.length > 0 ? transforms : undefined,
                    },
                  ]}
                >
                  12
                </Text>
                <Text style={styles.fontTileLabel}>{tile.label}</Text>
              </Pressable>
            );
          })}
        </View>

        {/* Stretch / Tallness Slider */}
        <HorizontalGlassSlider
          label="Clock Height"
          value={stretchNorm}
          onChange={(ratio) =>
            onUpdate({ stretchY: Number((1.15 + ratio * 2.10).toFixed(2)) })
          }
        />

        {/* Color Swatches */}
        <View style={styles.swatchRow}>
          {LOCK_CLOCK_COLORS.map((sw) => {
            const active = config.tintColor === sw.color;
            return (
              <Pressable
                key={sw.id}
                onPress={() => {
                  hapticSelection();
                  onUpdate({ tintColor: sw.color });
                }}
                style={[styles.swatchRing, active && styles.swatchRingActive]}
              >
                <View style={[styles.swatchDot, { backgroundColor: sw.color }]} />
              </Pressable>
            );
          })}
        </View>

        {/* iOS 26.2 Liquid Glass Opacity / Frostedness Slider */}
        <HorizontalGlassSlider
          label={config.material === 'glass' ? 'Liquid Glass' : 'Opacity'}
          value={config.glassIntensity}
          onChange={(ratio) =>
            onUpdate({
              glassIntensity: Number(Math.max(0.06, ratio).toFixed(2)),
            })
          }
        />

        {/* Glass | Solid Segmented Control */}
        <View style={styles.materialRow}>
          {(['glass', 'solid'] as LockClockMaterial[]).map((mat) => {
            const active = config.material === mat;
            return (
              <Pressable
                key={mat}
                onPress={() => {
                  hapticSelection();
                  onUpdate({ material: mat });
                }}
                style={[
                  styles.materialBtn,
                  active && styles.materialBtnActive,
                ]}
              >
                <Text style={styles.materialText}>
                  {mat === 'glass' ? 'Glass' : 'Solid'}
                </Text>
              </Pressable>
            );
          })}
        </View>

        {/* Album Art Lock Screen Wallpaper Toggle */}
        <Pressable
          style={styles.wakeRow}
          onPress={() => {
            hapticSelection();
            onUpdate({ albumArtWallpaper: !config.albumArtWallpaper });
          }}
        >
          <View style={styles.flexOne}>
            <Text style={styles.wakeTitle}>Now Playing Cover Wallpaper</Text>
            <Text style={styles.wakeSub}>
              Use active song&apos;s album art as the Lock Screen background
            </Text>
          </View>
          <Ionicons
            name={
              config.albumArtWallpaper ? 'checkmark-circle' : 'ellipse-outline'
            }
            size={22}
            color={
              config.albumArtWallpaper ? COLORS.accentGreen : COLORS.textMuted
            }
          />
        </Pressable>

        {/* Real Wake-Over-Lock-Screen Toggle */}
        <Pressable
          style={styles.wakeRow}
          onPress={() => {
            hapticSelection();
            onUpdate({ showOnScreenWake: !config.showOnScreenWake });
          }}
        >
          <View style={styles.flexOne}>
            <Text style={styles.wakeTitle}>Show on Lock Screen Wake</Text>
            <Text style={styles.wakeSub}>
              Display Liquid Glass clock over lock screen when waking phone
            </Text>
          </View>
          <Ionicons
            name={
              config.showOnScreenWake ? 'checkmark-circle' : 'ellipse-outline'
            }
            size={22}
            color={
              config.showOnScreenWake ? COLORS.accentGreen : COLORS.textMuted
            }
          />
        </Pressable>
      </LiquidGlassSurface>
    </View>
  );
};

const styles = StyleSheet.create({
  sheetWrap: {
    width: '100%',
    maxWidth: 420,
    alignSelf: 'center',
    marginTop: 8,
  },
  content: {
    padding: 16,
    gap: 12,
  },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontSize: 15.5,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  fontGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  fontTile: {
    width: '23%',
    height: 58,
    borderRadius: 15,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
    borderWidth: 1,
    borderColor: 'rgba(255, 255, 255, 0.22)',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 1,
  },
  fontTileActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.28)',
    borderColor: '#FFFFFF',
  },
  fontSample: {
    fontSize: 21,
    color: COLORS.textPrimary,
  },
  fontTileLabel: {
    fontSize: 10,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.72)',
  },
  sliderBlock: {
    gap: 4,
  },
  sliderLabelRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  sliderLabel: {
    fontSize: 11.5,
    fontWeight: '600',
    color: COLORS.textSecondary,
  },
  sliderPct: {
    fontSize: 11.5,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  sliderTouch: {
    height: 28,
    justifyContent: 'center',
    position: 'relative',
  },
  sliderTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.22)',
    overflow: 'hidden',
  },
  sliderFill: {
    height: '100%',
    borderRadius: 3,
    backgroundColor: 'rgba(255, 255, 255, 0.85)',
  },
  sliderThumb: {
    position: 'absolute',
    width: 26,
    height: 18,
    borderRadius: 9,
    backgroundColor: '#FFFFFF',
    boxShadow: '0px 2px 6px rgba(0, 0, 0, 0.35)',
  },
  swatchRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 4,
  },
  swatchRing: {
    width: 34,
    height: 34,
    borderRadius: 17,
    padding: 3,
    borderWidth: 2,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  swatchRingActive: {
    borderColor: '#FFFFFF',
  },
  swatchDot: {
    width: 24,
    height: 24,
    borderRadius: 12,
  },
  materialRow: {
    flexDirection: 'row',
    gap: 8,
    padding: 3,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.12)',
  },
  materialBtn: {
    flex: 1,
    paddingVertical: 8,
    borderRadius: 999,
    alignItems: 'center',
  },
  materialBtnActive: {
    backgroundColor: 'rgba(255, 255, 255, 0.28)',
  },
  materialText: {
    fontSize: 13,
    fontWeight: '700',
    color: COLORS.textPrimary,
  },
  wakeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingTop: 6,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.20)',
  },
  flexOne: { flex: 1 },
  wakeTitle: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
  wakeSub: {
    fontSize: 11,
    color: COLORS.textSecondary,
    marginTop: 1,
  },
});
