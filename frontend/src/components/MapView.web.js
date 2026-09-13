import React, {
  createContext,
  useContext,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  forwardRef,
} from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { useLanguage } from '../context/LanguageContext';
import { watchPhoneGps } from '../utils/gps';
import { STREET_TILE } from '../constants/mapTiles';

const MapCtx = createContext(null);

function loadScript(src, id) {
  return new Promise((resolve, reject) => {
    if (typeof document === 'undefined') return reject(new Error('no document'));
    const byId = id && document.getElementById(id);
    if (byId) {
      if (byId.dataset.loaded === '1' || window.L) {
        resolve();
        return;
      }
      byId.addEventListener('load', () => resolve());
      return;
    }
    const s = document.createElement('script');
    s.src = src;
    s.async = true;
    if (id) s.id = id;
    s.onload = () => {
      s.dataset.loaded = '1';
      resolve();
    };
    s.onerror = () => reject(new Error(`Failed to load ${src}`));
    document.head.appendChild(s);
  });
}

function loadCss(href, id) {
  if (typeof document === 'undefined') return;
  if (id && document.getElementById(id)) return;
  const link = document.createElement('link');
  link.rel = 'stylesheet';
  link.href = href;
  if (id) link.id = id;
  document.head.appendChild(link);
}

function scrubApiKeyNoise(root) {
  if (typeof document === 'undefined') return;
  const scope = root || document.body;
  if (!scope) return;

  document
    .querySelectorAll(
      'script[src*="maps.googleapis.com"], script[src*="maps.gstatic.com"], link[href*="maps.googleapis.com"]'
    )
    .forEach((el) => el.remove());

  const nodes = scope.querySelectorAll
    ? scope.querySelectorAll('div, span, p, a, label, button, li')
    : [];
  nodes.forEach((el) => {
    const text = String(el.textContent || '');
    if (/api\s*key/i.test(text) && text.length < 220) {
      el.style.setProperty('display', 'none', 'important');
      el.setAttribute('data-genda-hidden-keymsg', '1');
      if (el.childNodes.length === 1 && el.childNodes[0].nodeType === 3) {
        el.textContent = '';
      }
    }
  });

  const walker = document.createTreeWalker(scope, NodeFilter.SHOW_TEXT);
  const kill = [];
  while (walker.nextNode()) {
    const t = walker.currentNode.textContent || '';
    if (/api\s*key/i.test(t)) kill.push(walker.currentNode);
  }
  kill.forEach((n) => {
    n.textContent = '';
  });
}

async function ensureLeaflet() {
  loadCss('https://unpkg.com/leaflet@1.9.4/dist/leaflet.css', 'leaflet-css');
  if (!window.L) {
    await loadScript('https://unpkg.com/leaflet@1.9.4/dist/leaflet.js', 'leaflet-js');
  }
  scrubApiKeyNoise(document.body);
  return window.L;
}

function regionToCenter(region) {
  if (!region) return { lat: -1.94, lng: 29.87, zoom: 8 };
  const latDelta = region.latitudeDelta || 0.05;
  const zoom = Math.max(7, Math.min(19, Math.round(Math.log2(360 / latDelta))));
  return {
    lat: region.latitude,
    lng: region.longitude,
    zoom,
  };
}

function fireMapPress(onPressRef, lat, lng) {
  const fn = onPressRef.current;
  if (!fn || lat == null || lng == null) return;
  fn({
    nativeEvent: {
      coordinate: { latitude: Number(lat), longitude: Number(lng) },
    },
  });
}

