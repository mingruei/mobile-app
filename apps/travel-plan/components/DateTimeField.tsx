import DateTimePicker, {
  type DateTimePickerEvent,
} from '@react-native-community/datetimepicker';
import { useMemo, useState } from 'react';
import { Modal, Platform, Pressable, StyleSheet, View } from 'react-native';

import { colors, fonts } from '../theme';
import {
  formatDisplayDate,
  formatDisplayDateTime,
  formatDisplayDateTimeInZone,
  formatDisplayTime,
  formatHm,
  parseDateOnlyString,
  parseIsoDate,
  parseTimeHm,
  toDateOnlyString,
  toIsoFromDate,
} from '../utils/formatTime';
import { Text } from './typography';
import { FieldLabel } from './ui';

type DateTimeFieldProps =
  | {
      label: string;
      mode: 'datetime';
      value: string | null;
      onChange: (iso: string | null) => void;
      clearable?: boolean;
      /** When set, show wall clock in this IANA zone (airport local) with a zone marker. */
      timeZone?: string | null;
      timeZoneLabel?: string | null;
    }
  | {
      label: string;
      mode: 'date';
      value: string;
      onChange: (dateOnly: string) => void;
      clearable?: boolean;
    }
  | {
      label: string;
      mode: 'time';
      value: string | null;
      onChange: (timeHm: string | null) => void;
      clearable?: boolean;
    };

function resolveInitialDate(props: DateTimeFieldProps): Date {
  if (props.mode === 'datetime') {
    return parseIsoDate(props.value) ?? new Date();
  }
  if (props.mode === 'date') {
    return parseDateOnlyString(props.value) ?? new Date();
  }
  return parseTimeHm(props.value) ?? new Date();
}

function displayValue(props: DateTimeFieldProps): string {
  if (props.mode === 'datetime') {
    if (props.timeZone) {
      return formatDisplayDateTimeInZone(props.value, props.timeZone, props.timeZoneLabel);
    }
    return formatDisplayDateTime(props.value);
  }
  if (props.mode === 'date') {
    return formatDisplayDate(props.value);
  }
  return formatDisplayTime(props.value);
}

function hasValue(props: DateTimeFieldProps): boolean {
  if (props.mode === 'datetime') {
    return Boolean(props.value);
  }
  if (props.mode === 'date') {
    return /^\d{4}-\d{2}-\d{2}$/.test(props.value);
  }
  return Boolean(props.value && /^\d{2}:\d{2}$/.test(props.value));
}

export function DateTimeField(props: DateTimeFieldProps) {
  const { label, mode, clearable = true } = props;
  const [open, setOpen] = useState(false);
  const [androidStep, setAndroidStep] = useState<'date' | 'time' | null>(null);
  const [draft, setDraft] = useState<Date>(() => resolveInitialDate(props));

  const pickerMode = useMemo(() => {
    if (mode === 'datetime') {
      return androidStep === 'time' ? 'time' : androidStep === 'date' ? 'date' : 'datetime';
    }
    return mode;
  }, [androidStep, mode]);

  const openPicker = () => {
    setDraft(resolveInitialDate(props));
    if (Platform.OS === 'android' && mode === 'datetime') {
      setAndroidStep('date');
      setOpen(true);
      return;
    }
    setAndroidStep(null);
    setOpen(true);
  };

  const closePicker = () => {
    setOpen(false);
    setAndroidStep(null);
  };

  const commit = (next: Date) => {
    if (props.mode === 'datetime') {
      props.onChange(toIsoFromDate(next));
    } else if (props.mode === 'date') {
      props.onChange(toDateOnlyString(next));
    } else {
      props.onChange(formatHm(next));
    }
  };

  const handleChange = (event: DateTimePickerEvent, selected?: Date) => {
    if (event.type === 'dismissed') {
      closePicker();
      return;
    }
    if (!selected) {
      closePicker();
      return;
    }

    if (Platform.OS === 'android' && mode === 'datetime' && androidStep === 'date') {
      const merged = new Date(selected);
      merged.setHours(draft.getHours(), draft.getMinutes(), 0, 0);
      setDraft(merged);
      setAndroidStep('time');
      return;
    }

    if (Platform.OS === 'android') {
      commit(selected);
      closePicker();
      return;
    }

    setDraft(selected);
  };

  const handleClear = () => {
    if (props.mode === 'datetime') {
      props.onChange(null);
    } else if (props.mode === 'time') {
      props.onChange(null);
    }
    // date mode keeps a required day string; clearing falls back to today
    if (props.mode === 'date') {
      props.onChange(toDateOnlyString(new Date()));
    }
  };

  return (
    <View style={styles.wrap}>
      <FieldLabel>{label}</FieldLabel>
      <View style={styles.row}>
        <Pressable
          accessibilityRole="button"
          onPress={openPicker}
          style={[styles.button, hasValue(props) ? null : styles.buttonEmpty]}
        >
          <Text style={[styles.value, hasValue(props) ? null : styles.valueEmpty]}>
            {displayValue(props)}
          </Text>
        </Pressable>
        {clearable && hasValue(props) && mode !== 'date' ? (
          <Pressable accessibilityRole="button" onPress={handleClear} style={styles.clear}>
            <Text style={styles.clearLabel}>清除</Text>
          </Pressable>
        ) : null}
      </View>

      {open && Platform.OS === 'android' ? (
        <DateTimePicker
          value={draft}
          mode={pickerMode}
          display="default"
          onChange={handleChange}
          locale="zh-TW"
        />
      ) : null}

      {open && Platform.OS === 'ios' ? (
        <Modal transparent animationType="slide" visible onRequestClose={closePicker}>
          <Pressable style={styles.backdrop} onPress={closePicker} />
          <View style={styles.sheet}>
            <View style={styles.sheetHeader}>
              <Pressable onPress={closePicker}>
                <Text style={styles.sheetAction}>取消</Text>
              </Pressable>
              <Text style={styles.sheetTitle}>{label}</Text>
              <Pressable
                onPress={() => {
                  commit(draft);
                  closePicker();
                }}
              >
                <Text style={[styles.sheetAction, styles.sheetDone]}>完成</Text>
              </Pressable>
            </View>
            <DateTimePicker
              value={draft}
              mode={mode === 'datetime' ? 'datetime' : mode}
              display="inline"
              onChange={handleChange}
              locale="zh-TW"
              style={styles.iosPicker}
            />
          </View>
        </Modal>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    gap: 8,
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  button: {
    flex: 1,
    minHeight: 44,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 12,
    backgroundColor: colors.surface,
    justifyContent: 'center',
  },
  buttonEmpty: {
    borderStyle: 'dashed',
  },
  value: {
    fontSize: fonts.body,
    color: colors.text,
    fontWeight: '600',
  },
  valueEmpty: {
    color: colors.textMuted,
    fontWeight: '500',
  },
  clear: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.bg,
  },
  clearLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textMuted,
  },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(16, 42, 67, 0.35)',
  },
  sheet: {
    backgroundColor: colors.card,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    paddingBottom: 24,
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
  iosPicker: {
    alignSelf: 'center',
  },
});
