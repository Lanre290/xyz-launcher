import React, { ComponentRef, useCallback, useMemo, useRef } from 'react';
import { LayoutChangeEvent, Pressable, StyleSheet, Text, View } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import { Ionicons } from '@expo/vector-icons';
import { COLORS, LiquidGlassSurface, RADII } from '../design-system';
import { ControlTileSpan } from '../services/controlCentreService';
import {
  GLASS_SPRING_SNAPPY,
  hapticLight,
  hapticMedium,
  hapticSelection,
} from '../animations/springs';

export interface TileFrame {
  cx: number;
  cy: number;
  width: number;
  height: number;
}

export interface EditableControlTileProps {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  span: ControlTileSpan;
  unitWidth: number;
  columnGap: number;
  active: boolean;
  activeIconColor: string;
  editMode: boolean;
  selected: boolean;
  onMeasure: (frame: TileFrame) => void;
  onPress: () => void;
  onSelect: () => void;
  onRemove: () => void;
  onToggleSpan: () => void;
  onDragMove: (absX: number, absY: number) => void;
}

export const EditableControlTile: React.FC<EditableControlTileProps> =
  React.memo(
    ({
      label,
      icon,
      span,
      unitWidth,
      columnGap,
      active,
      activeIconColor,
      editMode,
      selected,
      onMeasure,
      onPress,
      onSelect,
      onRemove,
      onToggleSpan,
      onDragMove,
    }) => {
      const tileRef = useRef<ComponentRef<typeof View>>(null);
      const tx = useSharedValue(0);
      const ty = useSharedValue(0);
      const dragging = useSharedValue(false);
      const lastCheckTime = useSharedValue(0);

      const tileWidth = span === 2 ? unitWidth * 2 + columnGap : unitWidth;

      const reportLayout = useCallback(
        (_e?: LayoutChangeEvent) => {
          const node = tileRef.current;
          if (node && typeof node.measureInWindow === 'function') {
            node.measureInWindow(
              (x: number, y: number, w: number, h: number) => {
                if (w > 0 && h > 0) {
                  onMeasure({ cx: x + w / 2, cy: y + h / 2, width: w, height: h });
                }
              }
            );
          }
        },
        [onMeasure]
      );

      const dragGesture = useMemo(
        () =>
          Gesture.Pan()
            .enabled(editMode)
            .minDistance(6)
            .onBegin(() => {
              dragging.value = true;
              runOnJS(hapticMedium)();
              runOnJS(onSelect)();
            })
            .onUpdate((e) => {
              tx.value = e.translationX;
              ty.value = e.translationY;
              const now = Date.now();
              if (now - lastCheckTime.value > 70) {
                lastCheckTime.value = now;
                runOnJS(onDragMove)(e.absoluteX, e.absoluteY);
              }
            })
            .onFinalize(() => {
              dragging.value = false;
              tx.value = withSpring(0, GLASS_SPRING_SNAPPY);
              ty.value = withSpring(0, GLASS_SPRING_SNAPPY);
            }),
        [editMode, dragging, tx, ty, lastCheckTime, onSelect, onDragMove]
      );

      const animStyle = useAnimatedStyle(() => ({
        zIndex: dragging.value ? 80 : selected ? 20 : 1,
        transform: [
          { translateX: tx.value },
          { translateY: ty.value },
          {
            scale: withSpring(
              dragging.value ? 1.09 : editMode ? 0.96 : 1,
              GLASS_SPRING_SNAPPY
            ),
          },
        ],
      }));

      return (
        <GestureDetector gesture={dragGesture}>
          <Animated.View
            ref={tileRef}
            collapsable={false}
            onLayout={reportLayout}
            style={[styles.cell, { width: tileWidth }, animStyle]}
          >
            <View style={styles.tileRelative}>
              <Pressable
                onPress={() => {
                  if (editMode) {
                    hapticSelection();
                    onSelect();
                  } else {
                    onPress();
                  }
                }}
              >
                <LiquidGlassSurface
                  variant="control"
                  borderRadius={RADII.pill}
                  blurEnabled={false}
                  style={[
                    styles.surface,
                    { width: tileWidth, height: unitWidth },
                    editMode && styles.editOutline,
                    editMode && selected && styles.selectedOutline,
                  ]}
                  contentStyle={[
                    span === 2 ? styles.pillInner : styles.circleInner,
                    active && styles.activeWhiteFill,
                  ]}
                >
                  <View
                    style={
                      span === 2
                        ? [
                            styles.pillIconCircle,
                            active && { backgroundColor: activeIconColor },
                          ]
                        : undefined
                    }
                  >
                    <Ionicons
                      name={icon}
                      size={span === 2 ? 20 : 24}
                      color={
                        span === 2
                          ? '#FFFFFF'
                          : active
                            ? activeIconColor
                            : COLORS.textPrimary
                      }
                    />
                  </View>

                  {span === 2 && (
                    <Text
                      style={[
                        styles.pillLabel,
                        active && { color: '#1C1C1E' },
                      ]}
                      numberOfLines={1}
                    >
                      {label}
                    </Text>
                  )}
                </LiquidGlassSurface>
              </Pressable>

              {/* Edit Mode: Top-left Remove (−) badge */}
              {editMode && (
                <Pressable
                  onPress={() => {
                    hapticLight();
                    onRemove();
                  }}
                  hitSlop={8}
                  style={styles.removeBadge}
                >
                  <Ionicons name="remove" size={14} color="#1C1C1E" />
                </Pressable>
              )}

              {/* Edit Mode: Bottom-right Width Resize Handle (1x1 <-> 2x1) */}
              {editMode && (
                <Pressable
                  onPress={() => {
                    hapticSelection();
                    onToggleSpan();
                  }}
                  hitSlop={10}
                  style={styles.resizeHandle}
                >
                  <Ionicons
                    name={span === 2 ? 'contract-outline' : 'expand-outline'}
                    size={12}
                    color="#FFFFFF"
                  />
                </Pressable>
              )}
            </View>

            {span === 1 && (
              <Text style={styles.tileLabel} numberOfLines={1}>
                {label}
              </Text>
            )}
          </Animated.View>
        </GestureDetector>
      );
    }
  );

const styles = StyleSheet.create({
  cell: {
    alignItems: 'center',
    gap: 6,
  },
  tileRelative: {
    position: 'relative',
  },
  surface: {
    justifyContent: 'center',
  },
  editOutline: {
    borderColor: 'rgba(255, 255, 255, 0.58)',
  },
  selectedOutline: {
    borderColor: '#0A84FF',
    borderWidth: 2,
  },
  circleInner: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillInner: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
  },
  pillIconCircle: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  pillLabel: {
    color: COLORS.textPrimary,
    fontSize: 13,
    fontWeight: '600',
    flexShrink: 1,
  },
  activeWhiteFill: {
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
  },
  tileLabel: {
    fontSize: 11,
    fontWeight: '500',
    color: COLORS.textSecondary,
    textAlign: 'center',
  },
  removeBadge: {
    position: 'absolute',
    top: -5,
    left: -5,
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(255, 255, 255, 0.92)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.25,
    shadowRadius: 4,
    elevation: 4,
  },
  resizeHandle: {
    position: 'absolute',
    bottom: -4,
    right: -4,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(10, 132, 255, 0.92)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.9)',
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOpacity: 0.3,
    shadowRadius: 4,
    elevation: 4,
  },
});
