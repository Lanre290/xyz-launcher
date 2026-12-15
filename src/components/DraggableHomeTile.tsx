import React, { useMemo } from 'react';
import { StyleSheet } from 'react-native';
import { Gesture, GestureDetector } from 'react-native-gesture-handler';
import Animated, {
  runOnJS,
  useAnimatedStyle,
  useSharedValue,
  withSpring,
} from 'react-native-reanimated';
import {
  GLASS_SPRING_SNAPPY,
  hapticLight,
  scaleSpring,
} from '../animations/springs';

export interface DraggableHomeTileProps {
  entryId: string;
  editMode: boolean;
  cellWidth: number;
  cellHeight: number;
  columns: number;
  widthPct: `${number}%`;
  onDrop: (entryId: string, slotDelta: number, mergeIntoTarget: boolean) => void;
  children: React.ReactNode;
}

export const DraggableHomeTile: React.FC<DraggableHomeTileProps> = React.memo(
  ({
    entryId,
    editMode,
    cellWidth,
    cellHeight,
    columns,
    widthPct,
    onDrop,
    children,
  }) => {
    const tx = useSharedValue(0);
    const ty = useSharedValue(0);
    const dragging = useSharedValue(0);

    const triggerPickupHaptic = () => {
      hapticLight();
    };

    const panGesture = useMemo(
      () =>
        Gesture.Pan()
          .enabled(editMode)
          .minDistance(6)
          .onStart(() => {
            dragging.value = 1;
            runOnJS(triggerPickupHaptic)();
          })
          .onUpdate((e) => {
            tx.value = e.translationX;
            ty.value = e.translationY;
          })
          .onEnd((e) => {
            const safeW = Math.max(cellWidth, 48);
            const safeH = Math.max(cellHeight, 64);
            const exactCol = e.translationX / safeW;
            const exactRow = e.translationY / safeH;
            const dCol = Math.round(exactCol);
            const dRow = Math.round(exactRow);
            const slotDelta = dRow * columns + dCol;

            // Dropping squarely on the centre of another tile merges into a folder
            const colDist = Math.abs(exactCol - dCol);
            const rowDist = Math.abs(exactRow - dRow);
            const mergeIntoTarget =
              slotDelta !== 0 && colDist < 0.24 && rowDist < 0.24;

            const spring = scaleSpring(GLASS_SPRING_SNAPPY);
            tx.value = withSpring(0, spring);
            ty.value = withSpring(0, spring);
            dragging.value = 0;

            if (slotDelta !== 0) {
              runOnJS(onDrop)(entryId, slotDelta, mergeIntoTarget);
            }
          })
          .onFinalize(() => {
            if (dragging.value === 1) {
              const spring = scaleSpring(GLASS_SPRING_SNAPPY);
              tx.value = withSpring(0, spring);
              ty.value = withSpring(0, spring);
              dragging.value = 0;
            }
          }),
      [editMode, cellWidth, cellHeight, columns, entryId, onDrop, tx, ty, dragging]
    );

    const animStyle = useAnimatedStyle(() => ({
      transform: [
        { translateX: tx.value },
        { translateY: ty.value },
        { scale: dragging.value ? 1.12 : 1 },
      ],
      zIndex: dragging.value ? 100 : 1,
      elevation: dragging.value ? 14 : 0,
    }));

    return (
      <GestureDetector gesture={panGesture}>
        <Animated.View style={[styles.cell, { width: widthPct }, animStyle]}>
          {children}
        </Animated.View>
      </GestureDetector>
    );
  }
);

const styles = StyleSheet.create({
  cell: {
    alignItems: 'center',
  },
});
