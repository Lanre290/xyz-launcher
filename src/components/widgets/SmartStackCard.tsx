import React, { useMemo, useState } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSequence,
  withSpring,
  withTiming,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, LiquidGlassSurface, RADII } from '../../design-system';
import {
  WidgetGlassStyle,
  WidgetSize,
  WidgetSlotConfig,
} from '../../services/widgetService';
import {
  GLASS_SPRING_SNAPPY,
  hapticLight,
  hapticSelection,
  scaleSpring,
} from '../../animations/springs';
import {
  WidgetContentRenderer,
  WidgetRenderContext,
} from './GlassWidgetsContent';

export interface SmartStackCardProps {
  slot: WidgetSlotConfig;
  editMode: boolean;
  ctx: WidgetRenderContext;
  onCycleSize: (slotId: string) => void;
  onCycleGlassStyle: (slotId: string) => void;
  onRemoveSlot: (slotId: string) => void;
}

const HEIGHT_FOR_SIZE: Record<WidgetSize, number> = {
  '2x1': 72,
  '2x2': 142,
  '4x2': 134,
};

export const SmartStackCard: React.FC<SmartStackCardProps> = React.memo(
  ({
    slot,
    editMode,
    ctx,
    onCycleSize,
    onCycleGlassStyle,
    onRemoveSlot,
  }) => {
    const [activeIdx, setActiveIdx] = useState(0);
    const flipY = useSharedValue(0);
    const flipScale = useSharedValue(1);

    const safeIdx =
      slot.items.length > 0 ? activeIdx % slot.items.length : 0;
    const activeItem = slot.items[safeIdx];
    const isStack = slot.items.length > 1;

    const stepStack = (dir: 1 | -1) => {
      if (!isStack) return;
      hapticSelection();
      setActiveIdx(
        (prev) => (prev + dir + slot.items.length) % slot.items.length
      );
      flipY.value = dir * 14;
      flipScale.value = 0.96;
      const spring = scaleSpring(GLASS_SPRING_SNAPPY);
      flipY.value = withSpring(0, spring);
      flipScale.value = withSpring(1, spring);
    };

    const swipeGesture = useMemo(
      () =>
        Gesture.Pan()
          .enabled(isStack && !editMode)
          .activeOffsetY([-18, 18])
          .failOffsetX([-18, 18])
          .onEnd((e) => {
            if (e.translationY < -24) {
              runOnJS(stepStack)(1);
            } else if (e.translationY > 24) {
              runOnJS(stepStack)(-1);
            }
          }),
      [isStack, editMode, slot.items.length]
    );

    const contentAnimStyle = useAnimatedStyle(() => ({
      transform: [{ translateY: flipY.value }, { scale: flipScale.value }],
    }));

    if (!activeItem) return null;

    const widthStyle = slot.size === '4x2' ? styles.fullWidth : styles.halfWidth;
    const cardHeight = HEIGHT_FOR_SIZE[slot.size];

    const renderBody = () => (
      <Animated.View style={[styles.bodyFill, contentAnimStyle]}>
        <WidgetContentRenderer item={activeItem} ctx={ctx} />
        {isStack && (
          <Pressable
            onPress={() => stepStack(1)}
            hitSlop={8}
            style={styles.stackDots}
          >
            {slot.items.map((it, idx) => (
              <View
                key={it.id}
                style={[
                  styles.stackDot,
                  idx === safeIdx && styles.stackDotActive,
                ]}
              />
            ))}
          </Pressable>
        )}
      </Animated.View>
    );

    const surfaceVariant: 'clear' | 'frosted' =
      slot.glassStyle === 'frosted' ? 'frosted' : 'clear';

    return (
      <View style={[widthStyle, { height: cardHeight }]}>
        <GestureDetector gesture={swipeGesture}>
          <View style={styles.cardWrap}>
            {slot.glassStyle === 'frameless' ? (
              <View style={styles.framelessCard}>{renderBody()}</View>
            ) : (
              <LiquidGlassSurface
                variant={surfaceVariant}
                borderRadius={RADII.widget}
                refract
                style={styles.glassFill}
                contentStyle={styles.glassInner}
              >
                {renderBody()}
              </LiquidGlassSurface>
            )}

            {editMode && (
              <View style={styles.editOverlay}>
                <Pressable
                  onPress={() => {
                    hapticLight();
                    onRemoveSlot(slot.id);
                  }}
                  style={styles.removeBtn}
                >
                  <Ionicons name="remove" size={14} color="#0F172A" />
                </Pressable>
                <View style={styles.editChips}>
                  <Pressable
                    onPress={() => {
                      hapticSelection();
                      onCycleSize(slot.id);
                    }}
                    style={styles.editChip}
                  >
                    <Text style={styles.editChipText}>{slot.size}</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => {
                      hapticSelection();
                      onCycleGlassStyle(slot.id);
                    }}
                    style={styles.editChip}
                  >
                    <Text style={styles.editChipText}>
                      {slot.glassStyle === 'frameless'
                        ? 'Clearless'
                        : slot.glassStyle}
                    </Text>
                  </Pressable>
                </View>
              </View>
            )}
          </View>
        </GestureDetector>
      </View>
    );
  }
);

export function nextWidgetSize(current: WidgetSize): WidgetSize {
  if (current === '2x1') return '2x2';
  if (current === '2x2') return '4x2';
  return '2x1';
}

export function nextWidgetGlassStyle(
  current: WidgetGlassStyle
): WidgetGlassStyle {
  if (current === 'clear') return 'frosted';
  if (current === 'frosted') return 'frameless';
  return 'clear';
}

const styles = StyleSheet.create({
  fullWidth: {
    width: '100%',
  },
  halfWidth: {
    width: '48.2%',
  },
  cardWrap: {
    flex: 1,
    position: 'relative',
  },
  glassFill: {
    flex: 1,
  },
  glassInner: {
    flex: 1,
    padding: 14,
  },
  framelessCard: {
    flex: 1,
    padding: 14,
    borderRadius: RADII.widget,
    backgroundColor: 'rgba(10, 16, 30, 0.14)',
  },
  bodyFill: {
    flex: 1,
    position: 'relative',
  },
  stackDots: {
    position: 'absolute',
    right: -6,
    top: '50%',
    transform: [{ translateY: -18 }],
    gap: 4,
    padding: 4,
  },
  stackDot: {
    width: 4,
    height: 4,
    borderRadius: 2,
    backgroundColor: 'rgba(255,255,255,0.35)',
  },
  stackDotActive: {
    height: 10,
    backgroundColor: COLORS.textPrimary,
  },
  editOverlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    justifyContent: 'space-between',
    padding: 6,
  },
  removeBtn: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(241, 245, 249, 0.94)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  editChips: {
    flexDirection: 'row',
    gap: 6,
    alignSelf: 'flex-end',
  },
  editChip: {
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(10, 16, 30, 0.78)',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.45)',
  },
  editChipText: {
    fontSize: 10.5,
    fontWeight: '700',
    color: COLORS.textPrimary,
    textTransform: 'capitalize',
  },
});
