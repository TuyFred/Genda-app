import React, {
  createContext,
  forwardRef,
  useContext,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { View, Text, StyleSheet } from 'react-native';
import maplibregl from 'maplibre-gl';
import 'maplibre-gl/dist/maplibre-gl.css';
import { Colors } from '../constants/brand';
import {
  GENDA_RASTER_STYLE,
  GENDA_RASTER_STYLE_OSM,
  KIGALI_MAP,
  MAP_BRAND,
} from '../constants/mapLibre';
import { useLanguage } from '../context/LanguageContext';
import { watchPhoneGps } from '../utils/gps';

/**
 * GENDA web map — MapLibre GL + OpenStreetMap.
 * Kigali map, passenger GPS, rider pins, pickup/drop, routes, live tracking.
 */

function scrubApiKeyOverlays(root) {
  if (typeof document === 'undefined') return;
  const scope = root || document;
  const re =
    /api\s*key\s*required|api\s*key\s*not\s*found|carto\.com\/basemaps|google\s+maps|for\s+development\s+purposes\s+only|do\s+you\s+own\s+this\s+website|get\s+an\s+api\s+key/i;
  try {
    scope.querySelectorAll?.('div, span, p, a, iframe, .gm-err-container, .gm-style').forEach((el) => {
      const t = String(el.textContent || '');
      const src = String(el.src || '');
      if (/maps\.googleapis|google\.com\/maps/i.test(src) || (re.test(t) && t.length < 480)) {
        el.setAttribute('data-genda-hidden-keymsg', '1');
        el.style.setProperty('display', 'none', 'important');
        if (el.tagName !== 'IFRAME') el.textContent = '';
        try {
          el.remove();
        } catch {
          /* ignore */
        }
      }
    });
  } catch {
    /* ignore */
  }
}

const MapCtx = createContext(null);

function regionToCenter(region) {
  if (!region) {
    return { lat: KIGALI_MAP.latitude, lng: KIGALI_MAP.longitude, zoom: KIGALI_MAP.zoom };
  }
  const lat = Number(region.latitude);
  const lng = Number(region.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    return { lat: KIGALI_MAP.latitude, lng: KIGALI_MAP.longitude, zoom: KIGALI_MAP.zoom };
  }
  const latDelta = Number(region.latitudeDelta) || 0.08;
  const zoom = Math.max(7, Math.min(19, Math.round(Math.log2(360 / latDelta))));
  return { lat, lng, zoom };
}

function ensureRouteLayer(map) {
  if (!map || typeof map.getSource !== 'function') return false;
  try {
    // Style must be loaded — otherwise getSource throws / style is undefined.
    if (typeof map.isStyleLoaded === 'function' && !map.isStyleLoaded()) return false;
    if (map.getSource('genda-routes')) return true;
    map.addSource('genda-routes', {
      type: 'geojson',
      data: { type: 'FeatureCollection', features: [] },
    });
    map.addLayer({
      id: 'genda-routes-outline',
      type: 'line',
      source: 'genda-routes',
      paint: {
        'line-color': '#1A3A6B',
        'line-width': 8,
        'line-opacity': 0.3,
      },
      layout: { 'line-cap': 'round', 'line-join': 'round' },
    });
    map.addLayer({
      id: 'genda-routes-line',
      type: 'line',
      source: 'genda-routes',
      paint: {
        'line-color': '#3B7DD8',
        'line-width': 5,
        'line-opacity': 0.95,
      },
      layout: { 'line-cap': 'round', 'line-join': 'round' },
    });
    return true;
  } catch {
    return false;
  }
}

const POI_KIND_SET = new Set([
  'hospital',
  'pharmacy',
  'market',
  'church',
  'mosque',
  'school',
  'fuel',
  'bank',
  'police',
  'airport',
  'hotel',
  'bus',
  'restaurant',
]);

/** Reject null/undefined before Number() — Number(null)===0 falsely looks valid. */
function validLngLat(lng, lat) {
  if (lng == null || lat == null) return false;
  const ln = Number(lng);
  const la = Number(lat);
  return Number.isFinite(ln) && Number.isFinite(la) && Math.abs(la) <= 90 && Math.abs(ln) <= 180;
}

const MOTO_SVG =
  '<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true"><path fill="#fff" d="M5 17a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zm14 0a2.5 2.5 0 1 0 0 5 2.5 2.5 0 0 0 0-5zM7.2 17.5h3.1l1.2-3.2h2.3l1.6 3.2H18l-1.4-4.2c-.2-.5-.7-.8-1.2-.8h-3.1l-.6-1.5H15V9.5H9.4c-.5 0-.9.3-1.1.7L6.8 13H5.2c-.7 0-1.2.6-1.1 1.3l.2 1.4c.1.5.5.8 1 .8h1.9z"/></svg>';
const PERSON_SVG =
  '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path fill="#fff" d="M12 12a4 4 0 1 0-4-4 4 4 0 0 0 4 4zm0 2c-3.3 0-10 1.7-10 5v2h20v-2c0-3.3-6.7-5-10-5z"/></svg>';

function pinEl(color, label, kind, title) {
  if (kind === 'rider') {
    const d = document.createElement('div');
    d.className = 'genda-moto';
    if (color) d.style.background = color;
    const busy = String(color || '').toLowerCase() === '#d97706';
    if (!busy) d.classList.add('pulse');
    d.innerHTML = MOTO_SVG;
    d.title = title || 'Moto';
    return d;
  }
  if (kind === 'passenger' || kind === 'person') {
    const wrap = document.createElement('div');
    wrap.className = 'genda-person-wrap';
    const d = document.createElement('div');
    d.className = 'genda-person';
    if (color) d.style.background = color;
    d.innerHTML = PERSON_SVG;
    d.title = title || 'Person';
    wrap.appendChild(d);
    const nm = document.createElement('div');
    nm.className = 'genda-person-label';
    nm.textContent = String(label || title || 'P').slice(0, 12);
    wrap.appendChild(nm);
    return wrap;
  }
  if (kind === 'user') {
    const d = document.createElement('div');
    d.className = 'user-dot';
    d.title = 'My GPS';
    return d;
  }
  if (POI_KIND_SET.has(kind) || title) {
    const wrap = document.createElement('div');
    wrap.className = 'genda-poi-wrap';
    const pin = document.createElement('div');
    pin.className = 'genda-pin';
    pin.style.background = color || Colors.primary;
    pin.textContent = String(label || '•').slice(0, 3);
    wrap.appendChild(pin);
    if (title) {
      const nm = document.createElement('div');
      nm.className = 'genda-poi-label';
      nm.textContent = String(title).slice(0, 28);
      wrap.appendChild(nm);
    }
    return wrap;
  }
  const d = document.createElement('div');
  d.className = 'genda-pin';
  d.style.background = color || Colors.primary;
  d.textContent = String(label || '•').slice(0, 2);
  return d;
}

/** Smooth live movement so moto / person pins glide on each GPS update. */
function animateMarkerTo(marker, lng, lat, ms = 900) {
  if (!marker || typeof marker.getLngLat !== 'function') return;
  const start = marker.getLngLat();
  if (!start) {
    marker.setLngLat([lng, lat]);
    return;
  }
  const fromLng = start.lng;
  const fromLat = start.lat;
  if (Math.abs(fromLng - lng) < 1e-7 && Math.abs(fromLat - lat) < 1e-7) return;
  const prev = marker.__gendaAnim;
  if (prev) cancelAnimationFrame(prev);
  const t0 = typeof performance !== 'undefined' ? performance.now() : Date.now();
  const step = (now) => {
    const t = typeof performance !== 'undefined' ? now : Date.now();
    const p = Math.min(1, (t - t0) / ms);
    const ease = p < 0.5 ? 2 * p * p : 1 - Math.pow(-2 * p + 2, 2) / 2;
    try {
      marker.setLngLat([fromLng + (lng - fromLng) * ease, fromLat + (lat - fromLat) * ease]);
    } catch {
      return;
    }
    if (p < 1) marker.__gendaAnim = requestAnimationFrame(step);
    else marker.__gendaAnim = null;
  };
  marker.__gendaAnim = requestAnimationFrame(step);
}

function injectPinCss() {
  if (typeof document === 'undefined' || document.getElementById('genda-maplibre-pins')) return;
  const style = document.createElement('style');
  style.id = 'genda-maplibre-pins';
  style.textContent = `
    .maplibregl-ctrl-attrib { display: none !important; }
    .genda-pin{width:28px;height:28px;border-radius:14px;color:#fff;font:800 11px/28px system-ui,sans-serif;text-align:center;box-shadow:0 2px 8px rgba(0,0,0,.28);border:2px solid #fff;cursor:pointer}
    .genda-moto{width:40px;height:40px;border-radius:20px;background:#16A34A;color:#fff;display:flex;align-items:center;justify-content:center;box-shadow:0 3px 12px rgba(0,0,0,.32);border:2.5px solid #fff;cursor:pointer}
    .genda-moto.pulse{animation:genda-pulse 1.8s ease-out infinite}
    @keyframes genda-pulse{0%{box-shadow:0 0 0 0 rgba(34,197,94,.55)}70%{box-shadow:0 0 0 16px rgba(34,197,94,0)}100%{box-shadow:0 0 0 0 rgba(34,197,94,0)}}
    .genda-person-wrap{display:flex;flex-direction:column;align-items:center;transform:translateY(-4px)}
    .genda-person{width:36px;height:36px;border-radius:18px;background:#3B7DD8;color:#fff;display:flex;align-items:center;justify-content:center;box-shadow:0 3px 10px rgba(0,0,0,.3);border:2.5px solid #fff;cursor:pointer}
    .genda-person-label{margin-top:3px;max-width:90px;padding:2px 6px;border-radius:6px;background:rgba(255,255,255,.95);color:#1A3A6B;font:700 10px/1.2 "DM Sans",system-ui,sans-serif;box-shadow:0 1px 4px rgba(0,0,0,.16);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
    .user-dot{width:18px;height:18px;border-radius:9px;background:${Colors.primary};border:3px solid #fff;box-shadow:0 0 0 6px rgba(59,125,216,.28)}
    .genda-poi-wrap{display:flex;flex-direction:column;align-items:center;transform:translateY(-6px);cursor:pointer}
    .genda-poi-label{margin-top:3px;max-width:110px;padding:2px 6px;border-radius:6px;background:rgba(255,255,255,.94);color:#1A3A6B;font:700 10px/1.2 "DM Sans",system-ui,sans-serif;box-shadow:0 1px 4px rgba(0,0,0,.18);white-space:nowrap;overflow:hidden;text-overflow:ellipsis;text-align:center}
    .genda-map-badge{position:absolute;left:8px;bottom:8px;z-index:5;background:rgba(255,255,255,.92);color:#1A3A6B;font:700 10px/1.2 "DM Sans",system-ui,sans-serif;padding:4px 8px;border-radius:8px;box-shadow:0 1px 4px rgba(0,0,0,.16);pointer-events:none}
  `;
  document.head.appendChild(style);
}

const MapView = forwardRef(function MapView(
  { style, initialRegion, region, onPress, onPanDrag, children, showsUserLocation },
  ref
) {
  const containerRef = useRef(null);
  const mapRef = useRef(null);
  const markersRef = useRef(new Map());
  const polyRef = useRef({ features: [] });
  const gpsMarkerRef = useRef(null);
  const onPressRef = useRef(onPress);
  onPressRef.current = onPress;
  const onPanDragRef = useRef(onPanDrag);
  onPanDragRef.current = onPanDrag;
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(null);
  const [mapInstance, setMapInstance] = useState(null);
  const { t } = useLanguage();

  useImperativeHandle(ref, () => ({
    animateToRegion: (next) => {
      const map = mapRef.current;
      if (!map || !next) return;
      if (!validLngLat(next.longitude, next.latitude)) return;
      const { lat, lng, zoom } = regionToCenter(next);
      if (!validLngLat(lng, lat)) return;
      map.easeTo({
        center: [lng, lat],
        zoom,
        duration: 500,
      });
    },
    fitToCoordinates: (coords, opts = {}) => {
      const map = mapRef.current;
      if (!map || !coords?.length) return;
      const bounds = new maplibregl.LngLatBounds();
      let n = 0;
      coords.forEach((c) => {
        if (!validLngLat(c?.longitude, c?.latitude)) return;
        const lng = Number(c.longitude);
        const lat = Number(c.latitude);
        bounds.extend([lng, lat]);
        n += 1;
      });
      if (!n) return;
      try {
        const canvas = map.getCanvas?.();
        const w = Number(canvas?.clientWidth) || Number(canvas?.width) || 0;
        const h = Number(canvas?.clientHeight) || Number(canvas?.height) || 0;
        if (w > 0 && h > 0 && (w < 48 || h < 48)) return;
        const pad = opts.edgePadding || {};
        const maxY = h > 0 ? Math.max(12, Math.floor(h * 0.22)) : 48;
        const maxX = w > 0 ? Math.max(12, Math.floor(w * 0.22)) : 48;
        let top = Math.min(Math.max(0, Number(pad.top) || 40), maxY);
        let right = Math.min(Math.max(0, Number(pad.right) || 40), maxX);
        let bottom = Math.min(Math.max(0, Number(pad.bottom) || 40), maxY);
        let left = Math.min(Math.max(0, Number(pad.left) || 40), maxX);
        if (h > 0 && top + bottom >= h - 24) {
          top = Math.min(20, maxY);
          bottom = Math.min(20, maxY);
        }
        if (w > 0 && left + right >= w - 24) {
          left = Math.min(20, maxX);
          right = Math.min(20, maxX);
        }
        map.fitBounds(bounds, {
          padding: { top, right, bottom, left },
          animate: opts.animated !== false,
          maxZoom: 16,
          duration: 450,
        });
      } catch {
        /* Map cannot fit within canvas — ignore */
      }
    },
  }));

  useEffect(() => {
    let cancelled = false;
    injectPinCss();
    scrubApiKeyOverlays(document);
    const start = regionToCenter(initialRegion || region);
    const el = containerRef.current;
    if (!el) return undefined;

    let map;
    let scrubObs = null;
    try {
      // Raster OpenStreetMap basemap only (CARTO) — never Google Maps
      map = new maplibregl.Map({
        container: el,
        style: GENDA_RASTER_STYLE,
        center: [start.lng, start.lat],
        zoom: start.zoom,
        attributionControl: false,
        // Avoid DEM / 3D path that surfaces null elevation values
        maxPitch: 0,
        pitchWithRotate: false,
      });
      map.addControl(new maplibregl.NavigationControl({ showCompass: false }), 'top-right');
      mapRef.current = map;
      scrubApiKeyOverlays(el.parentElement || document);
      if (typeof MutationObserver !== 'undefined') {
        scrubObs = new MutationObserver(() => scrubApiKeyOverlays(el.parentElement || document));
        scrubObs.observe(el.parentElement || document.body, { childList: true, subtree: true });
      }

      let booted = false;
      const disarmTerrain = () => {
        try {
          if (typeof map.setTerrain === 'function') map.setTerrain(null);
        } catch {
          /* ignore */
        }
      };
      const onLoad = () => {
        if (cancelled) return;
        booted = true;
        disarmTerrain();
        ensureRouteLayer(map);
        setMapInstance(map);
        setReady(true);
      };

      map.on('load', onLoad);
      map.on('style.load', () => {
        disarmTerrain();
        ensureRouteLayer(map);
      });
      map.on('styleimagemissing', (e) => {
        try {
          const id = e?.id;
          if (!id || map.hasImage(id)) return;
          map.addImage(id, { width: 1, height: 1, data: new Uint8Array(4) });
        } catch {
          /* ignore */
        }
      });
      map.on('error', (e) => {
        // Raster tiles failing — switch to OSM.org (never CARTO)
        if (cancelled) return;
        try {
          const src = String(e?.error?.url || e?.error?.message || '');
          if (/carto|api.?key/i.test(src) || !booted) {
            map.setStyle(GENDA_RASTER_STYLE_OSM);
          }
        } catch {
          if (!cancelled) setError('Map failed to load');
        }
      });
      map.on('click', (e) => {
        const fn = onPressRef.current;
        if (!fn || !e?.lngLat) return;
        fn({
          nativeEvent: {
            coordinate: { latitude: e.lngLat.lat, longitude: e.lngLat.lng },
          },
        });
      });
      map.on('dragstart', () => {
        if (typeof onPanDragRef.current === 'function') onPanDragRef.current();
      });

      const bump = () => {
        try {
          map.resize();
        } catch {
          /* ignore */
        }
      };
      [80, 250, 600, 1200].forEach((ms) => setTimeout(bump, ms));
      let ro = null;
      if (typeof ResizeObserver !== 'undefined') {
        ro = new ResizeObserver(bump);
        ro.observe(el);
      }
      map._gendaRo = ro;
    } catch (err) {
      console.error('MapLibre init failed', err);
      if (!cancelled) setError(err.message || 'Map failed to load');
    }

    return () => {
      cancelled = true;
      try {
        scrubObs?.disconnect?.();
        map?._gendaRo?.disconnect?.();
        map?.remove?.();
      } catch {
        /* ignore */
      }
      mapRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  useEffect(() => {
    if (!ready || !region || !mapRef.current) return;
    if (!validLngLat(region.longitude, region.latitude)) return;
    const { lat, lng, zoom } = regionToCenter(region);
    if (!validLngLat(lng, lat)) return;
    try {
      mapRef.current.setCenter([lng, lat]);
      mapRef.current.setZoom(zoom);
    } catch {
      /* ignore bad camera */
    }
  }, [region, ready]);

  useEffect(() => {
    if (!ready || !mapInstance || !showsUserLocation) return undefined;
    let cancelled = false;
    let handle = null;

    const draw = (coords) => {
      if (cancelled || !coords) return;
      if (!validLngLat(coords.longitude, coords.latitude)) return;
      const lng = Number(coords.longitude);
      const lat = Number(coords.latitude);
      const ll = [lng, lat];
      if (!gpsMarkerRef.current) {
        gpsMarkerRef.current = new maplibregl.Marker({
          element: pinEl(null, null, 'user'),
          anchor: 'center',
        })
          .setLngLat(ll)
          .addTo(mapInstance);
        gpsMarkerRef.current.__gendaLive = true;
        if (mapInstance.getZoom() < 16) {
          mapInstance.easeTo({ center: ll, zoom: 16, duration: 400 });
        }
      } else {
        animateMarkerTo(gpsMarkerRef.current, lng, lat, 700);
      }
    };

    (async () => {
      handle = await watchPhoneGps(draw, { timeInterval: 1200, distanceInterval: 3 });
    })();

    return () => {
      cancelled = true;
      handle?.remove?.();
      if (gpsMarkerRef.current?.__gendaAnim) {
        cancelAnimationFrame(gpsMarkerRef.current.__gendaAnim);
      }
      gpsMarkerRef.current?.remove?.();
      gpsMarkerRef.current = null;
    };
  }, [ready, mapInstance, showsUserLocation]);

  const ctx = useMemo(
    () => ({
      map: mapInstance,
      engine: 'maplibre',
      ready: ready && !!mapInstance,
      markersRef,
      polyRef,
      ensureRouteLayer,
    }),
    [ready, mapInstance]
  );

  return (
    <MapCtx.Provider value={ctx}>
      <View style={[styles.wrap, style]}>
        <View ref={containerRef} style={styles.mapHost} collapsable={false} />
        <View style={styles.badge} pointerEvents="none">
          <Text style={styles.badgeText}>{MAP_BRAND.badge}</Text>
        </View>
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

export function Marker({
  coordinate,
  title,
  description,
  pinColor,
  onPress,
  kind,
  label,
}) {
  const ctx = useContext(MapCtx);
  const id = useRef(`m-${Math.random().toString(36).slice(2)}`).current;
  const markerRef = useRef(null);
  const onPressRef = useRef(onPress);
  onPressRef.current = onPress;

  const hasCoord = !!(
    coordinate && validLngLat(coordinate.longitude, coordinate.latitude)
  );

  useEffect(() => {
    if (!ctx?.ready || !ctx.map || !hasCoord || !coordinate) return undefined;
    const lng = Number(coordinate.longitude);
    const lat = Number(coordinate.latitude);
    const map = ctx.map;
    const color = pinColor || Colors.primary;
    const liveKind = kind === 'rider' || kind === 'passenger' || kind === 'person' || kind === 'user';
    let marker;
    try {
      marker = new maplibregl.Marker({
        element: pinEl(
          color,
          label ||
            (kind === 'pickup'
              ? 'A'
              : kind === 'drop'
                ? 'B'
                : kind === 'passenger' || kind === 'person'
                  ? 'P'
                  : kind === 'rider'
                    ? ''
                    : '•'),
          kind,
          title
        ),
        anchor:
          POI_KIND_SET.has(kind) || kind === 'passenger' || kind === 'person' || title
            ? 'bottom'
            : 'center',
      }).setLngLat([lng, lat]);
    } catch {
      return undefined;
    }

    const tip = [title, description].filter(Boolean).join('\n');
    if (tip) {
      marker.setPopup(new maplibregl.Popup({ offset: 18 }).setText(tip));
    }
    marker.getElement().addEventListener('click', (e) => {
      e.stopPropagation();
      const ll = marker.getLngLat();
      onPressRef.current?.({
        nativeEvent: {
          coordinate: { latitude: ll?.lat ?? lat, longitude: ll?.lng ?? lng },
        },
      });
    });
    marker.addTo(map);
    markerRef.current = marker;
    marker.__gendaLive = liveKind;
    ctx.markersRef.current.set(id, marker);
    return () => {
      if (marker.__gendaAnim) cancelAnimationFrame(marker.__gendaAnim);
      marker.remove();
      ctx.markersRef.current.delete(id);
      markerRef.current = null;
    };
    // Recreate only when style/identity changes — live coords update via animate below
  }, [ctx?.ready, ctx?.map, hasCoord, pinColor, title, description, kind, label, id]);

  useEffect(() => {
    if (!markerRef.current || !coordinate) return;
    if (!validLngLat(coordinate.longitude, coordinate.latitude)) return;
    const lng = Number(coordinate.longitude);
    const lat = Number(coordinate.latitude);
    try {
      if (markerRef.current.__gendaLive) animateMarkerTo(markerRef.current, lng, lat, 850);
      else markerRef.current.setLngLat([lng, lat]);
    } catch {
      /* ignore */
    }
  }, [coordinate?.latitude, coordinate?.longitude]);

  return null;
}

export function Polyline({
  coordinates = [],
  strokeColor = Colors.primary,
  strokeWidth = 5,
  dashed = false,
}) {
  const ctx = useContext(MapCtx);
  const id = useRef(`p-${Math.random().toString(36).slice(2)}`).current;
  const pathKey = coordinates.map((c) => `${c.latitude},${c.longitude}`).join('|');

  useEffect(() => {
    if (!ctx?.ready || !ctx.map || coordinates.length < 2) return undefined;
    const map = ctx.map;
    const bag = ctx.polyRef.current;

    const safeCoords = coordinates
      .filter((c) => validLngLat(c?.longitude, c?.latitude))
      .map((c) => [Number(c.longitude), Number(c.latitude)]);
    if (safeCoords.length < 2) return undefined;

    const feature = {
      type: 'Feature',
      properties: {
        id,
        color: strokeColor,
        width: strokeWidth,
        dashed: !!dashed,
      },
      geometry: {
        type: 'LineString',
        coordinates: safeCoords,
      },
    };

    const paint = () => {
      if (!ensureRouteLayer(map)) return false;
      bag.features = [...(bag.features || []).filter((f) => f.properties?.id !== id), feature];
      try {
        const src = map.getSource('genda-routes');
        if (src) src.setData({ type: 'FeatureCollection', features: bag.features });
        return true;
      } catch {
        return false;
      }
    };

    paint();
    // Always re-paint after style reload (raster fallback / theme swap).
    const onStyle = () => {
      paint();
    };
    map.on('style.load', onStyle);

    return () => {
      map.off('style.load', onStyle);
      bag.features = (bag.features || []).filter((f) => f.properties?.id !== id);
      try {
        if (ensureRouteLayer(map)) {
          const s = map.getSource('genda-routes');
          if (s) s.setData({ type: 'FeatureCollection', features: bag.features });
        }
      } catch {
        /* ignore */
      }
    };
  }, [ctx?.ready, ctx?.map, pathKey, strokeColor, strokeWidth, dashed, id]);

  return null;
}

export default MapView;
export const PROVIDER_GOOGLE = undefined;

const styles = StyleSheet.create({
  wrap: {
    flex: 1,
    overflow: 'hidden',
    backgroundColor: Colors.background,
    position: 'relative',
    minHeight: 220,
    width: '100%',
    height: '100%',
  },
  mapHost: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
  },
  badge: {
    position: 'absolute',
    left: 8,
    bottom: 8,
    zIndex: 5,
    backgroundColor: 'rgba(255,255,255,0.92)',
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  badgeText: {
    color: Colors.onSurface,
    fontSize: 10,
    fontWeight: '700',
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 3,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(244,248,253,0.78)',
  },
  overlayText: {
    color: Colors.onSurface,
    fontWeight: '700',
    fontSize: 14,
  },
});
