import { lazy, Suspense, useMemo, useRef, useState } from 'react';
import { ActivityIndicator, Alert, Pressable, StyleSheet, Text, View } from 'react-native';
import { SafeAreaProvider, SafeAreaView, initialWindowMetrics } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';

import bundledRoutes from './assets/routes.json';
import { BrowseFilters } from './components/BrowseFilters';
import { CollectibleUploadSourceModal } from './components/CollectibleUploadSourceModal';
import { RouteDetailScreen } from './components/RouteDetailScreen';
import { RouteList } from './components/RouteList';
import { RouteMap } from './components/RouteMap';
import { StickerRouteAssignModal } from './components/StickerRouteAssignModal';
import type { RegionId } from './constants/regions';
import { colors } from './constants/theme';
import { useAdaptiveLayout } from './hooks/useAdaptiveLayout';
import { useConditionalPortraitLock } from './hooks/useConditionalPortraitLock';
import { RouteProgressProvider, useRouteProgress } from './hooks/useRouteProgress';
import { I18nProvider, useI18n } from './i18n';
import type { HighwayRoute, ProgressFilter } from './types/route';
import type { CollectibleKind } from './types/routeCollectible';
import { COLLECTIBLE_PROGRESS_FIELD } from './types/routeCollectible';
import { filterRoutes, getAvailablePrefectures } from './utils/filterRoutes';
import { persistUploadImage } from './utils/persistUploadImage';
import {
  recognizeRouteNumberFromImage,
  type StickerOcrKindGuess,
} from './utils/routeNumberOcr';
import { saveRouteCollectibleFromUri } from './utils/routeCollectibleStorage';
import {
  pickCollectibleBySource,
  type CollectibleUploadSelection,
  type CollectibleUploadSource,
} from './utils/routeCollectibleUpload';
import { waitForNativePicker } from './utils/waitForNativePicker';

const SettingsScreen = lazy(() =>
  import('./components/SettingsScreen').then((module) => ({ default: module.SettingsScreen })),
);

type MainScreen = 'browse' | 'map';
type Screen = MainScreen | 'detail' | 'settings';

type DetailUploadPickerState = {
  routeId: number;
  kind: CollectibleKind;
};

type StickerAssignState = {
  selections: CollectibleUploadSelection[];
  suggestedRef: number | null;
  suggestedKind: StickerOcrKindGuess;
  ocrUnsupported: boolean;
};

const routes = bundledRoutes as HighwayRoute[];
const knownRouteRefs = new Set(routes.map((route) => route.ref));
const OCR_UPLOAD_SOURCES: readonly CollectibleUploadSource[] = ['scan', 'gallery', 'camera'];

