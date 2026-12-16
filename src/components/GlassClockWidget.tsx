import React from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import {
  COLORS,
  LiquidGlassSurface,
  RADII,
  SPACING,
  TYPOGRAPHY,
} from '../design-system';
import { useLiveClock } from '../hooks/useLiveClock';

export interface GlassClockWidgetProps {
  appCount: number;
  iconStyle: 'standard' | 'clear';
  onToggleIconStyle: () => void;
  onOpenWallpaper: () => void;
  onOpenNotifications: () => void;
  onOpenControlCentre: () => void;
}

export const GlassClockWidget: React.FC<GlassClockWidgetProps> = React.memo(
  ({
    appCount,
    iconStyle,
    onToggleIconStyle,
    onOpenWallpaper,
    onOpenNotifications,
    onOpenControlCentre,
  }) => {
    const now = useLiveClock(true);

    const hours = now.getHours().toString().padStart(2, '0');
    const minutes = now.getMinutes().toString().padStart(2, '0');
    const dayName = now.toLocaleDateString(undefined, { weekday: 'short' });
    const monthDay = now.toLocaleDateString(undefined, {
      month: 'short',
      day: 'numeric',
    });

    return (
      <View style={styles.row}>
        {/* Left Glass Clock Widget -> opens Notification Center / Lock Cover */}
        <Pressable
          onPress={onOpenNotifications}
          style={styles.cardPressable}
          accessibilityRole="button"
          accessibilityLabel="Open Notification Center and Lock Cover"
        >
          <LiquidGlassSurface
            variant="widget"
            borderRadius={RADII.widget}
            refract
            style={styles.card}
            contentStyle={styles.cardContent}
          >
            <View style={styles.topRow}>
              <Text style={styles.kicker} numberOfLines={1}>
                {dayName} · {monthDay}
              </Text>
              <Ionicons
                name="notifications-outline"
                size={15}
                color={COLORS.textSecondary}
              />
            </View>
            <Text style={styles.clock} numberOfLines={1} adjustsFontSizeToFit>
              {hours}:{minutes}
            </Text>
            <Text style={styles.subtle} numberOfLines={1}>
              {appCount > 0 ? `${appCount} apps · Notifications` : 'xyz'}
            </Text>
          </LiquidGlassSurface>
        </Pressable>

        {/* Right Glass Controls & Appearance Widget — entire card opens Control Centre */}
        <Pressable
          onPress={onOpenControlCentre}
          style={styles.cardPressable}
          accessibilityRole="button"
          accessibilityLabel="Open Control Centre"
        >
          <LiquidGlassSurface
            variant="widget"
            borderRadius={RADII.widget}
            refract
            style={styles.card}
            contentStyle={styles.cardContent}
          >
            <View style={styles.topRow}>
              <Text style={styles.kicker}>Liquid Glass</Text>
              <Ionicons
                name="options-outline"
                size={17}
                color={COLORS.textPrimary}
              />
            </View>

            <View style={styles.actionsCol}>
              <View style={styles.miniButton}>
                <Ionicons
                  name="toggle-outline"
                  size={15}
                  color={COLORS.textPrimary}
                />
                <Text style={styles.miniButtonText} numberOfLines={1}>
                  Control Centre
                </Text>
              </View>

              <View style={styles.miniRow}>
                <Pressable
                  onPress={(e) => {
                    e.stopPropagation();
                    onToggleIconStyle();
                  }}
                  style={[styles.miniButton, styles.miniHalf]}
                  accessibilityRole="button"
                >
                  <Ionicons
                    name={iconStyle === 'clear' ? 'prism' : 'apps-outline'}
                    size={14}
                    color={COLORS.textPrimary}
                  />
                  <Text style={styles.miniButtonText} numberOfLines={1}>
                    {iconStyle === 'clear' ? 'Clear' : 'Icons'}
                  </Text>
                </Pressable>

                <Pressable
                  onPress={(e) => {
                    e.stopPropagation();
                    onOpenWallpaper();
                  }}
                  style={[styles.miniButton, styles.miniHalf]}
                  accessibilityRole="button"
                >
                  <Ionicons
                    name="image-outline"
                    size={14}
                    color={COLORS.textPrimary}
                  />
                  <Text style={styles.miniButtonText} numberOfLines={1}>
                    Theme
                  </Text>
                </Pressable>
              </View>
            </View>
          </LiquidGlassSurface>
        </Pressable>
      </View>
    );
  }
);

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    gap: SPACING.md,
    paddingHorizontal: SPACING.lg,
    marginBottom: SPACING.lg,
    width: '100%',
    maxWidth: 520,
    alignSelf: 'center',
  },
  cardPressable: {
    flex: 1,
    height: 152,
  },
  card: {
    width: '100%',
    height: 152,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 10 },
    shadowOpacity: 0.22,
    shadowRadius: 16,
    elevation: 6,
  },
  cardContent: {
    flex: 1,
    padding: 16,
    justifyContent: 'space-between',
  },
  topRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  kicker: {
    ...TYPOGRAPHY.widgetTitle,
    color: COLORS.textSecondary,
    fontSize: 13,
  },
  clock: {
    ...TYPOGRAPHY.widgetHero,
    fontVariant: ['tabular-nums'],
  },
  subtle: {
    fontSize: 12,
    fontWeight: '500',
    color: COLORS.textMuted,
  },
  actionsCol: {
    gap: 8,
  },
  miniRow: {
    flexDirection: 'row',
    gap: 6,
  },
  miniHalf: {
    flex: 1,
    paddingHorizontal: 8,
    justifyContent: 'center',
  },
  miniButton: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: 'rgba(255, 255, 255, 0.16)',
    borderRadius: 12,
    paddingHorizontal: 10,
    paddingVertical: 7,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255, 255, 255, 0.35)',
  },
  miniButtonText: {
    fontSize: 12,
    fontWeight: '600',
    color: COLORS.textPrimary,
  },
});
