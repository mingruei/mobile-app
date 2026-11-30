import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native';

import { REGIONS, type RegionId } from '../constants/regions';
import { colors } from '../constants/theme';
import { useI18n } from '../i18n';
import type { ProgressFilter } from '../types/route';

type Option = { value: string | null; label: string };

type BrowseFiltersProps = {
  progressFilter: ProgressFilter;
  regionId: RegionId | null;
  prefecture: string | null;
  nameQuery: string;
  prefectureOptions: readonly Option[];
  resultCount: number;
  onProgressFilterChange: (value: ProgressFilter) => void;
  onRegionChange: (value: RegionId | null) => void;
  onPrefectureChange: (value: string | null) => void;
  onNameQueryChange: (value: string) => void;
};

function Chip({
  label,
  selected,
  onPress,
}: {
  label: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={[styles.chip, selected && styles.chipSelected]}
    >
      <Text style={[styles.chipLabel, selected && styles.chipLabelSelected]}>{label}</Text>
    </Pressable>
  );
}

export function BrowseFilters({
  progressFilter,
  regionId,
  prefecture,
  nameQuery,
  prefectureOptions,
  resultCount,
  onProgressFilterChange,
  onRegionChange,
  onPrefectureChange,
  onNameQueryChange,
}: BrowseFiltersProps) {
  const { t, getRegionLabel } = useI18n();

  return (
    <View style={styles.container}>
      <TextInput
        value={nameQuery}
        onChangeText={onNameQueryChange}
        placeholder={t('filter.searchPlaceholder')}
        placeholderTextColor={colors.textMuted}
        style={styles.search}
        autoCorrect={false}
        autoCapitalize="none"
        clearButtonMode="while-editing"
      />

      <Text style={styles.label}>{t('filter.progress')}</Text>
      <View style={styles.row}>
        <Chip
          label={t('common.all')}
          selected={progressFilter === 'all'}
          onPress={() => onProgressFilterChange('all')}
        />
        <Chip
          label={t('filter.hasKokudoSticker')}
          selected={progressFilter === 'has-kokudo-sticker'}
          onPress={() => onProgressFilterChange('has-kokudo-sticker')}
        />
        <Chip
          label={t('filter.noKokudoSticker')}
          selected={progressFilter === 'no-kokudo-sticker'}
          onPress={() => onProgressFilterChange('no-kokudo-sticker')}
        />
      </View>

      <Text style={styles.label}>{t('filter.region')}</Text>
      <View style={styles.row}>
        <Chip label={t('common.all')} selected={regionId == null} onPress={() => onRegionChange(null)} />
        {REGIONS.map((region) => (
          <Chip
            key={region.id}
            label={getRegionLabel(region.id)}
            selected={regionId === region.id}
            onPress={() => {
              onRegionChange(region.id);
              onPrefectureChange(null);
            }}
          />
        ))}
      </View>

      {prefectureOptions.length > 1 ? (
        <>
          <Text style={styles.label}>{t('filter.prefecture')}</Text>
          <View style={styles.row}>
            {prefectureOptions.map((option) => (
              <Chip
                key={String(option.value)}
                label={option.label}
                selected={prefecture === option.value}
                onPress={() => onPrefectureChange(option.value)}
              />
            ))}
          </View>
        </>
      ) : null}

      <Text style={styles.count}>{resultCount}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: 10,
    paddingBottom: 12,
  },
  search: {
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: colors.surface,
    color: colors.text,
  },
  label: {
    fontSize: 13,
    fontWeight: '700',
    color: colors.textMuted,
  },
  row: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: colors.border,
    backgroundColor: colors.surface,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  chipSelected: {
    borderColor: colors.original,
    backgroundColor: colors.originalLight,
  },
  chipLabel: {
    fontSize: 12,
    color: colors.text,
  },
  chipLabelSelected: {
    color: colors.original,
    fontWeight: '700',
  },
  count: {
    fontSize: 12,
    color: colors.textMuted,
  },
});
