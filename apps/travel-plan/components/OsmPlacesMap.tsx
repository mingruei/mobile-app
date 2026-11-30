import { useEffect, useMemo, useRef, type ComponentType, type RefObject } from 'react';
import { StyleSheet, View } from 'react-native';
import {
  WebView as RNWebView,
  type WebViewMessageEvent,
  type WebViewProps,
} from 'react-native-webview';

import type { PlaceRef } from '../types/place';
import {
  anchorBadgeForKind,
  type OsmMapAnchor,
  type OsmMapPlace,
  type OsmMapRoute,
} from '../utils/dayOsmMap';
import {
  colorForDayAssignment,
  MAP_ANCHOR_COLOR,
  MAP_DISCARD_COLOR,
  MAP_PENDING_COLOR,
} from '../utils/mapDayColors';
import { Text } from './typography';
import { colors, fonts } from '../theme';

export type { OsmMapAnchor, OsmMapPlace, OsmMapRoute };

/** RN 0.88 + webview 14 types can collapse props to `never`; cast for JSX. */
type WebViewHandle = InstanceType<typeof RNWebView>;
const WebView = RNWebView as unknown as ComponentType<
  WebViewProps & { ref?: RefObject<WebViewHandle | null> }
>;

type OsmPlacesMapProps = {
  places: readonly OsmMapPlace[];
  anchors?: readonly OsmMapAnchor[];
  /** Explicit itinerary polylines; preferred over auto start/places/end inference. */
  routes?: readonly OsmMapRoute[];
  selectedPlaceIndex?: number | null;
  onSelectPlaceIndex?: (placeIndex: number) => void;
  height?: number;
  /** Draw itinerary arrows between places (and day start/end when present). Default true. */
  showRoute?: boolean;
  /** Day color index when the map has anchors but no sightseeing places. */
  routeDayIndex?: number;
};

function hasUsableCoords(latitude: number, longitude: number): boolean {
  return (
    Number.isFinite(latitude) &&
    Number.isFinite(longitude) &&
    !(latitude === 0 && longitude === 0)
  );
}

