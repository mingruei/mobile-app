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

const ACTION_WIDTH = 76;
const OPEN_THRESHOLD_RATIO = 0.45;

type StopSwipeToDeleteProps = {
  stopId: string;
  isOpen: boolean;
  onOpen: (stopId: string) => void;
  onClose: (stopId: string) => void;
  onDelete: (stopId: string) => void;
  onMove: (stopId: string) => void;
  onCopy?: (stopId: string) => void;
  /** When false, left swipe shows 移動 and 刪除 (default true, also 複製). */
  showCopy?: boolean;
  children: ReactNode;
};

function actionsWidth(showCopy: boolean): number {
  return ACTION_WIDTH * (showCopy ? 3 : 2);
}

function openOffset(isOpen: boolean, width: number): number {
  return isOpen ? -width : 0;
}

/** Left swipe reveals 移動 / 複製 / 刪除. Right swipe is unused. */
export function StopSwipeToDelete({
  stopId,
  isOpen,
  onOpen,
  onClose,
  onDelete,
  onMove,
  onCopy,
  showCopy = true,
  children,
}: StopSwipeToDeleteProps) {
  const width = actionsWidth(showCopy);
  const translateX = useRef(new Animated.Value(0)).current;
  const dragStartXRef = useRef(0);
  const isOpenRef = useRef(isOpen);
  isOpenRef.current = isOpen;
  const widthRef = useRef(width);
  widthRef.current = width;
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
    animateTo(openOffset(isOpen, width));
  }, [isOpen, width]);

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
          const next = Math.min(
            0,
            Math.max(-widthRef.current, dragStartXRef.current + gesture.dx),
          );
          translateX.setValue(next);
        },
        onPanResponderRelease: (_, gesture) => {
          const openWidth = widthRef.current;
          const projected = dragStartXRef.current + gesture.dx;
          const shouldOpen =
            projected < -openWidth * OPEN_THRESHOLD_RATIO || gesture.vx < -0.35;
          if (shouldOpen) {
            onOpenRef.current(stopIdRef.current);
            animateTo(-openWidth);
            return;
          }
          onCloseRef.current(stopIdRef.current);
          animateTo(0);
        },
        onPanResponderTerminate: () => {
          animateTo(openOffset(isOpenRef.current, widthRef.current));
        },
      }),
    [translateX],
  );

  return (
    <View style={styles.wrap}>
      <View style={styles.actionLayer} pointerEvents="box-none">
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
  actionLayer: {
    ...StyleSheet.absoluteFill,
    flexDirection: 'row',
    alignItems: 'stretch',
    justifyContent: 'flex-end',
  },
  moveButton: {
    width: ACTION_WIDTH,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.blue,
  },
  copyButton: {
    width: ACTION_WIDTH,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.green,
  },
  deleteButton: {
    width: ACTION_WIDTH,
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
    // Opaque so action strips stay hidden until the row is swiped left.
    backgroundColor: colors.surface,
  },
});
