import { useCallback, useMemo } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from 'react-native';

import { CheckOption } from './CheckOption';
import { RouteCollectibleUploadSection } from './RouteCollectibleUploadSection';
import { RouteMap } from './RouteMap';
import { colors } from '../constants/theme';
import { useAdaptiveLayout } from '../hooks/useAdaptiveLayout';
import { useRouteProgress } from '../hooks/useRouteProgress';
import { useI18n } from '../i18n';
import type { HighwayRoute } from '../types/route';
import type { CollectibleKind } from '../types/routeCollectible';
import type { CollectibleUploadSource } from '../utils/routeCollectibleUpload';
import { getRouteEndpointLabels, getRouteViaLabels } from '../utils/routePlaceLabels';

type RouteDetailScreenProps = {
  route: HighwayRoute;
  onBack: () => void;
  onRequestUpload: (kind: CollectibleKind) => void;
  onRegisterUpload: (
    routeId: number,
    kind: CollectibleKind,
    uploadFromSource: (source: CollectibleUploadSource) => Promise<void>,
  ) => void;
};

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <View style={styles.section}>
      <Text style={styles.sectionTitle}>{title}</Text>
      {children}
    </View>
  );
}

export function RouteDetailScreen({
  route,
  onBack,
  onRequestUpload,
  onRegisterUpload,
}: RouteDetailScreenProps) {
  const { t, getPrefectureLabel } = useI18n();
  const { getProgress, toggleProgress } = useRouteProgress();
  const progress = getProgress(route.id);
  const { isWideLayout, readableContentMaxWidth } = useAdaptiveLayout();
  const { height, width } = useWindowDimensions();
  // Side-by-side map + details when the detail pane itself is wide enough (Duo / iPad).
  const useSplitDetail = isWideLayout && width >= 900;
  const mapHeight = useSplitDetail
    ? undefined
    : Math.max(200, Math.round(height * (isWideLayout ? 0.28 : 0.42)));
  const routes = useMemo(() => [route], [route]);

  const registerUpload = useCallback(
    (kind: CollectibleKind, uploadFromSource: (source: CollectibleUploadSource) => Promise<void>) => {
      onRegisterUpload(route.id, kind, uploadFromSource);
    },
    [route.id, onRegisterUpload],
  );

  const endpoints = getRouteEndpointLabels(route);
  const viaLabels = getRouteViaLabels(route, getPrefectureLabel);
  const viaTitle = route.supportsHokkaidoKokudoSticker
    ? t('route.viaMunicipalities')
    : t('route.viaPrefectures');
  const viaText =
    viaLabels.length > 0
      ? viaLabels.join('・')
      : route.supportsHokkaidoKokudoSticker
        ? t('route.municipalitiesUnknown')
        : t('route.prefecturesUnknown');
  const hasEndpoints = Boolean(endpoints.from || endpoints.to);

  const details = (
    <ScrollView
      style={styles.scroll}
      contentContainerStyle={[
        styles.content,
        isWideLayout &&
          !useSplitDetail && {
            maxWidth: readableContentMaxWidth,
            alignSelf: 'center',
            width: '100%',
          },
      ]}
      showsVerticalScrollIndicator={false}
    >
      <Text style={styles.name}>{route.nameZh ?? route.nameJa}</Text>
      <Text style={styles.subtitle}>{route.nameJa}</Text>

      <View style={styles.metaBlock}>
        {hasEndpoints ? (
          <>
            <Text style={styles.metaLine}>
              <Text style={styles.metaLabel}>{t('route.start')}：</Text>
              {endpoints.from ?? t('route.endpointsUnknown')}
            </Text>
            <Text style={styles.metaLine}>
              <Text style={styles.metaLabel}>{t('route.end')}：</Text>
              {endpoints.to ?? t('route.endpointsUnknown')}
            </Text>
          </>
        ) : (
          <Text style={styles.metaLine}>{t('route.endpointsUnknown')}</Text>
        )}
        <Text style={styles.metaLine}>
          <Text style={styles.metaLabel}>{viaTitle}：</Text>
          {viaText}
        </Text>
      </View>

      <Section title={t('route.progress')}>
        <CheckOption
          label={t('route.kokudoSticker')}
          checked={progress.kokudoSticker}
          onToggle={() => toggleProgress(route.id, 'kokudoSticker')}
        />
      </Section>

      <RouteCollectibleUploadSection
        routeId={route.id}
        kind="kokudo-sticker"
        title={t('route.kokudoSticker')}
        onUploadPress={() => onRequestUpload('kokudo-sticker')}
        onRegisterUpload={(uploadFromSource) => registerUpload('kokudo-sticker', uploadFromSource)}
      />

      <RouteCollectibleUploadSection
        routeId={route.id}
        kind="other-road-sign"
        title={t('route.otherRoadSign')}
        onUploadPress={() => onRequestUpload('other-road-sign')}
        onRegisterUpload={(uploadFromSource) =>
          registerUpload('other-road-sign', uploadFromSource)
        }
      />

      {route.supportsHokkaidoKokudoSticker ? (
        <>
          <Text style={styles.hint}>{t('route.hokkaidoKokudoStickerHint')}</Text>
          <RouteCollectibleUploadSection
            routeId={route.id}
            kind="hokkaido-kokudo-sticker"
            title={t('route.hokkaidoKokudoSticker')}
            onUploadPress={() => onRequestUpload('hokkaido-kokudo-sticker')}
            onRegisterUpload={(uploadFromSource) =>
              registerUpload('hokkaido-kokudo-sticker', uploadFromSource)
            }
          />
        </>
      ) : null}
    </ScrollView>
  );

  return (
    <View style={styles.container}>
      <View style={styles.topBar}>
        <Pressable accessibilityRole="button" onPress={onBack} style={styles.backButton}>
          <Text style={styles.backLabel}>{t('common.back')}</Text>
        </Pressable>
        <Text style={styles.topBarTitle} numberOfLines={1}>
          {route.nameZh ?? route.nameJa}
        </Text>
      </View>

      {useSplitDetail ? (
        <View style={styles.splitBody}>
          <View style={styles.splitMap}>
            <RouteMap routes={routes} selectedRoute={route} />
          </View>
          <View style={styles.splitDetails}>{details}</View>
        </View>
      ) : (
        <>
          <View style={[styles.mapPane, { height: mapHeight }]}>
            <RouteMap routes={routes} selectedRoute={route} />
          </View>
          {details}
        </>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: colors.background },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
    gap: 8,
  },
  backButton: { paddingHorizontal: 8, paddingVertical: 6 },
  backLabel: { color: colors.original, fontSize: 16, fontWeight: '600' },
  topBarTitle: { flex: 1, fontSize: 16, fontWeight: '700', color: colors.text },
  mapPane: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    backgroundColor: colors.surface,
  },
  splitBody: { flex: 1, flexDirection: 'row', minHeight: 0 },
  splitMap: {
    flex: 1,
    minWidth: 0,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: colors.border,
    backgroundColor: colors.surface,
  },
  splitDetails: { flex: 1, minWidth: 0 },
  scroll: { flex: 1 },
  content: { padding: 16, paddingBottom: 40, gap: 16 },
  name: { fontSize: 24, fontWeight: '800', color: colors.text },
  subtitle: { fontSize: 14, color: colors.textMuted },
  metaBlock: { gap: 6 },
  metaLine: { fontSize: 14, color: colors.text, lineHeight: 20 },
  metaLabel: { fontWeight: '700', color: colors.textMuted },
  section: { gap: 8 },
  sectionTitle: { fontSize: 15, fontWeight: '700', color: colors.text },
  hint: { fontSize: 13, color: colors.textMuted, lineHeight: 18 },
});
