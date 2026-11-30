import { useEffect, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import { colors, fonts } from '../theme';
import { Text } from './typography';

type StopReorderButtonsProps = {
  /** 0-based index of this stop in day.stops. */
  currentIndex: number;
  stopCount: number;
  /** Move this stop to the given 0-based index. */
  onMoveToIndex: (toIndex: number) => void;
  /** When false, collapse the position picker (e.g. another stop opened). */
  expanded?: boolean;
  onExpandedChange?: (expanded: boolean) => void;
  accentColor?: string;
};

/** Compact 「序 N」 toggle — keep in the stop header. */
export function StopReorderToggle({
  currentIndex,
  stopCount,
  expanded: expandedProp,
  onExpandedChange,
  accentColor = colors.blue,
}: Omit<StopReorderButtonsProps, 'onMoveToIndex'>) {
  const [internalOpen, setInternalOpen] = useState(false);
  const controlled = expandedProp !== undefined;
  const open = controlled ? Boolean(expandedProp) : internalOpen;

  const setOpen = (next: boolean) => {
    if (!controlled) setInternalOpen(next);
    onExpandedChange?.(next);
  };

  useEffect(() => {
    if (stopCount < 2 && open) setOpen(false);
  }, [stopCount, open]);

  if (stopCount < 2) return null;

  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`調整順序，目前第 ${currentIndex + 1} 位`}
      accessibilityState={{ expanded: open }}
      onPress={() => setOpen(!open)}
      style={[
        styles.toggle,
        open ? { borderColor: accentColor, backgroundColor: colors.surface } : null,
      ]}
    >
      <Text style={[styles.toggleLabel, open ? { color: accentColor } : null]}>
        {open ? '收合' : `序 ${currentIndex + 1}`}
      </Text>
    </Pressable>
  );
}

/** Full-width position chips — render below the header inside the stop body. */
export function StopReorderPositionPicker({
  currentIndex,
  stopCount,
  onMoveToIndex,
  onClose,
  accentColor = colors.blue,
}: {
  currentIndex: number;
  stopCount: number;
  onMoveToIndex: (toIndex: number) => void;
  onClose?: () => void;
  accentColor?: string;
}) {
  if (stopCount < 2) return null;

  return (
    <View style={styles.picker}>
      <Text style={styles.pickerHint}>移到第幾位</Text>
      <View style={styles.chipRow}>
        {Array.from({ length: stopCount }, (_, index) => {
          const active = index === currentIndex;
          return (
            <Pressable
              key={index}
              accessibilityRole="button"
              accessibilityLabel={`移到第 ${index + 1} 位`}
              accessibilityState={{ selected: active, disabled: active }}
              disabled={active}
              onPress={() => {
                onMoveToIndex(index);
                onClose?.();
              }}
              style={[
                styles.chip,
                active
                  ? { borderColor: accentColor, backgroundColor: colors.surface }
                  : null,
              ]}
            >
              <Text
                style={[styles.chipLabel, active ? { color: accentColor } : null]}
              >
                {index + 1}
              </Text>
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

/** @deprecated Prefer StopReorderToggle + StopReorderPositionPicker for layout. */
export function StopReorderButtons({
  currentIndex,
  stopCount,
  onMoveToIndex,
  expanded,
  onExpandedChange,
  accentColor = colors.blue,
}: StopReorderButtonsProps) {
  return (
    <View style={styles.legacyWrap}>
      <StopReorderToggle
        currentIndex={currentIndex}
        stopCount={stopCount}
        expanded={expanded}
        onExpandedChange={onExpandedChange}
        accentColor={accentColor}
      />
      {expanded ? (
        <StopReorderPositionPicker
          currentIndex={currentIndex}
          stopCount={stopCount}
          onMoveToIndex={onMoveToIndex}
          onClose={() => onExpandedChange?.(false)}
          accentColor={accentColor}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  legacyWrap: {
    gap: 8,
    width: '100%',
  },
  toggle: {
    minWidth: 52,
    minHeight: 32,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: colors.blue,
    backgroundColor: colors.card,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 10,
  },
  toggleLabel: {
    color: colors.blue,
    fontSize: fonts.caption,
    fontWeight: '800',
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
