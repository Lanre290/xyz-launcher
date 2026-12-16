import React, { useCallback, useMemo, useRef } from 'react';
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
  hapticMedium,
  scaleSpring,
} from '../animations/springs';

export interface DraggableHomeTileProps {
  entryId: string;
  editMode: boolean;
  cellWidth: number;
  cellHeight: number;
  columns: number;
  widthPct: `${number}%`;
  screenWidth: number;
  screenHeight: number;
  pageIndex: number;
  totalHomePages: number;
  onEdgePageFlip: (targetPage: number) => void;
  onDrop: (
    entryId: string,
    slotDelta: number,
    mergeIntoTarget: boolean,
    targetPage: number,
    dropToDock: boolean
  ) => void;
  children: React.ReactNode;
}

const EDGE_THRESHOLD = 42;
const DOCK_DROP_ZONE_FROM_BOTTOM = 138;

export const DraggableHomeTile: React.FC<DraggableHomeTileProps> = React.memo(
  ({
    entryId,
    editMode,
    cellWidth,
    cellHeight,
    columns,
    widthPct,
    screenWidth,
    screenHeight,
    pageIndex,
    totalHomePages,
    onEdgePageFlip,
    onDrop,
    children,
  }) => {
    const tx = useSharedValue(0);
    const ty = useSharedValue(0);
    const dragging = useSharedValue(0);

    const activePageRef = useRef(pageIndex);
    const edgeTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
    const edgeDirRef = useRef<-1 | 0 | 1>(0);

    const clearEdgeTimer = useCallback(() => {
      if (edgeTimerRef.current) {
        clearTimeout(edgeTimerRef.current);
        edgeTimerRef.current = null;
      }
      edgeDirRef.current = 0;
    }, []);

    const handleDragStartJS = useCallback(() => {
      activePageRef.current = pageIndex;
      clearEdgeTimer();
      hapticLight();
    }, [pageIndex, clearEdgeTimer]);

    const handleEdgeCheckJS = useCallback(
      (absX: number) => {
        const dir: -1 | 0 | 1 =
          absX > screenWidth - EDGE_THRESHOLD
            ? 1
            : absX < EDGE_THRESHOLD
              ? -1
              : 0;

        if (dir === 0) {
          clearEdgeTimer();
          return;
        }

        if (dir === edgeDirRef.current && edgeTimerRef.current) {
          return; // Already counting down for this edge
        }

        clearEdgeTimer();
        edgeDirRef.current = dir;
        edgeTimerRef.current = setTimeout(() => {
          const nextPage = activePageRef.current + dir;
          if (nextPage >= 0 && nextPage < totalHomePages) {
            activePageRef.current = nextPage;
            hapticMedium();
            onEdgePageFlip(nextPage);
          }
          edgeTimerRef.current = null;
          edgeDirRef.current = 0;
        }, 480);
      },
      [screenWidth, totalHomePages, clearEdgeTimer, onEdgePageFlip]
    );

    const handleDropJS = useCallback(
      (
        slotDelta: number,
        mergeIntoTarget: boolean,
        absY: number
      ) => {
        clearEdgeTimer();
        const dropToDock = absY >= screenHeight - DOCK_DROP_ZONE_FROM_BOTTOM;
        const targetPage = activePageRef.current;
        if (dropToDock || targetPage !== pageIndex || slotDelta !== 0) {
          onDrop(entryId, slotDelta, mergeIntoTarget, targetPage, dropToDock);
        }
      },
      [clearEdgeTimer, screenHeight, pageIndex, entryId, onDrop]
    );

    const panGesture = useMemo(
      () =>
        Gesture.Pan()
          .enabled(editMode)
          .minDistance(6)
          .onStart(() => {
            dragging.value = 1;
            runOnJS(handleDragStartJS)();
          })
          .onUpdate((e) => {
            tx.value = e.translationX;
            ty.value = e.translationY;
            runOnJS(handleEdgeCheckJS)(e.absoluteX);
          })
          .onEnd((e) => {
            const safeW = Math.max(cellWidth, 48);
            const safeH = Math.max(cellHeight, 64);
            const exactCol = e.translationX / safeW;
            const exactRow = e.translationY / safeH;
            const dCol = Math.round(exactCol);
            const dRow = Math.round(exactRow);
            const slotDelta = dRow * columns + dCol;

            const colDist = Math.abs(exactCol - dCol);
            const rowDist = Math.abs(exactRow - dRow);
            const mergeIntoTarget =
              slotDelta !== 0 && colDist < 0.24 && rowDist < 0.24;

            const spring = scaleSpring(GLASS_SPRING_SNAPPY);
            tx.value = withSpring(0, spring);
            ty.value = withSpring(0, spring);
            dragging.value = 0;

            runOnJS(handleDropJS)(slotDelta, mergeIntoTarget, e.absoluteY);
          })
          .onFinalize(() => {
            if (dragging.value === 1) {
              const spring = scaleSpring(GLASS_SPRING_SNAPPY);
              tx.value = withSpring(0, spring);
              ty.value = withSpring(0, spring);
              dragging.value = 0;
              runOnJS(clearEdgeTimer)();
            }
          }),
      [
        editMode,
        cellWidth,
        cellHeight,
        columns,
        tx,
        ty,
        dragging,
        handleDragStartJS,
        handleEdgeCheckJS,
        handleDropJS,
        clearEdgeTimer,
      ]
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
