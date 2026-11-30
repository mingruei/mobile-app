import { useCallback, useEffect, useRef, useState, type ElementRef } from 'react';
import { ActivityIndicator, Keyboard, Pressable, StyleSheet, View } from 'react-native';

import { usePlaceAutocomplete } from '../hooks/usePlaceAutocomplete';
import type { PlaceRef } from '../types/place';
import { colors, fonts } from '../theme';
import { Text, TextInput } from './typography';
import { FieldLabel } from './ui';

type PlaceTextInput = ElementRef<typeof TextInput>;

type PlaceQuickFill = {
  label: string;
  place: PlaceRef;
};

type PlaceSearchFieldProps = {
  label: string;
  placeholder: string;
  value: PlaceRef | null;
  onChange: (place: PlaceRef | null) => void;
  includedRegionCodes?: string[];
  /** One-tap fills such as「用住家」. */
  quickFills?: readonly PlaceQuickFill[];
};

export function PlaceSearchField({
  label,
  placeholder,
  value,
  onChange,
  includedRegionCodes,
  quickFills = [],
}: PlaceSearchFieldProps) {
  const {
    query,
    setQuery,
    suggestions,
    status,
    errorMessage,
    isConfigured,
    beginSession,
    clearSession,
    selectSuggestion,
  } = usePlaceAutocomplete(includedRegionCodes);
  const [isEditing, setIsEditing] = useState(value == null);
  const inputRef = useRef<PlaceTextInput>(null);

  useEffect(() => {
    if (value != null) {
      setQuery(value.label);
      setIsEditing(false);
      return;
    }
    // Parent cleared the selection (e.g. after「加入行程」) — reset for next search.
    // Skip while the user is mid-edit (focus clears value but keeps the query).
    if (!isEditing) {
      setQuery('');
      clearSession();
      setIsEditing(true);
    }
  }, [clearSession, isEditing, setQuery, value]);

  // Autocomplete errors (e.g. API_KEY_INVALID) must not leave the field focused —
  // an open keyboard + tall error text on DayScreen can steal header Back/Done taps.
  useEffect(() => {
    if (status !== 'error' || !errorMessage) return;
    inputRef.current?.blur();
    Keyboard.dismiss();
  }, [errorMessage, status]);

  const handleFocus = useCallback(() => {
    beginSession();
    if (value) {
      setIsEditing(true);
      setQuery(value.label);
      onChange(null);
    }
  }, [beginSession, onChange, setQuery, value]);

  const handleClear = useCallback(() => {
    onChange(null);
    setQuery('');
    clearSession();
    setIsEditing(true);
  }, [clearSession, onChange, setQuery]);

  const handleSelectSuggestion = useCallback(
    async (placeId: string) => {
      const suggestion = suggestions.find((item) => item.placeId === placeId);
      if (!suggestion) return;
      try {
        const selected = await selectSuggestion(suggestion);
        onChange(selected);
        setIsEditing(false);
      } catch {
        // Hook surfaces errorMessage.
      }
    },
    [onChange, selectSuggestion, suggestions],
  );

  const showSuggestions = isEditing && query.trim().length >= 2 && isConfigured;
  const isLoading = status === 'loading';

  return (
    <View style={styles.container}>
      <FieldLabel>{label}</FieldLabel>
      <View style={styles.inputRow}>
        <TextInput
          ref={inputRef}
          value={query}
          onChangeText={setQuery}
          onFocus={handleFocus}
          placeholder={placeholder}
          placeholderTextColor={colors.textMuted}
          style={styles.input}
          autoCorrect={false}
          autoCapitalize="none"
          returnKeyType="search"
          editable={isConfigured}
        />
        {isLoading ? (
          <ActivityIndicator size="small" color={colors.blue} style={styles.spinner} />
        ) : null}
        {value && !isEditing ? (
          <Pressable accessibilityRole="button" onPress={handleClear} style={styles.clearButton}>
            <Text style={styles.clearLabel}>清除</Text>
          </Pressable>
        ) : null}
      </View>

      {quickFills.length > 0 ? (
        <View style={styles.quickRow}>
          {quickFills.map((item) => (
            <Pressable
              key={`${item.label}:${item.place.placeId}`}
              accessibilityRole="button"
              onPress={() => {
                onChange(item.place);
                setQuery(item.place.label);
                setIsEditing(false);
                clearSession();
              }}
              style={styles.quickChip}
            >
              <Text style={styles.quickLabel}>{item.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {!isConfigured ? (
        <Text style={styles.hint}>尚未設定 Google API Key（請到設定自填，或啟用內建 Key）</Text>
      ) : null}
      {errorMessage ? (
        <Text style={styles.error} numberOfLines={2}>
          {errorMessage}
        </Text>
      ) : null}

      {showSuggestions && suggestions.length > 0 ? (
        <View style={styles.suggestions}>
          {suggestions.map((suggestion) => (
            <Pressable
              key={suggestion.placeId}
              accessibilityRole="button"
              onPress={() => void handleSelectSuggestion(suggestion.placeId)}
              style={styles.suggestionRow}
            >
              <Text style={styles.suggestionPrimary}>{suggestion.primaryText}</Text>
              {suggestion.secondaryText ? (
                <Text style={styles.suggestionSecondary}>{suggestion.secondaryText}</Text>
              ) : null}
            </Pressable>
          ))}
          <Text style={styles.attribution}>Powered by Google</Text>
        </View>
      ) : null}

      {showSuggestions && !isLoading && suggestions.length === 0 && status === 'ready' ? (
        <Text style={styles.hint}>找不到地點</Text>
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
  spinner: {
    marginRight: 4,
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
    fontSize: 13,
    fontWeight: '700',
    color: colors.textMuted,
  },
  quickRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  quickChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
    backgroundColor: colors.bg,
    borderWidth: 1,
    borderColor: colors.border,
  },
  quickLabel: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.blue,
  },
  hint: {
    fontSize: 13,
    color: colors.textMuted,
    lineHeight: 18,
  },
  error: {
    fontSize: 13,
    color: colors.red,
    lineHeight: 18,
  },
  suggestions: {
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.card,
    overflow: 'hidden',
  },
  suggestionRow: {
    paddingHorizontal: 14,
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    gap: 2,
  },
  suggestionPrimary: {
    fontSize: 15,
    fontWeight: '700',
    color: colors.text,
  },
  suggestionSecondary: {
    fontSize: 13,
    color: colors.textMuted,
    lineHeight: 18,
  },
  attribution: {
    paddingHorizontal: 14,
    paddingVertical: 10,
    fontSize: 12,
    color: colors.textMuted,
  },
});