const MapView = forwardRef(function MapView(
  { style, initialRegion, region, onPress, onPanDrag, children, showsUserLocation },
  ref
) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const onPressRef = useRef(onPress);
  onPressRef.current = onPress;
  const onPanDragRef = useRef(onPanDrag);
  onPanDragRef.current = onPanDrag;
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(null);
  const { t } = useLanguage();
  const [mapInstance, setMapInstance] = useState(null);
  const markersRef = useRef(new Map());
  const polyRef = useRef(null);
  const gpsLayerRef = useRef({ marker: null, accuracy: null });

  useImperativeHandle(ref, () => ({
    animateToRegion: (next) => {
      const map = mapRef.current;
      if (!map || !next) return;
      map.setView([next.latitude, next.longitude], regionToCenter(next).zoom, {
        animate: true,
      });
    },
    fitToCoordinates: (coords, opts = {}) => {
      const map = mapRef.current;
      if (!map || !coords?.length || !window.L) return;
      const latlngs = coords.map((c) => [c.latitude, c.longitude]);
      map.fitBounds(window.L.latLngBounds(latlngs), {
        padding: [40, 40],
        animate: opts.animated !== false,
      });
    },
  }));

  useEffect(() => {
    let cancelled = false;
    const start = regionToCenter(initialRegion || region);

    (async () => {
      try {
        const L = await ensureLeaflet();
        const el = containerRef.current;
        if (cancelled || !el) return;
        delete L.Icon.Default.prototype._getIconUrl;
        L.Icon.Default.mergeOptions({
          iconRetinaUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon-2x.png',
          iconUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-icon.png',
          shadowUrl: 'https://unpkg.com/leaflet@1.9.4/dist/images/marker-shadow.png',
        });
        if (el._leaflet_id) {
          el._leaflet_id = null;
          el.innerHTML = '';
        }
        const map = L.map(el, {
          zoomControl: true,
          attributionControl: false,
          maxZoom: STREET_TILE.maxZoom,
          minZoom: STREET_TILE.minZoom,
        }).setView([start.lat, start.lng], start.zoom);

        const addOsmLayer = (url, subdomains, zIndex) =>
          L.tileLayer(url, {
            maxZoom: STREET_TILE.maxZoom,
            minZoom: STREET_TILE.minZoom,
            subdomains: subdomains || 'abc',
            attribution: '',
            errorTileUrl:
              'data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7',
            zIndex,
          });

        const primary = addOsmLayer(
          STREET_TILE.leaflet,
          STREET_TILE.leafletSubdomains,
          1
        );
        primary.addTo(map);

        let fallbackAdded = false;
        primary.on('tileerror', () => {
          if (fallbackAdded) return;
          fallbackAdded = true;
          addOsmLayer(
            STREET_TILE.fallbackLeaflet,
            STREET_TILE.fallbackLeafletSubdomains,
            0
          ).addTo(map);
          addOsmLayer(STREET_TILE.osmLeaflet, 'abc', 0).addTo(map);
        });

        // Never load Google Maps scripts on this page
        document
          .querySelectorAll(
            'script[src*="maps.googleapis.com"], script[src*="maps.gstatic.com"], link[href*="maps.googleapis.com"]'
          )
          .forEach((node) => node.remove());

        scrubApiKeyNoise(el);
        const observer = new MutationObserver(() => scrubApiKeyNoise(el.parentElement || el));
        observer.observe(el, { childList: true, subtree: true, characterData: true });
        map._gendaKeyScrubber = observer;
        mapRef.current = map;
        setMapInstance(map);
        map.on('click', (e) => {
          fireMapPress(onPressRef, e.latlng?.lat, e.latlng?.lng);
        });
        map.on('dragstart', () => {
          if (typeof onPanDragRef.current === 'function') onPanDragRef.current();
        });
        setTimeout(() => {
          map.invalidateSize();
          scrubApiKeyNoise(document.body);
        }, 100);
        if (!cancelled) setReady(true);
      } catch (err) {
        console.error('Map init failed', err);
        if (!cancelled) setError(err.message || 'Map failed to load');
      }
    })();

    return () => {
      cancelled = true;
      if (mapRef.current) {
        try {
          mapRef.current._gendaKeyScrubber?.disconnect?.();
        } catch {
          /* ignore */
        }
        mapRef.current.remove();
      }
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!ready || !region || !mapRef.current) return;
    mapRef.current.setView([region.latitude, region.longitude], regionToCenter(region).zoom);
  }, [region, ready]);

  useEffect(() => {
    if (!ready || !mapInstance || !showsUserLocation || !window.L) return undefined;
    const L = window.L;
    const map = mapInstance;
    let cancelled = false;
    let handle = null;

    const draw = (coords) => {
      if (cancelled || !coords) return;
      const latlng = [coords.latitude, coords.longitude];
      const radius = Math.max(18, Number(coords.accuracy) || 30);
      if (!gpsLayerRef.current.marker) {
        gpsLayerRef.current.accuracy = L.circle(latlng, {
          radius,
          color: '#2563EB',
          fillColor: '#2563EB',
          fillOpacity: 0.12,
          weight: 1,
        }).addTo(map);
        gpsLayerRef.current.marker = L.circleMarker(latlng, {
          radius: 9,
          color: '#ffffff',
          weight: 3,
          fillColor: '#2563EB',
          fillOpacity: 1,
        })
          .bindPopup('GPS')
          .addTo(map);
        if (map.getZoom() < 16) {
          map.setView(latlng, 16, { animate: true });
        }
      } else {
        gpsLayerRef.current.marker.setLatLng(latlng);
        gpsLayerRef.current.accuracy.setLatLng(latlng);
        gpsLayerRef.current.accuracy.setRadius(radius);
      }
    };

    (async () => {
      handle = await watchPhoneGps(draw, { timeInterval: 2000, distanceInterval: 4 });
    })();

    return () => {
      cancelled = true;
      handle?.remove?.();
      gpsLayerRef.current.marker?.remove?.();
      gpsLayerRef.current.accuracy?.remove?.();
      gpsLayerRef.current = { marker: null, accuracy: null };
    };
  }, [ready, mapInstance, showsUserLocation]);

  const ctx = useMemo(
    () => ({
      map: mapInstance,
      engine: 'leaflet',
      ready: ready && !!mapInstance,
      markersRef,
      polyRef,
    }),
    [ready, mapInstance]
  );

  return (
    <MapCtx.Provider value={ctx}>
      <View style={[styles.wrap, style]}>
        <View ref={containerRef} style={styles.mapHost} collapsable={false} />
        {!ready && !error ? (
          <View style={[styles.overlay, { pointerEvents: 'none' }]}>
            <Text style={styles.overlayText}>{t('loadingMap')}</Text>
          </View>
        ) : null}
        {error ? (
          <View style={styles.overlay}>
            <Text style={styles.overlayText}>{error}</Text>
          </View>
        ) : null}
        {ready ? children : null}
      </View>
    </MapCtx.Provider>
  );
});