function buildHtml(
  places: readonly OsmMapPlace[],
  anchors: readonly OsmMapAnchor[],
  routes: readonly OsmMapRoute[],
  selectedPlaceIndex: number | null,
  showRoute: boolean,
  routeDayIndex: number | null,
): string {
  const payload = {
    places: places.filter((p) => hasUsableCoords(p.latitude, p.longitude)),
    anchors: anchors.filter((a) => hasUsableCoords(a.latitude, a.longitude)),
    routes: routes
      .map((route) => ({
        dayIndex: route.dayIndex,
        points: route.points.filter((p) =>
          hasUsableCoords(p.latitude, p.longitude),
        ),
      }))
      .filter((route) => route.points.length >= 2),
    selectedPlaceIndex,
    showRoute,
    routeDayIndex,
    discardColor: MAP_DISCARD_COLOR,
    pendingColor: MAP_PENDING_COLOR,
    anchorColor: MAP_ANCHOR_COLOR,
  };

  return `<!DOCTYPE html>
<html>
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"></script>
  <script src="https://unpkg.com/leaflet-polylinedecorator@1.6.0/dist/leaflet.polylineDecorator.js"></script>
  <style>
    html, body, #map { margin:0; padding:0; height:100%; width:100%; background:#E8F1F8; }
    .num-marker {
      width: 28px; height: 28px; border-radius: 14px;
      border: 2px solid #fff; box-shadow: 0 1px 4px rgba(0,0,0,.35);
      color: #fff; font: 700 12px/28px -apple-system, BlinkMacSystemFont, sans-serif;
      text-align: center;
    }
    .num-marker.selected { box-shadow: 0 0 0 3px #102A43; transform: scale(1.12); }
    .anchor-marker {
      width: 26px; height: 26px; border-radius: 6px;
      border: 2px solid #fff; box-shadow: 0 1px 4px rgba(0,0,0,.35);
      background: ${MAP_ANCHOR_COLOR};
      color: #fff; font: 700 12px/26px -apple-system, BlinkMacSystemFont, sans-serif;
      text-align: center;
    }
  </style>
</head>
<body>
  <div id="map"></div>
  <script>
    const initial = ${JSON.stringify(payload)};
    const map = L.map('map', { zoomControl: true, attributionControl: true });
    L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
      attribution: '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>'
    }).addTo(map);

    const routeLayer = L.layerGroup().addTo(map);
    const placeLayer = L.layerGroup().addTo(map);
    const anchorLayer = L.layerGroup().addTo(map);
    let selected = initial.selectedPlaceIndex;
    const badgeByKind = ${JSON.stringify({
      start: anchorBadgeForKind('start'),
      lodging: anchorBadgeForKind('lodging'),
      airport: anchorBadgeForKind('airport'),
    })};

    function dayColor(dayIndex) {
      const colors = ${JSON.stringify([...Array(8)].map((_, i) => colorForDayAssignment(i)))};
      if (dayIndex === 'pending') return initial.pendingColor;
      if (dayIndex == null || dayIndex < 0) return initial.discardColor;
      return colors[dayIndex % colors.length];
    }

    function dayLabel(dayIndex) {
      if (dayIndex === 'pending') return '備用地點';
      if (dayIndex == null) return '捨棄';
      return 'Day ' + (dayIndex + 1);
    }

    function anchorBadge(kind) {
      return badgeByKind[kind] || '出';
    }

    function post(placeIndex) {
      if (window.ReactNativeWebView) {
        window.ReactNativeWebView.postMessage(JSON.stringify({ type: 'select', placeIndex }));
      }
    }

    function sameLatLng(a, b) {
      return Math.abs(a[0] - b[0]) < 1e-6 && Math.abs(a[1] - b[1]) < 1e-6;
    }

    function dedupeLatLngs(points) {
      const out = [];
      points.forEach(function (pt) {
        const last = out[out.length - 1];
        if (!last || !sameLatLng(last, pt)) out.push(pt);
      });
      return out;
    }

    function findStartAnchor(anchors) {
      return anchors.find(function (a) { return a.kind === 'start'; });
    }

    function findEndAnchor(anchors) {
      return anchors.find(function (a) {
        return a.kind === 'lodging' || a.kind === 'airport';
      });
    }

    function startEndLatLngs(anchors) {
      const start = findStartAnchor(anchors);
      const end = findEndAnchor(anchors);
      if (!start || !end) return [];
      return dedupeLatLngs([
        [start.latitude, start.longitude],
        [end.latitude, end.longitude],
      ]);
    }

    function buildRouteGroups(data) {
      // Prefer explicit itinerary routes (includes 最後景點 → 住宿 even when
      // start/lodging share coords and only one map anchor is shown).
      if (Array.isArray(data.routes) && data.routes.length > 0) {
        return data.routes.map(function (route) {
          const latlngs = dedupeLatLngs(
            (route.points || []).map(function (p) {
              return [p.latitude, p.longitude];
            }),
          );
          return { dayIndex: route.dayIndex, latlngs: latlngs };
        }).filter(function (group) {
          return group.latlngs.length >= 2;
        });
      }

      const places = data.places || [];
      const anchors = data.anchors || [];
      const byDay = {};
      places.forEach(function (p) {
        if (typeof p.dayIndex !== 'number' || p.dayIndex < 0) return;
        (byDay[p.dayIndex] || (byDay[p.dayIndex] = [])).push(p);
      });
      const dayKeys = Object.keys(byDay);

      // No sightseeing stops: still draw 出發 → 目的地 when they differ.
      if (dayKeys.length === 0) {
        const latlngs = startEndLatLngs(anchors);
        if (latlngs.length < 2) return [];
        const dayIndex =
          typeof data.routeDayIndex === 'number' ? data.routeDayIndex : 0;
        return [{ dayIndex: dayIndex, latlngs: latlngs }];
      }

      const singleDay = dayKeys.length === 1;
      return dayKeys.map(function (key) {
        const dayIndex = Number(key);
        const sorted = byDay[key].slice().sort(function (a, b) {
          return a.placeIndex - b.placeIndex;
        });
        const latlngs = [];
        if (singleDay) {
          const start = findStartAnchor(anchors);
          if (start) latlngs.push([start.latitude, start.longitude]);
        }
        sorted.forEach(function (p) {
          latlngs.push([p.latitude, p.longitude]);
        });
        if (singleDay) {
          const end = findEndAnchor(anchors);
          if (end) latlngs.push([end.latitude, end.longitude]);
        }
        return { dayIndex: dayIndex, latlngs: dedupeLatLngs(latlngs) };
      });
    }

    function drawRoutes(data) {
      routeLayer.clearLayers();
      if (data.showRoute === false) return;
      if (typeof L.polylineDecorator !== 'function') return;
      buildRouteGroups(data).forEach(function (group) {
        if (group.latlngs.length < 2) return;
        const color = dayColor(group.dayIndex);
        const line = L.polyline(group.latlngs, {
          color: color,
          weight: 3.5,
          opacity: 0.8,
          lineJoin: 'round',
          lineCap: 'round',
        }).addTo(routeLayer);
        L.polylineDecorator(line, {
          patterns: [
            {
              offset: 18,
              repeat: 56,
              symbol: L.Symbol.arrowHead({
                pixelSize: 11,
                polygon: true,
                pathOptions: {
                  color: color,
                  fillColor: color,
                  fillOpacity: 0.95,
                  weight: 0,
                },
              }),
            },
          ],
        }).addTo(routeLayer);
      });
    }

    function addAnchor(a, layer, bounds) {
      const badge = anchorBadge(a.kind);
      const marker = L.marker([a.latitude, a.longitude], {
        icon: L.divIcon({
          className: '',
          html: '<div class="anchor-marker">' + badge + '</div>',
          iconSize: [26, 26],
          iconAnchor: [13, 13],
        }),
        zIndexOffset: 200,
      });
      marker.bindPopup(a.label);
      marker.addTo(layer);
      bounds.push([a.latitude, a.longitude]);
    }

    function markerText(p) {
      if (p.markerLabel != null && String(p.markerLabel).length > 0) return String(p.markerLabel);
      return String(p.placeIndex + 1);
    }

    function addPlace(p, layer, bounds) {
      const color = dayColor(p.dayIndex);
      const isSel = selected === p.placeIndex;
      const label = markerText(p);
      const marker = L.marker([p.latitude, p.longitude], {
        icon: L.divIcon({
          className: '',
          html: '<div class="num-marker' + (isSel ? ' selected' : '') + '" style="background:' + color + '">' + label + '</div>',
          iconSize: [28, 28],
          iconAnchor: [14, 14],
        }),
        zIndexOffset: isSel ? 1000 : 500,
      });
      marker.bindPopup(label + '. ' + p.name + '<br/>' + dayLabel(p.dayIndex));
      marker.on('click', function () { post(p.placeIndex); });
      marker.addTo(layer);
      bounds.push([p.latitude, p.longitude]);
    }

    function render(data) {
      placeLayer.clearLayers();
      anchorLayer.clearLayers();
      selected = data.selectedPlaceIndex;
      const bounds = [];

      drawRoutes(data);
      (data.anchors || []).forEach((a) => addAnchor(a, anchorLayer, bounds));
      (data.places || []).forEach((p) => addPlace(p, placeLayer, bounds));

      if (bounds.length === 1) {
        map.setView(bounds[0], 12);
      } else if (bounds.length > 1) {
        map.fitBounds(bounds, { padding: [28, 28], maxZoom: 13 });
      } else {
        map.setView([23.5, 121], 6);
      }
    }

    render(initial);

    window.updateMapData = function (json) {
      try {
        const data = typeof json === 'string' ? JSON.parse(json) : json;
        const keepCenter = map.getCenter();
        const keepZoom = map.getZoom();
        const hadUserPan = map._loaded;
        placeLayer.clearLayers();
        anchorLayer.clearLayers();
        selected = data.selectedPlaceIndex;
        const bounds = [];
        drawRoutes(data);
        (data.anchors || []).forEach((a) => addAnchor(a, anchorLayer, bounds));
        (data.places || []).forEach((p) => addPlace(p, placeLayer, bounds));
        if (data.fitBounds && bounds.length > 1) {
          map.fitBounds(bounds, { padding: [28, 28], maxZoom: 13 });
        } else if (hadUserPan) {
          map.setView(keepCenter, keepZoom, { animate: false });
        }
      } catch (e) {}
    };
  </script>
</body>
</html>`;
}