function AppContent() {
  const { t, getPrefectureLabel } = useI18n();
  const { progressMap, markProgressCollected } = useRouteProgress();
  useConditionalPortraitLock();
  const { isWideLayout, masterPaneWidth } = useAdaptiveLayout();

  const [screen, setScreen] = useState<Screen>('browse');
  const [returnScreen, setReturnScreen] = useState<MainScreen>('browse');
  const [progressFilter, setProgressFilter] = useState<ProgressFilter>('all');
  const [regionId, setRegionId] = useState<RegionId | null>(null);
  const [prefecture, setPrefecture] = useState<string | null>(null);
  const [nameQuery, setNameQuery] = useState('');
  const [selectedRoute, setSelectedRoute] = useState<HighwayRoute | null>(null);
  const [detailUploadPicker, setDetailUploadPicker] = useState<DetailUploadPickerState | null>(null);
  const [ocrSourcePickerVisible, setOcrSourcePickerVisible] = useState(false);
  const [stickerAssign, setStickerAssign] = useState<StickerAssignState | null>(null);
  const [stickerAssignSaving, setStickerAssignSaving] = useState(false);
  const [ocrBusy, setOcrBusy] = useState(false);

  const detailUploadHandlersRef = useRef(
    new Map<string, (source: CollectibleUploadSource) => Promise<void>>(),
  );

  const prefectureOptions = useMemo(() => {
    const prefectures = getAvailablePrefectures(routes, regionId);
    return [
      { value: null, label: t('common.all') },
      ...prefectures.map((item) => ({
        value: item,
        label: getPrefectureLabel(item),
      })),
    ];
  }, [getPrefectureLabel, regionId, t]);

  const filteredRoutes = useMemo(
    () =>
      filterRoutes(routes, {
        regionId,
        prefecture,
        nameQuery,
        progressFilter,
        progressMap,
      }),
    [regionId, prefecture, nameQuery, progressFilter, progressMap],
  );

  const isDetailOpen = screen === 'detail' && selectedRoute !== null;
  const isDetailOverlay = isDetailOpen && !isWideLayout;
  const showDetailInPane = isDetailOpen && isWideLayout;
  const isSettingsOpen = screen === 'settings';
  const isOverlayOpen = isDetailOverlay || isSettingsOpen;
  const activeMainScreen: MainScreen =
    screen === 'browse' || screen === 'map' ? screen : returnScreen;

  const closeDetailIfOpen = () => {
    if (screen === 'detail') {
      setScreen(returnScreen);
      setSelectedRoute(null);
    }
  };

  const openDetail = (route: HighwayRoute, from: MainScreen) => {
    setReturnScreen(from);
    setSelectedRoute(route);
    setScreen('detail');
  };

  const handleBackFromDetail = () => {
    setSelectedRoute(null);
    setScreen(returnScreen);
  };

  const openSettings = () => {
    setReturnScreen(activeMainScreen);
    setScreen('settings');
    setSelectedRoute(null);
  };

  const registerUpload = (
    routeId: number,
    kind: CollectibleKind,
    uploadFromSource: (source: CollectibleUploadSource) => Promise<void>,
  ) => {
    detailUploadHandlersRef.current.set(`${routeId}:${kind}`, uploadFromSource);
  };

  const requestUpload = (kind: CollectibleKind) => {
    if (!selectedRoute) {
      return;
    }
    setDetailUploadPicker({ routeId: selectedRoute.id, kind });
  };

  const beginOcrStickerCapture = async (source: CollectibleUploadSource) => {
    setOcrSourcePickerVisible(false);
    await waitForNativePicker();
    setOcrBusy(true);
    try {
      const selections = await pickCollectibleBySource(source);
      if (selections.length === 0) {
        return;
      }

      const primary = selections[0];
      try {
        const recognition = await recognizeRouteNumberFromImage(primary.uri, knownRouteRefs);
        setStickerAssign({
          selections,
          suggestedRef: recognition.suggestedRef,
          suggestedKind: recognition.suggestedKind,
          ocrUnsupported: !recognition.supported,
        });
      } catch {
        setStickerAssign({
          selections,
          suggestedRef: null,
          suggestedKind: 'kokudo-sticker',
          ocrUnsupported: false,
        });
        Alert.alert(t('ocr.assignTitle'), t('ocr.failed'));
      }
    } catch (error) {
      const message =
        error instanceof Error && error.message === 'camera-permission-denied'
          ? t('route.collectibleCameraPermissionDenied')
          : error instanceof Error && error.message === 'media-permission-denied'
            ? t('route.collectibleMediaPermissionDenied')
            : t('route.collectibleUploadFailed');
      Alert.alert(t('ocr.scanSticker'), message);
    } finally {
      setOcrBusy(false);
    }
  };

  const confirmOcrStickerAssign = async (
    route: HighwayRoute,
    kind: StickerOcrKindGuess,
  ) => {
    if (!stickerAssign) {
      return;
    }

    let saveKind: StickerOcrKindGuess = kind;
    if (kind === 'hokkaido-kokudo-sticker' && !route.supportsHokkaidoKokudoSticker) {
      saveKind = 'kokudo-sticker';
    }

    setStickerAssignSaving(true);
    try {
      for (const selection of stickerAssign.selections) {
        const persistedUri = await persistUploadImage(
          selection.uri,
          selection.mimeType ?? 'image/jpeg',
          { base64Data: selection.base64 },
        );
        await saveRouteCollectibleFromUri(
          route.id,
          saveKind,
          persistedUri,
          selection.mimeType,
          { base64Data: selection.base64 },
        );
      }
      markProgressCollected(route.id, COLLECTIBLE_PROGRESS_FIELD[saveKind]);
      setStickerAssign(null);
      openDetail(route, activeMainScreen);
    } catch {
      Alert.alert(t('ocr.assignTitle'), t('route.collectibleUploadFailed'));
    } finally {
      setStickerAssignSaving(false);
    }
  };

  const detailScreen =
    selectedRoute != null ? (
      <RouteDetailScreen
        route={selectedRoute}
        onBack={handleBackFromDetail}
        onRequestUpload={requestUpload}
        onRegisterUpload={registerUpload}
      />
    ) : null;

  const routeList = (
    <RouteList
      routes={filteredRoutes}
      onSelectRoute={(route) => openDetail(route, 'browse')}
      ListHeaderComponent={
        <BrowseFilters
          progressFilter={progressFilter}
          regionId={regionId}
          prefecture={prefecture}
          nameQuery={nameQuery}
          prefectureOptions={prefectureOptions}
          resultCount={filteredRoutes.length}
          onProgressFilterChange={(value) => {
            setProgressFilter(value);
            closeDetailIfOpen();
          }}
          onRegionChange={(value) => {
            setRegionId(value);
            closeDetailIfOpen();
          }}
          onPrefectureChange={(value) => {
            setPrefecture(value);
            closeDetailIfOpen();
          }}
          onNameQueryChange={(value) => {
            setNameQuery(value);
            closeDetailIfOpen();
          }}
        />
      }
    />
  );

  const mapPane = (
    <View style={styles.pane}>
      <RouteMap
        routes={filteredRoutes}
        selectedRoute={selectedRoute}
        onSelectRoute={(route) => {
          if (isWideLayout) {
            openDetail(route, 'map');
            return;
          }
          setSelectedRoute(route);
        }}
      />
      {!isWideLayout && selectedRoute ? (
        <Pressable style={styles.mapDetailFab} onPress={() => openDetail(selectedRoute, 'map')}>
          <Text style={styles.mapDetailFabLabel}>{selectedRoute.nameZh ?? selectedRoute.nameJa}</Text>
        </Pressable>
      ) : null}
      {!isWideLayout && !selectedRoute ? (
        <View style={styles.mapHint}>
          <Text style={styles.mapHintText}>{t('map.selectRouteHint')}</Text>
        </View>
      ) : null}
    </View>
  );

  return (
    <SafeAreaView style={styles.safe} edges={['top', 'left', 'right', 'bottom']}>
      <StatusBar style="dark" />
      <View style={styles.root}>
        <View style={styles.mainContent} pointerEvents={isOverlayOpen ? 'none' : 'auto'}>
          {!isOverlayOpen ? (
            <View style={styles.header}>
              <Text style={styles.title}>{t('app.title')}</Text>
              <View style={styles.headerActions}>
                <Pressable
                  onPress={() => {
                    setScreen('browse');
                    setSelectedRoute(null);
                  }}
                  style={styles.headerButton}
                >
                  <Text
                    style={[
                      styles.headerButtonLabel,
                      activeMainScreen === 'browse' && styles.headerButtonActive,
                    ]}
                  >
                    {t('screen.list')}
                  </Text>
                </Pressable>
                <Pressable
                  onPress={() => {
                    setScreen('map');
                    if (!isWideLayout) {
                      setSelectedRoute(null);
                    } else if (screen === 'detail') {
                      setSelectedRoute(null);
                    }
                  }}
                  style={styles.headerButton}
                >
                  <Text
                    style={[
                      styles.headerButtonLabel,
                      activeMainScreen === 'map' && styles.headerButtonActive,
                    ]}
                  >
                    {t('screen.map')}
                  </Text>
                </Pressable>
                <Pressable
                  accessibilityRole="button"
                  disabled={ocrBusy}
                  onPress={() => setOcrSourcePickerVisible(true)}
                  style={styles.headerButton}
                >
                  <Text style={[styles.headerButtonLabel, styles.headerButtonEmphasis]}>
                    {ocrBusy ? t('ocr.recognizing') : t('ocr.scanSticker')}
                  </Text>
                </Pressable>
                <Pressable onPress={openSettings} style={styles.headerButton}>
                  <Text style={styles.headerButtonLabel}>{t('screen.settings')}</Text>
                </Pressable>
              </View>
            </View>
          ) : null}

          {isWideLayout ? (
            <View style={styles.split}>
              <View style={[styles.masterPane, { width: masterPaneWidth }]}>{routeList}</View>
              <View style={styles.detailPane}>
                {showDetailInPane && detailScreen ? (
                  detailScreen
                ) : activeMainScreen === 'map' ? (
                  mapPane
                ) : (
                  <View style={styles.widePlaceholder}>
                    <Text style={styles.widePlaceholderTitle}>{t('app.wideLayoutSelectRoute')}</Text>
                    <Text style={styles.widePlaceholderHint}>{t('app.wideLayoutMapHint')}</Text>
                  </View>
                )}
              </View>
            </View>
          ) : activeMainScreen === 'map' ? (
            mapPane
          ) : (
            routeList
          )}
        </View>

        {isDetailOverlay && detailScreen ? (
          <SafeAreaView style={styles.detailLayer} edges={['top', 'left', 'right', 'bottom']}>
            {detailScreen}
          </SafeAreaView>
        ) : null}

        {isSettingsOpen ? (
          <SafeAreaView style={styles.detailLayer} edges={['top', 'left', 'right', 'bottom']}>
            <Suspense
              fallback={
                <View style={styles.loading}>
                  <ActivityIndicator size="large" color={colors.original} />
                </View>
              }
            >
              <SettingsScreen onBack={() => setScreen(returnScreen)} />
            </Suspense>
          </SafeAreaView>
        ) : null}

        <CollectibleUploadSourceModal
          visible={detailUploadPicker != null}
          onClose={() => setDetailUploadPicker(null)}
          onSelect={async (source) => {
            const picker = detailUploadPicker;
            if (!picker) {
              return;
            }
            const key = `${picker.routeId}:${picker.kind}`;
            const handler = detailUploadHandlersRef.current.get(key);
            setDetailUploadPicker(null);
            await waitForNativePicker();
            if (handler) {
              await handler(source);
            }
          }}
        />

        <CollectibleUploadSourceModal
          visible={ocrSourcePickerVisible}
          title={t('ocr.scanSticker')}
          sources={OCR_UPLOAD_SOURCES}
          onClose={() => setOcrSourcePickerVisible(false)}
          onSelect={(source) => {
            void beginOcrStickerCapture(source);
          }}
        />

        <StickerRouteAssignModal
          visible={stickerAssign != null}
          imageUri={stickerAssign?.selections[0]?.uri ?? null}
          suggestedRef={stickerAssign?.suggestedRef ?? null}
          suggestedKind={stickerAssign?.suggestedKind ?? 'kokudo-sticker'}
          routes={routes}
          saving={stickerAssignSaving}
          ocrUnsupported={stickerAssign?.ocrUnsupported ?? false}
          onClose={() => {
            if (!stickerAssignSaving) {
              setStickerAssign(null);
            }
          }}
          onConfirm={(route, kind) => {
            void confirmOcrStickerAssign(route, kind);
          }}
        />
      </View>
    </SafeAreaView>
  );
}