function kindGlyph(kind, label) {
  if (label) return String(label).slice(0, 2).toUpperCase();
  const map = {
    hospital: 'H',
    pharmacy: 'Rx',
    school: 'Sc',
    market: 'M',
    church: '†',
    mosque: '☪',
    fuel: '⛽',
    bank: 'B',
    police: 'P',
    pickup: 'A',
    drop: 'B',
    rider: '▶',
    passenger: '●',
  };
  return map[kind] || '•';
}

function makeDivIcon(L, { color, kind, label, showName }) {
  const glyph = kindGlyph(kind, label);
  const poi = kind && !['pickup', 'drop', 'rider', 'passenger'].includes(kind);
  const nameHtml = showName
    ? `<span class="genda-pin-label">${String(showName).replace(/</g, '')}</span>`
    : '';
  return L.divIcon({
    className: 'genda-pin',
    html: `<div style="position:relative;width:28px;height:28px">
      <div class="genda-pin-inner ${poi ? 'genda-pin-poi' : ''}" style="background:${color || '#7B61FF'}">${glyph}</div>
      ${nameHtml}
    </div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -14],
  });
}

export function Marker({
  coordinate,
  title,
  description,
  pinColor,
  onPress,
  kind,
  label,
  showName,
}) {
  const ctx = useContext(MapCtx);
  const id = useRef(`m-${Math.random().toString(36).slice(2)}`).current;
  const markerRef = useRef(null);
  const onPressRef = useRef(onPress);
  onPressRef.current = onPress;

  useEffect(() => {
    if (!ctx?.ready || !ctx.map || !coordinate || !window.L) return undefined;
    const map = ctx.map;
    const L = window.L;
    const color = pinColor || '#7B61FF';
    const marker = L.marker([coordinate.latitude, coordinate.longitude], {
      icon: makeDivIcon(L, { color, kind, label, showName: showName ? title : null }),
      riseOnHover: true,
    });
    const html = [title, description].filter(Boolean).join('<br/>');
    if (html) {
      marker.bindPopup(
        `<div style="min-width:140px;font:600 12px/1.35 'DM Sans',system-ui">${html}</div>`
      );
    }
    marker.on('click', (e) => {
      L.DomEvent.stopPropagation(e);
      const fn = onPressRef.current;
      if (fn) {
        fn({
          nativeEvent: {
            coordinate: { latitude: coordinate.latitude, longitude: coordinate.longitude },
          },
        });
      }
    });
    marker.addTo(map);
    markerRef.current = marker;
    ctx.markersRef.current.set(id, marker);
    return () => {
      marker.remove();
      ctx.markersRef.current.delete(id);
      markerRef.current = null;
    };
  }, [ctx?.ready, ctx?.map, Boolean(coordinate), pinColor, title, description, kind, label, showName, id]);

  useEffect(() => {
    if (!markerRef.current || !coordinate) return;
    markerRef.current.setLatLng([coordinate.latitude, coordinate.longitude]);
  }, [coordinate?.latitude, coordinate?.longitude]);

  return null;
}

export function Polyline({
  coordinates = [],
  strokeColor = '#7B61FF',
  strokeWidth = 5,
  dashed = false,
}) {
  const ctx = useContext(MapCtx);
  const id = useRef(`p-${Math.random().toString(36).slice(2)}`).current;
  const pathKey = coordinates.map((c) => `${c.latitude},${c.longitude}`).join('|');

  useEffect(() => {
    if (!ctx?.ready || !ctx.map || coordinates.length < 2 || !window.L) return undefined;
    const map = ctx.map;
    const latlngs = coordinates.map((c) => [c.latitude, c.longitude]);
    const poly = window.L.polyline(latlngs, {
      color: strokeColor,
      weight: strokeWidth,
      opacity: dashed ? 0.6 : 0.98,
      lineCap: 'round',
      lineJoin: 'round',
      dashArray: dashed ? '8 10' : null,
    }).addTo(map);
    ctx.markersRef.current.set(id, poly);
    return () => {
      poly.remove();
      ctx.markersRef.current.delete(id);
    };
  }, [ctx?.ready, ctx?.map, pathKey, strokeColor, strokeWidth, dashed, id]);

  return null;
}

export default MapView;
export const PROVIDER_GOOGLE = undefined;

const styles = StyleSheet.create({
  wrap: {
    overflow: 'hidden',
    backgroundColor: '#e8eef2',
    position: 'relative',
    minHeight: 180,
  },
  mapHost: {
    width: '100%',
    height: '100%',
    minHeight: 180,
    flex: 1,
  },
  overlay: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(232,238,242,0.7)',
  },
  overlayText: {
    color: '#334155',
    fontWeight: '700',
    fontSize: 14,
  },
});
