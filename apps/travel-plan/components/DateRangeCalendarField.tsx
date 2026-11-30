import { useMemo, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';

import { colors, fonts } from '../theme';
import {
  buildMonthCells,
  formatMonthTitle,
  isDateInRange,
  shiftMonth,
} from '../utils/calendarMonth';
import { formatDisplayDate } from '../utils/formatTime';
import { normalizeTripDateRange } from '../utils/tripDates';
import { Text } from './typography';
import { FieldLabel } from './ui';

type DateRangeCalendarFieldProps = {
  label?: string;
  startDate: string;
  endDate: string;
  onChange: (startDate: string, endDate: string) => void;
};

const WEEKDAYS = ['日', '一', '二', '三', '四', '五', '六'];

export function DateRangeCalendarField({
  label = '旅程起迄',
  startDate,
  endDate,
  onChange,
}: DateRangeCalendarFieldProps) {
  const [open, setOpen] = useState(false);
  const [monthAnchor, setMonthAnchor] = useState(startDate || endDate);
  const [draftStart, setDraftStart] = useState<string | null>(startDate);
  const [draftEnd, setDraftEnd] = useState<string | null>(endDate);
  const [pickingEnd, setPickingEnd] = useState(false);

  const cells = useMemo(() => buildMonthCells(monthAnchor), [monthAnchor]);
  const summary =
    startDate && endDate
      ? startDate === endDate
        ? formatDisplayDate(startDate)
        : `${formatDisplayDate(startDate)} ～ ${formatDisplayDate(endDate)}`
      : '點選用日曆設定起迄';

  const openPicker = () => {
    const range = normalizeTripDateRange(startDate, endDate);
    setDraftStart(range.startDate);
    setDraftEnd(range.endDate);
    setMonthAnchor(range.startDate);
    setPickingEnd(false);
    setOpen(true);
  };

  const closePicker = () => setOpen(false);

  const commit = () => {
    if (!draftStart) {
      closePicker();
      return;
    }
    const range = normalizeTripDateRange(draftStart, draftEnd ?? draftStart);
    onChange(range.startDate, range.endDate);
    closePicker();
  };

  const handleSelectDay = (date: string) => {
    if (!pickingEnd || !draftStart) {
      setDraftStart(date);
      setDraftEnd(date);
      setPickingEnd(true);
      return;
    }
    setDraftEnd(date);
    setPickingEnd(false);
  };

  const rangeStart = draftStart;
  const rangeEnd = draftEnd ?? draftStart;

  return (
    <View style={styles.wrap}>
      <FieldLabel>{label}</FieldLabel>
      <Pressable accessibilityRole="button" onPress={openPicker} style={styles.button}>
        <Text style={styles.value}>{summary}</Text>
        <Text style={styles.chevron}>日曆</Text>
      </Pressable>

      <Modal transparent animationType="slide" visible={open} onRequestClose={closePicker}>
        <Pressable style={styles.backdrop} onPress={closePicker} />
        <View style={styles.sheet}>
          <View style={styles.sheetHeader}>
            <Pressable onPress={closePicker}>
              <Text style={styles.sheetAction}>取消</Text>
            </Pressable>
            <Text style={styles.sheetTitle}>{label}</Text>
            <Pressable onPress={commit}>
              <Text style={[styles.sheetAction, styles.sheetDone]}>完成</Text>
            </Pressable>
          </View>

          <View style={styles.monthHeader}>
            <Pressable
              accessibilityRole="button"
              onPress={() => setMonthAnchor((prev) => shiftMonth(prev, -1))}
              style={styles.monthNav}
            >
              <Text style={styles.monthNavLabel}>‹</Text>
            </Pressable>
            <Text style={styles.monthTitle}>{formatMonthTitle(monthAnchor)}</Text>
            <Pressable
              accessibilityRole="button"
              onPress={() => setMonthAnchor((prev) => shiftMonth(prev, 1))}
              style={styles.monthNav}
            >
              <Text style={styles.monthNavLabel}>›</Text>
            </Pressable>
          </View>

          <View style={styles.weekRow}>
            {WEEKDAYS.map((day) => (
              <Text key={day} style={styles.weekday}>
                {day}
              </Text>
            ))}
          </View>

          <View style={styles.grid}>
            {cells.map((cell) => {
              const selectedStart = cell.date === rangeStart;
              const selectedEnd = cell.date === rangeEnd;
              const inRange = isDateInRange(cell.date, rangeStart, rangeEnd);
              const isEdge = selectedStart || selectedEnd;
              return (
                <Pressable
                  key={cell.date}
                  accessibilityRole="button"
                  onPress={() => handleSelectDay(cell.date)}
                  style={[
                    styles.cell,
                    inRange ? styles.cellInRange : null,
                    isEdge ? styles.cellEdge : null,
                    !cell.inMonth ? styles.cellOutside : null,
                  ]}
                >
                  <Text
                    style={[
                      styles.cellLabel,
                      !cell.inMonth ? styles.cellLabelOutside : null,
                      isEdge ? styles.cellLabelEdge : null,
                    ]}
                  >
                    {cell.day}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={styles.draftSummary}>
            {(() => {
              if (!rangeStart || !rangeEnd) return '請選擇日期';
              const from = rangeStart <= rangeEnd ? rangeStart : rangeEnd;
              const to = rangeStart <= rangeEnd ? rangeEnd : rangeStart;
              return from === to
                ? `已選：${formatDisplayDate(from)}（單日）`
                : `已選：${formatDisplayDate(from)} ～ ${formatDisplayDate(to)}`;
            })()}
          </Text>
          <Text style={styles.draftHint}>
            {pickingEnd ? '請再點結束日；若點同一天則為單日行程' : '可重新點選開始日'}
          </Text>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 8,
  },
  button: {
    minHeight: 44,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
    backgroundColor: colors.surface,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  value: {
    flex: 1,
    fontSize: fonts.body,
    color: colors.text,
    fontWeight: '600',
  },
  chevron: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.blue,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(16, 42, 67, 0.35)',
  },
  sheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingBottom: 28,
  },
  sheetHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
  },
  sheetTitle: {
    fontSize: fonts.body,
    fontWeight: '700',
    color: colors.ink,
  },
  sheetAction: {
    fontSize: fonts.body,
    color: colors.textMuted,
    fontWeight: '600',
    minWidth: 48,
  },
  sheetDone: {
    color: colors.blue,
    textAlign: 'right',
  },
  monthHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingTop: 12,
    paddingBottom: 4,
  },
  monthNav: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  monthNavLabel: {
    fontSize: fonts.title,
    lineHeight: 28,
    color: colors.blue,
    fontWeight: '600',
  },
  monthTitle: {
    fontSize: fonts.body,
    fontWeight: '700',
    color: colors.ink,
  },
  weekRow: {
    flexDirection: 'row',
    paddingHorizontal: 8,
    marginBottom: 4,
  },
  weekday: {
    flex: 1,
    textAlign: 'center',
    fontSize: fonts.caption,
    color: colors.textMuted,
    fontWeight: '700',
    paddingVertical: 6,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 8,
  },
  cell: {
    width: '14.2857%',
    aspectRatio: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cellInRange: {
    backgroundColor: '#D9EAF4',
  },
  cellEdge: {
    backgroundColor: colors.blue,
    borderRadius: 999,
  },
  cellOutside: {
    opacity: 0.45,
  },
  cellLabel: {
    fontSize: fonts.caption,
    fontWeight: '600',
    color: colors.ink,
  },
  cellLabelOutside: {
    color: colors.textMuted,
  },
  cellLabelEdge: {
    color: '#fff',
  },
  draftSummary: {
    marginTop: 12,
    paddingHorizontal: 16,
    fontSize: fonts.body,
    fontWeight: '700',
    color: colors.ink,
  },
  draftHint: {
    marginTop: 4,
    paddingHorizontal: 16,
    fontSize: fonts.caption,
    color: colors.textMuted,
    lineHeight: 18,
  },
});
