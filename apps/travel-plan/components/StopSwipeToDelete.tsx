import { useEffect, useMemo, useRef, type ReactNode } from 'react';
import {
  Animated,
  PanResponder,
  Pressable,
  StyleSheet,
  View,
} from 'react-native';

import { colors, fonts } from '../theme';
import { Text } from './typography';

const DELETE_WIDTH = 88;
const TRANSFER_BUTTON_WIDTH = 76;
const TRANSFER_WIDTH = TRANSFER_BUTTON_WIDTH * 2;
const DELETE_OPEN_THRESHOLD = DELETE_WIDTH * 0.45;

export type StopSwipeSide = 'delete' | 'transfer';

type StopSwipeToDeleteProps = {
  stopId: string;
  openSide: StopSwipeSide | null;
  onOpen: (stopId: string, side: StopSwipeSide) => void;
  onClose: (stopId: string) => void;
  onDelete: (stopId: string) => void;
  onMove: (stopId: string) => void;
  onCopy?: (stopId: string) => void;
  /** When false, right swipe only shows 移動 (default true). */
  showCopy?: boolean;
  children: ReactNode;
};

function openOffset(side: StopSwipeSide | null, transferWidth: number): number {
  if (side === 'delete') return -DELETE_WIDTH;
  if (side === 'transfer') return transferWidth;
  return 0;
}

/** Left swipe: delete. Right swipe: move / copy to another day. */
export function StopSwipeToDelete({
  stopId,
  openSide,
  onOpen,
  onClose,
  onDelete,
  onMove,
  onCopy,
  showCopy = true,
  children,
}: StopSwipeToDeleteProps) {
  const transferWidth = showCopy ? TRANSFER_WIDTH : TRANSFER_BUTTON_WIDTH;
  const translateX = useRef(new Animated.Value(0)).current;
  const dragStartXRef = useRef(0);
  const openSideRef = useRef(openSide);
  openSideRef.current = openSide;
  const transferWidthRef = useRef(transferWidth);
  transferWidthRef.current = transferWidth;
  const onOpenRef = useRef(onOpen);
  const onCloseRef = useRef(onClose);
  const onDeleteRef = useRef(onDelete);
  const onMoveRef = useRef(onMove);
  const onCopyRef = useRef(onCopy);
  onOpenRef.current = onOpen;
  onCloseRef.current = onClose;
  onDeleteRef.current = onDelete;
  onMoveRef.current = onMove;
  onCopyRef.current = onCopy;
  const stopIdRef = useRef(stopId);
  stopIdRef.current = stopId;

  const animateTo = (toValue: number, callback?: () => void) => {
    // JS driver: keeps nested TextInput InputAccessoryView working (native
    // transform ancestors break the iOS confirm bar on 停留分鐘).
    Animated.spring(translateX, {
      toValue,
      useNativeDriver: false,
      bounciness: 0,
      speed: 20,
    }).start(({ finished }) => {
      if (finished) callback?.();
    });
  };

  useEffect(() => {
    animateTo(openOffset(openSide, transferWidth));
  }, [openSide, transferWidth]);

  const panResponder = useMemo(
    () =>
      PanResponder.create({
        onStartShouldSetPanResponder: () => false,
        onMoveShouldSetPanResponder: (_, gesture) =>
          Math.abs(gesture.dx) > 8 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.25,
        onMoveShouldSetPanResponderCapture: (_, gesture) =>
          Math.abs(gesture.dx) > 8 && Math.abs(gesture.dx) > Math.abs(gesture.dy) * 1.25,
        onPanResponderTerminationRequest: () => false,
        onPanResponderGrant: () => {
          translateX.stopAnimation((value) => {
            dragStartXRef.current = typeof value === 'number' ? value : 0;
          });
        },
        onPanResponderMove: (_, gesture) => {
          const width = transferWidthRef.current;
          const next = Math.min(
            width,
            Math.max(-DELETE_WIDTH, dragStartXRef.current + gesture.dx),
          );
          translateX.setValue(next);
        },
        onPanResponderRelease: (_, gesture) => {
          const width = transferWidthRef.current;
          const threshold = width * 0.45;
          const projected = dragStartXRef.current + gesture.dx;
          const openDelete = projected < -DELETE_OPEN_THRESHOLD || gesture.vx < -0.35;
          const openTransfer = projected > threshold || gesture.vx > 0.35;
          if (openDelete && !openTransfer) {
            onOpenRef.current(stopIdRef.current, 'delete');
            animateTo(-DELETE_WIDTH);
            return;
          }
          if (openTransfer && !openDelete) {
            onOpenRef.current(stopIdRef.current, 'transfer');
            animateTo(width);
            return;
          }
          onCloseRef.current(stopIdRef.current);
          animateTo(0);
        },
        onPanResponderTerminate: () => {
          animateTo(openOffset(openSideRef.current, transferWidthRef.current));
        },
      }),
    [translateX],
  );

  return (
    <View style={styles.wrap}>
      <View style={styles.transferLayer} pointerEvents="box-none">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="移動景點到其他日期"
          onPress={() => onMoveRef.current(stopIdRef.current)}
          style={styles.moveButton}
        >
          <Text style={styles.actionLabel}>移動</Text>
        </Pressable>
        {showCopy ? (
          <Pressable
            accessibilityRole="button"
            accessibilityLabel="複製景點到其他日期"
            onPress={() => onCopyRef.current?.(stopIdRef.current)}
            style={styles.copyButton}
          >
            <Text style={styles.actionLabel}>複製</Text>
          </Pressable>
        ) : null}
      </View>
      <View style={styles.deleteLayer} pointerEvents="box-none">
        <Pressable
          accessibilityRole="button"
          accessibilityLabel="刪除景點"
          onPress={() => onDeleteRef.current(stopIdRef.current)}
          style={styles.deleteButton}
        >
          <Text style={styles.actionLabel}>刪除</Text>
        </Pressable>
      </View>
      <Animated.View
        style={[styles.foreground, { transform: [{ translateX }] }]}
        {...panResponder.panHandlers}
      >
        {children}
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    position: 'relative',
    overflow: 'hidden',
    borderRadius: 12,
    marginVertical: 4,
  },
  transferLayer: {
    ...StyleSheet.absoluteFill,
    flexDirection: 'row',
    alignItems: 'stretch',
    justifyContent: 'flex-start',
  },
  moveButton: {
    width: TRANSFER_BUTTON_WIDTH,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.blue,
  },
  copyButton: {
    width: TRANSFER_BUTTON_WIDTH,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.green,
  },
  deleteLayer: {
    ...StyleSheet.absoluteFill,
    alignItems: 'flex-end',
  },
  deleteButton: {
    width: DELETE_WIDTH,
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.red,
  },
  actionLabel: {
    color: '#fff',
    fontSize: fonts.body,
    fontWeight: '700',
  },
  foreground: {
    // Opaque so left/right action strips stay hidden until swiped.
    backgroundColor: colors.surface,
  },
});
