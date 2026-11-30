import { Modal, Pressable, ScrollView, StyleSheet } from 'react-native';

import type { TripDay } from '../types/trip';
import { colors, fonts } from '../theme';
import { formatDisplayDate } from '../utils/formatTime';
import { MAP_PENDING_COLOR } from '../utils/mapDayColors';
import type { StopTransferMode } from '../utils/transferStopBetweenDays';
import { AdaptiveModalFrame } from './AdaptiveModalFrame';
import { Text } from './typography';
import { SecondaryButton } from './ui';

type StopTransferDayModalProps = {
  visible: boolean;
  mode: StopTransferMode;
  stopLabel: string;
  days: readonly TripDay[];
  /** When null, all days are selectable (e.g. pending → day). */
  currentDayId: string | null;
  onClose: () => void;
  onSelectDay: (dayId: string) => void;
  /** When set, show 「？ 備用地點」 as a destination (day → pending). */
  onSelectPending?: () => void;
  /** Override modal title (e.g. 移到某一天). */
  titleOverride?: string;
  hintOverride?: string;
};

export function StopTransferDayModal({
  visible,
  mode,
  stopLabel,
  days,
  currentDayId,
  onClose,
  onSelectDay,
  onSelectPending,
  titleOverride,
  hintOverride,
}: StopTransferDayModalProps) {
  const title =
    titleOverride ?? (mode === 'move' ? '移動到其他日期' : '複製到其他日期');
  const targets =
    currentDayId == null
      ? [...days]
      : days.filter((day) => day.id !== currentDayId);
  const allowPending = onSelectPending != null;
  const hasTargets = targets.length > 0 || allowPending;

  return (
    <Modal
      visible={visible}
      animationType="slide"
      presentationStyle="pageSheet"
      onRequestClose={onClose}
    >
      <AdaptiveModalFrame>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.summary} numberOfLines={2}>
          {stopLabel}
        </Text>
        <Text style={styles.hint}>
          {hintOverride ??
            (mode === 'move'
              ? '選擇要移到哪一天或「？ 備用地點」（原日會移除）。'
              : '選擇要複製到哪一天或「？ 備用地點」（原日保留）。')}
        </Text>

        <ScrollView style={styles.list} contentContainerStyle={styles.listContent}>
          {!hasTargets ? (
            <Text style={styles.empty}>沒有其他日期可選。請先在行程中新增天數。</Text>
          ) : (
            <>
              {allowPending ? (
                <Pressable
                  accessibilityRole="button"
                  onPress={onSelectPending}
                  style={[styles.dayRow, styles.pendingRow]}
                >
                  <Text style={[styles.dayTitle, styles.pendingTitle]}>？ 備用地點</Text>
                  <Text style={styles.dayMeta}>尚未指定日期的景點清單</Text>
                </Pressable>
              ) : null}
              {targets.map((day, index) => {
                const dayNumber =
                  days.findIndex((item) => item.id === day.id) + 1 || index + 1;
                return (
                  <Pressable
                    key={day.id}
                    accessibilityRole="button"
                    onPress={() => onSelectDay(day.id)}
                    style={styles.dayRow}
                  >
                    <Text style={styles.dayTitle}>第 {dayNumber} 天</Text>
                    <Text style={styles.dayMeta}>{formatDisplayDate(day.date)}</Text>
                    <Text style={styles.dayMeta}>
                      {day.stops.length > 0 ? `${day.stops.length} 個景點` : '尚無景點'}
                    </Text>
                  </Pressable>
                );
              })}
            </>
          )}
        </ScrollView>

        <SecondaryButton label="取消" onPress={onClose} />
      </AdaptiveModalFrame>
    </Modal>
  );
}

const styles = StyleSheet.create({
  title: {
    fontSize: fonts.title,
    fontWeight: '700',
    color: colors.ink,
  },
  summary: {
    fontSize: fonts.section,
    fontWeight: '600',
    color: colors.ink,
  },
  hint: {
    fontSize: fonts.caption,
    color: colors.muted,
  },
  list: {
    flex: 1,
  },
  listContent: {
    gap: 10,
    paddingBottom: 12,
  },
  empty: {
    fontSize: fonts.body,
    color: colors.muted,
    paddingVertical: 24,
  },
  dayRow: {
    backgroundColor: colors.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 14,
    paddingVertical: 12,
    gap: 2,
  },
  pendingRow: {
    borderColor: MAP_PENDING_COLOR,
    backgroundColor: '#FFFBEB',
  },
  dayTitle: {
    fontSize: fonts.section,
    fontWeight: '700',
    color: colors.ink,
  },
  pendingTitle: {
    color: MAP_PENDING_COLOR,
  },
  dayMeta: {
    fontSize: fonts.caption,
    color: colors.muted,
  },
});
