import { useState } from 'react';
import { Alert, Pressable, StyleSheet, View } from 'react-native';

import type { Trip } from '../types/trip';
import { colors, fonts } from '../theme';
import { Text } from './typography';
import {
  Card,
  FieldInput,
  FieldLabel,
  Hint,
  PrimaryButton,
  Screen,
  SecondaryButton,
} from './ui';

type TripListScreenProps = {
  trips: readonly Trip[];
  selectedTripId: string | null;
  permissionGranted: boolean;
  onAdd: () => void;
  onOpen: (tripId: string) => void;
  onOpenSettings: () => void;
  onDownloadShare?: (checksum: string) => Promise<'added' | 'unchanged' | 'needs_resolve' | void>;
};

export function TripListScreen({
  trips,
  selectedTripId,
  permissionGranted,
  onAdd,
  onOpen,
  onOpenSettings,
  onDownloadShare,
}: TripListScreenProps) {
  const [checksumDraft, setChecksumDraft] = useState('');
  const [downloadBusy, setDownloadBusy] = useState(false);

  return (
    <Screen
      title="旅伴 Triplo"
      fillPane
      right={
        <Pressable accessibilityRole="button" onPress={onOpenSettings}>
          <Text style={styles.settings}>設定</Text>
        </Pressable>
      }
    >
      <PrimaryButton label="新增出國旅遊行程" onPress={onAdd} />
      {!permissionGranted ? (
        <Hint>尚未授權通知：航班出發提醒可能無法響起。可至系統設定開啟。</Hint>
      ) : null}

      {onDownloadShare ? (
        <Card>
          <Text style={styles.emptyTitle}>用分享連結／Checksum 下載</Text>
          <Hint>
            貼上對方傳來的 triplo:// 連結或 Checksum（上傳後 72 小時內有效）。
          </Hint>
          <FieldLabel>分享連結或 Checksum</FieldLabel>
          <FieldInput
            value={checksumDraft}
            onChangeText={setChecksumDraft}
            placeholder="triplo://share?c=… 或 64 位碼"
            autoCapitalize="none"
            autoCorrect={false}
          />
          <View style={styles.downloadRow}>
            <PrimaryButton
              label={downloadBusy ? '下載中…' : '下載並加入'}
              disabled={downloadBusy || !checksumDraft.trim()}
              onPress={() => {
                void (async () => {
                  setDownloadBusy(true);
                  try {
                    const status = await onDownloadShare(checksumDraft);
                    setChecksumDraft('');
                    if (status !== 'needs_resolve') {
                      Alert.alert('已下載', '行程已加入本機列表。');
                    }
                  } catch (error) {
                    const message = error instanceof Error ? error.message : '下載失敗';
                    Alert.alert('無法下載', message);
                  } finally {
                    setDownloadBusy(false);
                  }
                })();
              }}
            />
          </View>
        </Card>
      ) : null}

      {trips.length === 0 ? (
        <Card>
          <Text style={styles.emptyTitle}>還沒有行程</Text>
          <Hint>先建立一筆出國旅遊計劃：接送 → 機場 → 租車或大眾交通 → 每日行程。</Hint>
        </Card>
      ) : (
        trips.map((trip) => {
          const selected = trip.id === selectedTripId;
          return (
            <Pressable
              key={trip.id}
              accessibilityRole="button"
              accessibilityState={{ selected }}
              onPress={() => onOpen(trip.id)}
              style={[styles.tripCard, selected ? styles.tripCardSelected : null]}
            >
              <Text style={styles.tripTitle}>{trip.title}</Text>
              <Text style={styles.tripMeta}>
                {trip.startDate && trip.endDate
                  ? trip.startDate === trip.endDate
                    ? `${trip.startDate} · 1 天`
                    : `${trip.startDate}～${trip.endDate} · ${trip.days.length} 天`
                  : `${trip.days[0]?.date ?? '尚未設定日期'} · ${trip.days.length} 天`}
              </Text>
              {trip.flight.flightNumber ? (
                <Text style={styles.tripMeta}>航班 {trip.flight.flightNumber}</Text>
              ) : null}
            </Pressable>
          );
        })
      )}

      <SecondaryButton label="設定" onPress={onOpenSettings} />
    </Screen>
  );
}

const styles = StyleSheet.create({
  downloadRow: {
    marginTop: 8,
  },
  settings: {
    color: colors.blue,
    fontWeight: '700',
    fontSize: fonts.body,
  },
  emptyTitle: {
    fontSize: fonts.section,
    fontWeight: '700',
    color: colors.ink,
  },
  tripCard: {
    backgroundColor: colors.card,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
    gap: 4,
  },
  tripCardSelected: {
    borderColor: colors.blue,
    backgroundColor: colors.surface,
  },
  tripTitle: {
    fontSize: fonts.section,
    fontWeight: '700',
    color: colors.ink,
  },
  tripMeta: {
    fontSize: fonts.caption,
    color: colors.textMuted,
  },
});