export function OsmPlacesMap({
  places,
  anchors = [],
  routes = [],
  selectedPlaceIndex = null,
  onSelectPlaceIndex,
  height = 260,
  showRoute = true,
  routeDayIndex,
}: OsmPlacesMapProps) {
  const webRef = useRef<WebViewHandle>(null);
  const readyRef = useRef(false);
  const resolvedRouteDayIndex =
    typeof routeDayIndex === 'number' ? routeDayIndex : null;

  const usablePlaceCount = places.filter((p) =>
    hasUsableCoords(p.latitude, p.longitude),
  ).length;
  const usableAnchorCount = anchors.filter((a) =>
    hasUsableCoords(a.latitude, a.longitude),
  ).length;
  const usableRoutePointCount = routes.reduce(
    (sum, route) =>
      sum +
      route.points.filter((p) => hasUsableCoords(p.latitude, p.longitude))
        .length,
    0,
  );

  const html = useMemo(
    () =>
      buildHtml(
        places,
        anchors,
        routes,
        selectedPlaceIndex,
        showRoute,
        resolvedRouteDayIndex,
      ),
    // Initial document only — updates go through injectJavaScript.
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      usablePlaceCount,
      usableAnchorCount,
      usableRoutePointCount,
      showRoute,
      resolvedRouteDayIndex,
    ],
  );

  useEffect(() => {
    if (!readyRef.current) return;
    const payload = {
      places: places.filter((p) => hasUsableCoords(p.latitude, p.longitude)),
      anchors: anchors.filter((a) => hasUsableCoords(a.latitude, a.longitude)),
      routes: routes
        .map((route) => ({
          dayIndex: route.dayIndex,
          points: route.points.filter((p) =>
            hasUsableCoords(p.latitude, p.longitude),
          ),
        }))
        .filter((route) => route.points.length >= 2),
      selectedPlaceIndex,
      showRoute,
      routeDayIndex: resolvedRouteDayIndex,
      fitBounds: false,
    };
    const js = `window.updateMapData && window.updateMapData(${JSON.stringify(
      payload,
    )}); true;`;
    webRef.current?.injectJavaScript(js);
  }, [
    places,
    anchors,
    routes,
    selectedPlaceIndex,
    showRoute,
    resolvedRouteDayIndex,
  ]);  const onMessage = (event: WebViewMessageEvent) => {
    try {
      const data = JSON.parse(event.nativeEvent.data) as {
        type?: string;
        placeIndex?: number;
      };
      if (data.type === 'select' && typeof data.placeIndex === 'number') {
        onSelectPlaceIndex?.(data.placeIndex);
      }
    } catch {
      // ignore
    }
  };

  if (usablePlaceCount === 0 && usableAnchorCount === 0) {
    return (
      <View style={[styles.empty, { height }]}>
        <Text style={styles.emptyText}>尚無座標可顯示</Text>
      </View>
    );
  }

  return (
    <View style={[styles.wrap, { height }]}>
      <WebView
        ref={webRef}
        originWhitelist={['*']}
        source={{ html }}
        style={styles.webview}
        onMessage={onMessage}
        onLoadEnd={() => {
          readyRef.current = true;
          const payload = {
            places: places.filter((p) => hasUsableCoords(p.latitude, p.longitude)),
            anchors: anchors.filter((a) => hasUsableCoords(a.latitude, a.longitude)),
            routes: routes
              .map((route) => ({
                dayIndex: route.dayIndex,
                points: route.points.filter((p) =>
                  hasUsableCoords(p.latitude, p.longitude),
                ),
              }))
              .filter((route) => route.points.length >= 2),
            selectedPlaceIndex,
            showRoute,
            routeDayIndex: resolvedRouteDayIndex,
            fitBounds: true,
          };
          webRef.current?.injectJavaScript(
            `window.updateMapData && window.updateMapData(${JSON.stringify(
              payload,
            )}); true;`,
          );
        }}
        javaScriptEnabled
        domStorageEnabled
        setSupportMultipleWindows={false}
        mixedContentMode="always"
        allowsInlineMediaPlayback
      />
      <Text style={styles.attrib}>地圖：© OpenStreetMap</Text>
    </View>
  );
}

