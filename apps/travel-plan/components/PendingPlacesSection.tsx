import { useState } from 'react';
import { Alert, StyleSheet, View } from 'react-native';

import type { PendingPlaceItem, TripDay } from '../types/trip';
import { colors, fonts } from '../theme';
import { MAP_PENDING_COLOR } from '../utils/mapDayColors';
import { pendingPlaceLabel } from '../utils/pendingPlaces';
import { StopSwipeToDelete, type StopSwipeSide } from './StopSwipeToDelete';
import { StopTransferDayModal } from './StopTransferDayModal';
import { Text } from './typography';
import { Hint } from './ui';

type PendingPlacesSectionProps = {
  pendingPlaces: readonly PendingPlaceItem[];
  days: readonly TripDay[];
  onRemove: (pendingId: string) => void;
  onMoveToDay: (pendingId: string, dayId: string) => void;
};

/**
 * Wishlist / 「？」備用地點 — listed above Day 1 in the daily itinerary editor.
 * Left swipe: delete. Right swipe: move onto a trip day.
 */
export function PendingPlacesSection({
  pendingPlaces,
  days,
  onRemove,
  onMoveToDay,
}: PendingPlacesSectionProps) {
  const [openSwipe, setOpenSwipe] = useState<{
    stopId: string;
    side: StopSwipeSide;
  } | null>(null);
  const [movePromptId, setMovePromptId] = useState<string | null>(null);

  if (pendingPlaces.length === 0) {
    return null;
  }

  const moving = pendingPlaces.find((item) => item.id === movePromptId) ?? null;

  return (
    <View style={styles.wrap}>
      <View style={styles.headerRow}>
        <View style={[styles.badge, { backgroundColor: MAP_PENDING_COLOR }]}>
          <Text style={styles.badgeLabel}>？</Text>
        </View>
        <Text style={styles.title}>備用地點（{pendingPlaces.length}）</Text>
      </View>
      <Hint>左滑刪除 · 右滑移到某一天。確認前不會算入每日路段。</Hint>

      {pendingPlaces.map((item) => (
        <StopSwipeToDelete
          key={item.id}
          stopId={item.id}
          openSide={openSwipe?.stopId === item.id ? openSwipe.side : null}
          showCopy={false}
          onOpen={(stopId, side) => setOpenSwipe({ stopId, side })}
          onClose={(stopId) => {
            setOpenSwipe((current) =>
              current?.stopId === stopId ? null : current,
            );
          }}
          onDelete={(stopId) => {
            setOpenSwipe(null);
            Alert.alert('刪除備用地點', `確定刪除「${pendingPlaceLabel(item)}」？`, [
              { text: '取消', style: 'cancel' },
              {
                text: '刪除',
                style: 'destructive',
                onPress: () => onRemove(stopId),
              },
            ]);
          }}
          onMove={(stopId) => {
            setOpenSwipe(null);
            setMovePromptId(stopId);
          }}
        >
          <View style={styles.row}>
            <Text style={styles.placeName} numberOfLines={2}>
              {pendingPlaceLabel(item)}
            </Text>
            <Text style={styles.meta}>{item.dwellMinutes} 分</Text>
          </View>
        </StopSwipeToDelete>
      ))}

      <StopTransferDayModal
        visible={moving != null}
        mode="move"
        stopLabel={moving ? pendingPlaceLabel(moving) : ''}
        days={days}
        currentDayId={null}
        titleOverride="移到某一天"
        hintOverride="選擇要放入哪一天（會從備用地點移除）。"
        onClose={() => setMovePromptId(null)}
        onSelectDay={(dayId) => {
          if (!moving) return;
          onMoveToDay(moving.id, dayId);
          setMovePromptId(null);
        }}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    marginBottom: 12,
    gap: 6,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  badge: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeLabel: {
    color: '#fff',
    fontSize: fonts.body,
    fontWeight: '800',
  },
  title: {
    fontSize: fonts.body,
    fontWeight: '700',
    color: colors.ink,
  },
  row: {
    paddingHorizontal: 12,
    paddingVertical: 14,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  placeName: {
    flex: 1,
    fontSize: fonts.body,
    fontWeight: '600',
    color: colors.ink,
  },
  meta: {
    fontSize: fonts.caption,
    color: colors.muted,
  },
});
