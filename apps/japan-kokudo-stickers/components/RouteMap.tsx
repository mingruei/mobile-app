import { useEffect, useMemo, useRef } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import { WebView, type WebViewMessageEvent } from 'react-native-webview';

import { colors } from '../constants/theme';
import { useI18n } from '../i18n';
import type { HighwayRoute } from '../types/route';
import { buildOsmMapHtml, buildOsmRoutesUpdateScript } from '../utils/osmMap';
import { getRouteLines } from '../utils/routeGeometry';

/** Avoid injecting an oversized payload when the filter is very broad. */
const MAX_DRAWN_ROUTES = 80;

type RouteMapProps = {
  routes: readonly HighwayRoute[];
  selectedRoute: HighwayRoute | null;
  onSelectRoute?: (route: HighwayRoute) => void;
};

export function RouteMap({ routes, selectedRoute, onSelectRoute }: RouteMapProps) {
  const { t } = useI18n();
  const webViewRef = useRef<WebView>(null);
  const onSelectRef = useRef(onSelectRoute);
  const html = useMemo(() => buildOsmMapHtml(), []);

  onSelectRef.current = onSelectRoute;

  const drawItems = useMemo(() => {
    const limited = routes.slice(0, MAX_DRAWN_ROUTES);
    return limited
      .map((route) => {
        const lines = getRouteLines(route.ref);
        if (!lines.some((line) => line.length >= 2)) {
          return null;
        }
        return {
          id: route.id,
          label: route.nameZh ?? route.nameJa,
          lines,
          highlighted: selectedRoute?.id === route.id,
        };
      })
      .filter((item): item is NonNullable<typeof item> => item != null);
  }, [routes, selectedRoute?.id]);

  const truncated = routes.length > MAX_DRAWN_ROUTES;
  const missingGeometry = routes.length > 0 && drawItems.length === 0;

  const syncRoutes = () => {
    webViewRef.current?.injectJavaScript(buildOsmRoutesUpdateScript(drawItems));
  };

  useEffect(() => {
    syncRoutes();
  }, [drawItems]);

  const handleMessage = (event: WebViewMessageEvent) => {
    try {
      const data = JSON.parse(event.nativeEvent.data) as { type?: string; id?: number };
      if (data.type !== 'select' || typeof data.id !== 'number') {
        return;
      }
      const route = routes.find((item) => item.id === data.id);
      if (route) {
        onSelectRef.current?.(route);
      }
    } catch {
      // Ignore malformed messages.
    }
  };

  return (
    <View style={styles.container}>
      <WebView
        ref={webViewRef}
        originWhitelist={['*']}
        source={{ html }}
        style={styles.map}
        onLoadEnd={syncRoutes}
        onMessage={handleMessage}
        javaScriptEnabled
        domStorageEnabled
        scrollEnabled={false}
      />
      {missingGeometry ? (
        <View style={styles.banner}>
          <Text style={styles.bannerText}>{t('map.noGeometry')}</Text>
        </View>
      ) : truncated ? (
        <View style={styles.banner}>
          <Text style={styles.bannerText}>
            {t('map.truncatedRoutes', { shown: MAX_DRAWN_ROUTES, total: routes.length })}
          </Text>
        </View>
      ) : null}
      <Text style={styles.attribution}>{t('map.osmAttribution')}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  map: { flex: 1 },
  banner: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: 40,
    padding: 12,
    borderRadius: 12,
    backgroundColor: 'rgba(255,255,255,0.94)',
  },
  bannerText: {
    color: colors.textMuted,
    fontSize: 13,
    textAlign: 'center',
  },
  attribution: {
    position: 'absolute',
    left: 8,
    bottom: 8,
    fontSize: 10,
    color: colors.textMuted,
  },
});
