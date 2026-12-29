import { useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import type { PendingPlaceItem, TripDay } from '../types/trip';
import { colors, fonts } from '../theme';
import { MAP_PENDING_COLOR } from '../utils/mapDayColors';
import { pendingPlaceLabel } from '../utils/pendingPlaces';
import { StopSwipeToDelete } from './StopSwipeToDelete';
import { StopTransferDayModal } from './StopTransferDayModal';
import { Text } from './typography';
import { Hint, SecondaryButton } from './ui';

type PendingPlacesSectionProps = {
  pendingPlaces: readonly PendingPlaceItem[];
  days: readonly TripDay[];
  onRemove: (pendingId: string) => void;
  onMoveToDay: (pendingId: string, dayId: string, insertIndex?: number) => void;
  /** When set, insert into this day at a chosen stop position. */
  currentDayId?: string | null;
};

function insertSlotCount(day: TripDay | undefined): number {
  return (day?.stops.length ?? 0) + 1;
}

/**
 * Wishlist / 「？」備用地點.
 * Overview: swipe to delete or move onto a day.
 * Day editor: insert into the current day at a chosen position.
 */
export function PendingPlacesSection({
  pendingPlaces,
  days,
  onRemove,
  onMoveToDay,
  currentDayId = null,
}: PendingPlacesSectionProps) {
  const [openSwipeId, setOpenSwipeId] = useState<string | null>(null);
  const [movePromptId, setMovePromptId] = useState<string | null>(null);
  const [insertPromptId, setInsertPromptId] = useState<string | null>(null);

  if (pendingPlaces.length === 0) {
    return null;
  }

  const currentDay = currentDayId
    ? days.find((day) => day.id === currentDayId)
    : undefined;
  const insertingOnDay = currentDay != null;
  const moving = pendingPlaces.find((item) => item.id === movePromptId) ?? null;
  const slotCount = insertSlotCount(currentDay);

  const insertIntoCurrentDay = (pendingId: string, insertIndex: number) => {
    if (!currentDayId) return;
    onMoveToDay(pendingId, currentDayId, insertIndex);
    setInsertPromptId(null);
  };

  return (
    <View style={styles.wrap}>
      <View style={styles.headerRow}>
        <View style={[styles.badge, { backgroundColor: MAP_PENDING_COLOR }]}>
          <Text style={styles.badgeLabel}>？</Text>
        </View>
        <Text style={styles.title}>備用地點（{pendingPlaces.length}）</Text>
      </View>
      <Hint>
        {insertingOnDay
          ? '可插入當天指定位置。左滑可移動或刪除。'
          : '左滑可移動或刪除。確認前不會算入每日路段。'}
      </Hint>

      {pendingPlaces.map((item) => {
        const pickingInsert = insertPromptId === item.id;
        return (
          <View key={item.id} style={styles.itemBlock}>
            <StopSwipeToDelete
              stopId={item.id}
              isOpen={openSwipeId === item.id}
              showCopy={false}
              onOpen={setOpenSwipeId}
              onClose={(stopId) => {
                setOpenSwipeId((current) => (current === stopId ? null : current));
              }}
              onDelete={(stopId) => {
                setOpenSwipeId(null);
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
                setOpenSwipeId(null);
                setMovePromptId(stopId);
              }}
            >
              <View style={styles.row}>
                <View style={styles.placeText}>
                  <Text style={styles.placeName} numberOfLines={2}>
                    {pendingPlaceLabel(item)}
                  </Text>
                  <Text style={styles.meta}>{item.dwellMinutes} 分</Text>
                </View>
                {insertingOnDay ? (
                  <SecondaryButton
                    label={pickingInsert ? '收合' : '插入當天'}
                    onPress={() => {
                      if (slotCount <= 1) {
                        insertIntoCurrentDay(item.id, 0);
                        return;
                      }
                      setInsertPromptId(pickingInsert ? null : item.id);
                    }}
                  />
                ) : null}
              </View>
            </StopSwipeToDelete>
            {insertingOnDay && pickingInsert ? (
              <View style={styles.picker}>
                <Text style={styles.pickerHint}>插入當天第幾位</Text>
                <View style={styles.chipRow}>
                  {Array.from({ length: slotCount }, (_, index) => (
                    <Pressable
                      key={index}
                      accessibilityRole="button"
                      accessibilityLabel={`插入當天第 ${index + 1} 位`}
                      onPress={() => insertIntoCurrentDay(item.id, index)}
                      style={styles.chip}
                    >
                      <Text style={styles.chipLabel}>{index + 1}</Text>
                    </Pressable>
                  ))}
                </View>
                <Hint>
                  {currentDay && currentDay.stops.length > 0
                    ? `第 1 位＝當天第一站之前；第 ${slotCount} 位＝當天最後。`
                    : '當天尚無景點，會成為第一站。'}
                </Hint>
              </View>
            ) : null}
          </View>
        );
      })}

      <StopTransferDayModal
        visible={moving != null}
        mode="move"
        stopLabel={moving ? pendingPlaceLabel(moving) : ''}
        days={days}
        currentDayId={null}
        titleOverride="移到某一天"
        hintOverride="選擇要放入哪一天（會從備用地點移除，並加在該日最後）。"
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
  itemBlock: {
    gap: 8,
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
  placeText: {
    flex: 1,
    gap: 4,
  },
  placeName: {
    fontSize: fonts.body,
    fontWeight: '600',
    color: colors.ink,
  },
  meta: {
    fontSize: fonts.caption,
    color: colors.muted,
  },
  picker: {
    width: '100%',
    gap: 8,
    paddingVertical: 8,
    paddingHorizontal: 8,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.line,
    backgroundColor: colors.card,
  },
  pickerHint: {
    fontSize: fonts.caption,
    color: colors.muted,
    fontWeight: '600',
  },
  chipRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    minWidth: 40,
    minHeight: 40,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  chipLabel: {
    color: colors.ink,
    fontSize: fonts.body,
    fontWeight: '800',
  },
});
