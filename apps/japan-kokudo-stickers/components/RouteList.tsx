import type { ReactElement } from 'react';
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native';

import { colors } from '../constants/theme';
import { useRouteProgress } from '../hooks/useRouteProgress';
import { useI18n } from '../i18n';
import type { HighwayRoute } from '../types/route';
import { getRouteEndpointLabels, getRouteViaLabels } from '../utils/routePlaceLabels';

type RouteListProps = {
  routes: readonly HighwayRoute[];
  onSelectRoute: (route: HighwayRoute) => void;
  ListHeaderComponent?: ReactElement | null;
};

function RouteListItem({
  route,
  onPress,
}: {
  route: HighwayRoute;
  onPress: () => void;
}) {
  const { t, getPrefectureLabel } = useI18n();
  const { getProgress } = useRouteProgress();
  const progress = getProgress(route.id);
  const endpoints = getRouteEndpointLabels(route);
  const viaLabels = getRouteViaLabels(route, getPrefectureLabel);
  const location =
    route.supportsHokkaidoKokudoSticker && endpoints.from && endpoints.to
      ? `${endpoints.from} → ${endpoints.to}`
      : viaLabels.length > 0
        ? viaLabels.join('・')
        : route.supportsHokkaidoKokudoSticker
          ? t('route.municipalitiesUnknown')
          : t('route.prefecturesUnknown');

  return (
    <Pressable
      accessibilityRole="button"
      onPress={onPress}
      style={[styles.item, progress.kokudoSticker && styles.itemCollected]}
    >
      <Text style={styles.itemTitle}>{route.nameZh ?? route.nameJa}</Text>
      <Text style={styles.itemLocation}>{location}</Text>
      <View style={styles.progressRow}>
        {progress.kokudoSticker ? <Text style={styles.tag}>{t('route.kokudoSticker')}</Text> : null}
        {progress.otherRoadSign ? <Text style={styles.tag}>{t('route.otherRoadSign')}</Text> : null}
        {progress.hokkaidoKokudoSticker ? (
          <Text style={styles.tag}>{t('route.hokkaidoKokudoSticker')}</Text>
        ) : null}
      </View>
    </Pressable>
  );
}

export function RouteList({ routes, onSelectRoute, ListHeaderComponent }: RouteListProps) {
  const { progressMap } = useRouteProgress();

  return (
    <FlatList
      style={styles.list}
      data={routes}
      extraData={progressMap}
      keyExtractor={(route) => String(route.id)}
      ListHeaderComponent={ListHeaderComponent ?? undefined}
      contentContainerStyle={styles.listContent}
      renderItem={({ item }) => (
        <RouteListItem route={item} onPress={() => onSelectRoute(item)} />
      )}
    />
  );
}

const styles = StyleSheet.create({
  list: { flex: 1 },
  listContent: { padding: 16, paddingBottom: 40, gap: 10 },
  item: {
    backgroundColor: colors.surface,
    borderRadius: 14,
    padding: 14,
    borderWidth: 1,
    borderColor: colors.border,
  },
  itemCollected: {
    borderColor: colors.original,
    backgroundColor: colors.originalLight,
  },
  itemTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.text,
  },
  itemLocation: {
    marginTop: 4,
    fontSize: 13,
    color: colors.textMuted,
  },
  progressRow: {
    marginTop: 8,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  tag: {
    fontSize: 11,
    color: colors.original,
    backgroundColor: colors.surface,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    overflow: 'hidden',
  },
});
