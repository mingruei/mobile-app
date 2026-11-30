import { colors, mapRegion } from '../constants/theme';

export type OsmRouteDrawItem = {
  id: number;
  label: string;
  lines: readonly (readonly [number, number][])[];
  highlighted?: boolean;
};

export function buildOsmMapHtml(): string {
  return `<!DOCTYPE html>
<html lang="zh-Hant">
  <head>
    <meta charset="utf-8" />
    <meta
      name="viewport"
      content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no"
    />
    <link
      rel="stylesheet"
      href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"
      integrity="sha256-p4NxAoJBhIIN+hmNHrzRCf9tD/miZyoHS5obTRR9BMY="
      crossorigin=""
    />
    <script
      src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"
      integrity="sha256-20nQCchB9co0qIjJZRGuk2/Z9VM+kNiyxNV1lvTlZBo="
      crossorigin=""
    ></script>
    <style>
      html, body, #map { height: 100%; margin: 0; padding: 0; }
    </style>
  </head>
  <body>
    <div id="map"></div>
    <script>
      (function () {
        var map = L.map('map', {
          center: [${mapRegion.latitude}, ${mapRegion.longitude}],
          zoom: 5,
          scrollWheelZoom: true,
        });

        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
          attribution: '&copy; OpenStreetMap contributors',
          maxZoom: 19,
        }).addTo(map);

        var routeLayer = L.layerGroup().addTo(map);

        function postSelect(id) {
          var payload = JSON.stringify({ type: 'select', id: id });
          if (window.ReactNativeWebView) {
            window.ReactNativeWebView.postMessage(payload);
          } else if (window.parent) {
            window.parent.postMessage(payload, '*');
          }
        }

        window.__routeMap = {
          showRoutes: function (payload) {
            routeLayer.clearLayers();
            var routes = (payload && payload.routes) ? payload.routes : [];
            if (!routes.length) {
              map.setView([${mapRegion.latitude}, ${mapRegion.longitude}], 5);
              setTimeout(function () { map.invalidateSize(); }, 0);
              return;
            }

            var bounds = null;
            routes.forEach(function (route) {
              var lines = route.lines || [];
              var highlighted = !!route.highlighted;
              lines.forEach(function (coords) {
                if (!coords || coords.length < 2) {
                  return;
                }
                var line = L.polyline(coords, {
                  color: highlighted ? '${colors.continued}' : '${colors.routeLine}',
                  weight: highlighted ? 6 : 4,
                  opacity: highlighted ? 0.95 : 0.72,
                }).addTo(routeLayer);
                if (route.label) {
                  line.bindTooltip(route.label, { sticky: true });
                }
                line.on('click', function () {
                  postSelect(route.id);
                });
                if (!bounds) {
                  bounds = line.getBounds();
                } else {
                  bounds.extend(line.getBounds());
                }
              });
            });

            if (bounds) {
              map.fitBounds(bounds, { padding: [28, 28] });
            }
            setTimeout(function () { map.invalidateSize(); }, 0);
          },
        };
      })();
    </script>
  </body>
</html>`;
}

export function buildOsmRoutesUpdateScript(routes: readonly OsmRouteDrawItem[]): string {
  const payload = JSON.stringify({ routes });
  return `(function(){if(window.__routeMap){window.__routeMap.showRoutes(${payload});}})();true;`;
}