export default function App() {
  return (
    <SafeAreaProvider initialMetrics={initialWindowMetrics}>
      <I18nProvider>
        <RouteProgressProvider>
          <AppContent />
        </RouteProgressProvider>
      </I18nProvider>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.background },
  root: { flex: 1 },
  mainContent: { flex: 1 },
  header: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 10,
    backgroundColor: colors.surface,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: colors.border,
    gap: 8,
  },
  title: { fontSize: 20, fontWeight: '800', color: colors.text },
  headerActions: { flexDirection: 'row', gap: 12 },
  headerButton: { paddingVertical: 4 },
  headerButtonLabel: { fontSize: 14, color: colors.textMuted, fontWeight: '600' },
  headerButtonActive: { color: colors.original },
  headerButtonEmphasis: { color: colors.original },
  pane: { flex: 1 },
  split: { flex: 1, flexDirection: 'row' },
  masterPane: {
    flexShrink: 0,
    borderRightWidth: StyleSheet.hairlineWidth,
    borderRightColor: colors.border,
    backgroundColor: colors.background,
  },
  detailPane: {
    flex: 1,
    minWidth: 0,
    backgroundColor: colors.background,
  },
  widePlaceholder: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
    gap: 10,
  },
  widePlaceholderTitle: {
    fontSize: 17,
    fontWeight: '700',
    color: colors.text,
    textAlign: 'center',
    lineHeight: 24,
  },
  widePlaceholderHint: {
    fontSize: 14,
    color: colors.textMuted,
    textAlign: 'center',
    lineHeight: 20,
  },
  detailLayer: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: colors.background,
  },
  loading: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: colors.background,
  },
  mapHint: {
    position: 'absolute',
    left: 16,
    right: 16,
    top: 16,
    padding: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.94)',
  },
  mapHintText: { color: colors.textMuted, textAlign: 'center' },
  mapDetailFab: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 24,
    padding: 14,
    borderRadius: 14,
    backgroundColor: colors.original,
  },
  mapDetailFabLabel: {
    color: colors.surface,
    textAlign: 'center',
    fontWeight: '700',
  },
});
