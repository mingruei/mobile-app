import { useEffect, useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { PlaceRef } from '../types/place';
import { colors, fonts } from '../theme';
import {
  filterTripShoppingPlaceOptions,
  type TripShoppingPlaceOption,
} from '../utils/shoppingList';
import { Text, TextInput } from './typography';
import { FieldLabel, Hint } from './ui';

type TripItineraryPlaceFieldProps = {
  label: string;
  placeholder: string;
  value: PlaceRef | null;
  onChange: (place: PlaceRef | null) => void;
  options: readonly TripShoppingPlaceOption[];
};

/**
 * Pick a place/area already on the trip itinerary (no Google Places search).
 */
export function TripItineraryPlaceField({
  label,
  placeholder,
  value,
  onChange,
  options,
}: TripItineraryPlaceFieldProps) {
  const [query, setQuery] = useState(value?.label ?? '');
  const [editing, setEditing] = useState(value == null);

  useEffect(() => {
    if (value != null) {
      setQuery(value.label);
      setEditing(false);
      return;
    }
    if (!editing) {
      setQuery('');
      setEditing(true);
    }
  }, [editing, value]);

  const filtered = useMemo(
    () => filterTripShoppingPlaceOptions(options, editing ? query : ''),
    [editing, options, query],
  );

  const handleClear = () => {
    onChange(null);
    setQuery('');
    setEditing(true);
  };

  const handleFocus = () => {
    if (value) {
      setEditing(true);
      setQuery('');
      onChange(null);
    } else {
      setEditing(true);
    }
  };

  return (
    <View style={styles.container}>
      <FieldLabel>{label}</FieldLabel>
      <View style={styles.inputRow}>
        <TextInput
          value={editing ? query : value?.label ?? ''}
          onChangeText={setQuery}
          onFocus={handleFocus}
          placeholder={placeholder}
          placeholderTextColor={colors.textMuted}
          style={styles.input}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
        />
        {value && !editing ? (
          <Pressable accessibilityRole="button" onPress={handleClear} style={styles.clearButton}>
            <Text style={styles.clearLabel}>清除</Text>
          </Pressable>
        ) : null}
      </View>

      {options.length === 0 ? (
        <Hint>行程尚無景點或區域時段，請先在每日行程加入後再選。</Hint>
      ) : editing ? (
        <View style={styles.results}>
          {filtered.length === 0 ? (
            <Text style={styles.empty}>沒有符合「{query.trim() || '…'}」的行程地點</Text>
          ) : (
            filtered.map((option, index) => (
              <Pressable
                key={`${option.label}:${option.place.placeId}`}
                accessibilityRole="button"
                onPress={() => {
                  onChange(option.place);
                  setQuery(option.place.label);
                  setEditing(false);
                }}
                style={[styles.resultRow, index > 0 ? styles.resultRowBorder : null]}
              >
                <Text style={styles.resultLabel}>{option.label}</Text>
              </Pressable>
            ))
          )}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 8,
  },
  inputRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  input: {
    flex: 1,
    minHeight: 44,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    fontSize: fonts.body,
    color: colors.text,
  },
  clearButton: {
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  clearLabel: {
    fontSize: fonts.caption,
    fontWeight: '700',
    color: colors.muted,
  },
  results: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 10,
    backgroundColor: colors.surface,
    overflow: 'hidden',
  },
  resultRow: {
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  resultRowBorder: {
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: colors.line,
  },
  resultLabel: {
    fontSize: fonts.body,
    color: colors.ink,
  },
  empty: {
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: fonts.caption,
    color: colors.textMuted,
  },
});