/** Build lodging / airport anchors from PlaceRefs (deduped). */
export function anchorsFromPlaces(
  entries: Array<{ place: PlaceRef | null | undefined; label: string; kind: OsmMapAnchor['kind'] }>,
): OsmMapAnchor[] {
  const seen = new Set<string>();
  const out: OsmMapAnchor[] = [];
  for (const entry of entries) {
    const place = entry.place;
    if (!place || !hasUsableCoords(place.latitude, place.longitude)) continue;
    const key = `${place.latitude.toFixed(5)},${place.longitude.toFixed(5)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: key,
      label: entry.label || place.label,
      latitude: place.latitude,
      longitude: place.longitude,
      kind: entry.kind,
    });
  }
  return out;
}

const styles = StyleSheet.create({
  wrap: {
    borderRadius: 12,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
    backgroundColor: colors.surface,
  },
  webview: {
    flex: 1,
    backgroundColor: colors.surface,
  },
  attrib: {
    position: 'absolute',
    right: 6,
    bottom: 4,
    fontSize: 10,
    color: colors.textMuted,
    backgroundColor: 'rgba(255,255,255,0.85)',
    paddingHorizontal: 4,
    borderRadius: 4,
  },
  empty: {
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: 12,
    backgroundColor: colors.surface,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: colors.border,
  },
  emptyText: {
    fontSize: fonts.caption,
    color: colors.textMuted,
  },
});
