import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';
import { colors, fonts } from '../theme';
import {
  historyEntrySummary,
  type TransferHistoryEntry,
} from '../utils/transferHistory';

type Props = {
  entries: TransferHistoryEntry[];
  onBack: () => void;
};

export function HistoryScreen({ entries, onBack }: Props) {
  return (
    <View style={styles.root}>
      <View style={styles.header}>
        <Pressable accessibilityRole="button" onPress={onBack} hitSlop={12}>
          <Text style={styles.back} maxFontSizeMultiplier={1.2}>
            返回
          </Text>
        </Pressable>
        <Text style={styles.title} maxFontSizeMultiplier={1.2}>
          下載與傳輸歷程
        </Text>
      </View>
      <FlatList
        data={entries}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.list}
        ListEmptyComponent={
          <Text style={styles.empty} maxFontSizeMultiplier={1.2}>
            還沒有紀錄。手機下載或傳到手表時會寫在這裡，方便對照開始／結束時間與是否成功。
          </Text>
        }
        renderItem={({ item }) => (
          <View style={styles.row}>
            <Text style={styles.episode} maxFontSizeMultiplier={1.2}>
              {item.episodeTitle}
            </Text>
            {item.showTitle ? (
              <Text style={styles.show} maxFontSizeMultiplier={1.2}>
                {item.showTitle}
              </Text>
            ) : null}
            <Text style={styles.summary} maxFontSizeMultiplier={1.2}>
              {historyEntrySummary(item)}
            </Text>
          </View>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 20,
    paddingTop: 12,
    paddingBottom: 8,
    gap: 8,
  },
  back: {
    fontSize: fonts.body,
    color: colors.accent,
    fontWeight: '700',
  },
  title: {
    fontSize: fonts.title,
    fontWeight: '700',
    color: colors.ink,
  },
  list: {
    paddingHorizontal: 20,
    paddingBottom: 32,
    gap: 10,
  },
  empty: {
    fontSize: fonts.body,
    lineHeight: 24,
    color: colors.muted,
    paddingTop: 8,
  },
  row: {
    backgroundColor: colors.card,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: colors.line,
    padding: 12,
    gap: 4,
  },
  episode: {
    fontSize: fonts.body,
    fontWeight: '700',
    color: colors.ink,
  },
  show: {
    fontSize: fonts.meta,
    color: colors.muted,
  },
  summary: {
    fontSize: fonts.meta,
    lineHeight: 18,
    color: colors.ink,
  },
});
