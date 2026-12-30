import { useMemo, useState } from 'react';
import { Pressable, StyleSheet, View } from 'react-native';

import type { Trip } from '../types/trip';
import { colors, fonts } from '../theme';
import { formatDisplayDateTime, parseIsoDate } from '../utils/formatTime';
import {
  applyTripMergeChoices,
  defaultMergeChoices,
  type TripMergeDiffItem,
  type TripMergeSide,
} from '../utils/tripMergeDiff';
import {
  tripShareRemoteSourceLabel,
  type TripShareRemoteSource,
} from '../utils/tripShareSync';
import { Text } from './typography';
import { Card, Hint, PrimaryButton, Screen, SecondaryButton } from './ui';

function tripModifiedAtLabel(trip: Trip): string {
  const iso = trip.syncMeta?.updatedAt || trip.updatedAt;
  if (!parseIsoDate(iso)) return '未知';
  return formatDisplayDateTime(iso);
}

type TripMergeResolveScreenProps = {
  local: Trip;
  remote: Trip;
  diffs: TripMergeDiffItem[];
  mode: 'pull' | 'push';
  remoteSource?: TripShareRemoteSource;
  onCancel: () => void;
  onConfirm: (merged: Trip) => void;
};

export function TripMergeResolveScreen({
  local,
  remote,
  diffs,
  mode,
  remoteSource = 'unknown',
  onCancel,
  onConfirm,
}: TripMergeResolveScreenProps) {
  const preferred: TripMergeSide = mode === 'pull' ? 'remote' : 'local';
  const [choices, setChoices] = useState<Record<string, TripMergeSide>>(() =>
    defaultMergeChoices(diffs, preferred, { local, remote }),
  );

  const grouped = useMemo(() => {
    const map = new Map<string, TripMergeDiffItem[]>();
    for (const diff of diffs) {
      const list = map.get(diff.section) ?? [];
      list.push(diff);
      map.set(diff.section, list);
    }
    return [...map.entries()];
  }, [diffs]);

  const setSide = (id: string, side: TripMergeSide) => {
    setChoices((current) => ({ ...current, [id]: side }));
  };

  const handleConfirm = () => {
    const merged = applyTripMergeChoices(local, remote, choices, preferred);
    onConfirm(merged);
  };

  const remoteSideLabel = `雲端（${tripShareRemoteSourceLabel(remoteSource)}）`;
  const localModifiedAt = tripModifiedAtLabel(local);
  const remoteModifiedAt = tripModifiedAtLabel(remote);

  return (
    <Screen title="合併差異" onBack={onCancel}>
      <Card>
        <Text style={styles.title}>
          {mode === 'pull' ? '雲端有較新或不同的內容' : '本機與雲端內容不一致'}
        </Text>
        <Text style={styles.sourceLine}>雲端版本：{tripShareRemoteSourceLabel(remoteSource)}</Text>
        <View style={styles.timeBlock}>
          <Text style={styles.timeLine}>本機異動：{localModifiedAt}</Text>
          <Text style={styles.timeLine}>雲端異動：{remoteModifiedAt}</Text>
        </View>
        <Hint>
          共 {diffs.length} 處差異。請逐項選擇採用「本機」或「{remoteSideLabel}」。異動時間供參考（本機為裝置儲存時間；雲端為上傳內容的行程更新時間）。依各裝置匿名登入識別上傳來源（重裝 App
          會視為新裝置）。確認後會寫入本機
          {mode === 'push' ? '並上傳雲端' : ''}。
        </Hint>
        <View style={styles.bulkRow}>
          <SecondaryButton
            label="全部本機"
            onPress={() => setChoices(defaultMergeChoices(diffs, 'local'))}
          />
          <SecondaryButton
            label="全部雲端"
            onPress={() => setChoices(defaultMergeChoices(diffs, 'remote'))}
          />
        </View>
      </Card>

      {grouped.map(([section, items]) => (
        <Card key={section}>
          <Text style={styles.section}>{section}</Text>
          {items.map((diff) => {
            const side = choices[diff.id] ?? preferred;
            return (
              <View key={diff.id} style={styles.diffBlock}>
                <Text style={styles.label}>{diff.label}</Text>
                <View style={styles.compareRow}>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: side === 'local' }}
                    onPress={() => setSide(diff.id, 'local')}
                    style={[
                      styles.sideCard,
                      side === 'local' ? styles.sideCardSelected : null,
                    ]}
                  >
                    <Text style={styles.sideTitle}>本機</Text>
                    <Text style={styles.sideTime}>{localModifiedAt}</Text>
                    <Text style={styles.sideBody}>{diff.localSummary}</Text>
                  </Pressable>
                  <Pressable
                    accessibilityRole="button"
                    accessibilityState={{ selected: side === 'remote' }}
                    onPress={() => setSide(diff.id, 'remote')}
                    style={[
                      styles.sideCard,
                      side === 'remote' ? styles.sideCardSelected : null,
                    ]}
                  >
                    <Text style={styles.sideTitle}>{remoteSideLabel}</Text>
                    <Text style={styles.sideTime}>{remoteModifiedAt}</Text>
                    <Text style={styles.sideBody}>{diff.remoteSummary}</Text>
                  </Pressable>
                </View>
              </View>
            );
          })}
        </Card>
      ))}

      <PrimaryButton label="套用選擇" onPress={handleConfirm} />
      <SecondaryButton label="稍後再說" onPress={onCancel} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  title: {
    fontSize: fonts.section,
    fontWeight: '700',
    color: colors.ink,
  },
  sourceLine: {
    fontSize: fonts.caption,
    fontWeight: '700',
    color: colors.amber,
    marginTop: 4,
  },
  timeBlock: {
    marginTop: 8,
    gap: 2,
  },
  timeLine: {
    fontSize: fonts.caption,
    fontWeight: '600',
    color: colors.ink,
  },
  section: {
    fontSize: fonts.section,
    fontWeight: '700',
    color: colors.ink,
    marginBottom: 8,
  },
  bulkRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 8,
  },
  diffBlock: {
    marginTop: 12,
    gap: 6,
  },
  label: {
    fontSize: fonts.body,
    fontWeight: '700',
    color: colors.ink,
  },
  compareRow: {
    flexDirection: 'column',
    gap: 8,
  },
  sideCard: {
    borderWidth: 1,
    borderColor: colors.line,
    borderRadius: 10,
    padding: 10,
    backgroundColor: colors.surface,
    gap: 4,
  },
  sideCardSelected: {
    borderColor: colors.blue,
    borderWidth: 2,
    backgroundColor: '#E8F4FA',
  },
  sideTitle: {
    fontSize: fonts.caption,
    fontWeight: '700',
    color: colors.blue,
  },
  sideTime: {
    fontSize: fonts.caption,
    color: colors.textMuted,
  },
  sideBody: {
    fontSize: fonts.caption,
    color: colors.ink,
    lineHeight: Math.round(fonts.caption * 1.45),
  },
});
