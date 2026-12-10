import React, {
  createContext,
  forwardRef,
  useCallback,
  useContext,
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
} from 'react';
import { View, Text, StyleSheet, Platform } from 'react-native';
import { WebView } from 'react-native-webview';
import { Colors } from '../constants/brand';
import { buildMapLibreHtml, regionToZoom } from './map/buildMapLibreHtml';

/**
 * Android/iOS map: MapLibre GL JS inside WebView + OpenFreeMap / OSM tiles.
 * Works in Expo Go (no native MapLibre module required).
 * Stack: MapLibre · OpenStreetMap · Expo Location · Socket.IO · OSRM · Nominatim
 */

const MapCtx = createContext(null);

const MapView = forwardRef(function MapView(
  {
    style,
    initialRegion,
    region,
    onPress,
    onLongPress,
    onPoiClick,
    children,
    showsUserLocation,
  },
  ref
) {
  const webRef = useRef(null);
  const readyRef = useRef(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState(null);
  const [box, setBox] = useState({ width: 0, height: 0 });
  const boxRef = useRef({ width: 0, height: 0 });
  const markersMap = useRef(new Map());
  const polysMap = useRef(new Map());
  const markerHandlers = useRef(new Map());
  const onPressRef = useRef(onPress);
  const userLocRef = useRef(null);
  onPressRef.current = onPress || onLongPress || onPoiClick;

  const html = useMemo(() => buildMapLibreHtml(initialRegion || region), []);

  const run = useCallback((js) => {
    if (!webRef.current || !readyRef.current) return;
    try {
      webRef.current.injectJavaScript(`${js}; true;`);
    } catch {
      /* ignore */
    }
  }, []);

  const bumpSize = useCallback(
    (width, height) => {
      if (!(width > 0 && height > 0)) return;
      run(`window.GendaMap&&window.GendaMap.resize(${Math.round(width)},${Math.round(height)})`);
    },
    [run]
  );

  const flush = useCallback(() => {
    if (!readyRef.current) return;
    const markers = Array.from(markersMap.current.values());
    const polys = Array.from(polysMap.current.values());
    run(`window.GendaMap&&window.GendaMap.syncMarkers(${JSON.stringify(markers)})`);
    run(`window.GendaMap&&window.GendaMap.syncPolys(${JSON.stringify(polys)})`);
    const u = userLocRef.current;
    if (showsUserLocation && u) {
      run(`window.GendaMap&&window.GendaMap.setUser(${u.latitude},${u.longitude},true)`);
    } else {
      run(`window.GendaMap&&window.GendaMap.setUser(0,0,false)`);
    }
  }, [run, showsUserLocation]);

  useImperativeHandle(ref, () => ({
    animateToRegion: (next) => {
      if (!next) return;
      const lat = Number(next.latitude);
      const lng = Number(next.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
      const zoom = regionToZoom(next);
      run(`window.GendaMap&&window.GendaMap.setView(${lat},${lng},${zoom},true)`);
    },
    fitToCoordinates: (coords) => {
      if (!coords?.length) return;
      const clean = coords
        .map((c) => ({
          latitude: Number(c?.latitude),
          longitude: Number(c?.longitude),
        }))
        .filter((c) => Number.isFinite(c.latitude) && Number.isFinite(c.longitude));
      if (!clean.length) return;
      run(`window.GendaMap&&window.GendaMap.fit(${JSON.stringify(clean)})`);
    },
  }));

  useEffect(() => {
    if (!ready || !region) return;
    const lat = Number(region.latitude);
    const lng = Number(region.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
    const zoom = regionToZoom(region);
    run(`window.GendaMap&&window.GendaMap.setView(${lat},${lng},${zoom},false)`);
  }, [region?.latitude, region?.longitude, region?.latitudeDelta, ready, run]);

  useEffect(() => {
    if (!ready || !showsUserLocation) {
      userLocRef.current = null;
      flush();
      return undefined;
    }
    let cancelled = false;
    let handle = null;
    (async () => {
      try {
        const { watchPhoneGps } = require('../utils/gps');
        handle = await watchPhoneGps((coords) => {
          if (cancelled || !coords) return;
          userLocRef.current = coords;
          run(
            `window.GendaMap&&window.GendaMap.setUser(${coords.latitude},${coords.longitude},true)`
          );
        }, { timeInterval: 3000, distanceInterval: 10 });
      } catch {
        /* GPS optional */
      }
    })();
    return () => {
      cancelled = true;
      handle?.remove?.();
    };
  }, [ready, showsUserLocation, run, flush]);

  const upsertMarker = useCallback(
    (id, data, onMarkerPress) => {
      markersMap.current.set(id, data);
      if (onMarkerPress) markerHandlers.current.set(id, onMarkerPress);
      else markerHandlers.current.delete(id);
      flush();
    },
    [flush]
  );

  const removeMarker = useCallback(
    (id) => {
      markersMap.current.delete(id);
      markerHandlers.current.delete(id);
      flush();
    },
    [flush]
  );

  const upsertPoly = useCallback(
    (id, data) => {
      polysMap.current.set(id, data);
      flush();
    },
    [flush]
  );

  const removePoly = useCallback(
    (id) => {
      polysMap.current.delete(id);
      flush();
    },
    [flush]
  );

  const ctx = useMemo(
    () => ({ ready, upsertMarker, removeMarker, upsertPoly, removePoly }),
    [ready, upsertMarker, removeMarker, upsertPoly, removePoly]
  );

  const onMessage = (event) => {
    let msg;
    try {
      msg = JSON.parse(event?.nativeEvent?.data || '{}');
    } catch {
      return;
    }
    if (msg.type === 'ready') {
      readyRef.current = true;
      setReady(true);
      setError(null);
      flush();
      const b = boxRef.current;
      if (b.width > 0 && b.height > 0) bumpSize(b.width, b.height);
      else run('window.GendaMap&&window.GendaMap.resize(window.innerWidth||320,window.innerHeight||480)');
      return;
    }
    if (msg.type === 'error') {
      setError('Map failed to load — check connection');
      return;
    }
    if (msg.type === 'press') {
      const lat = Number(msg.latitude);
      const lng = Number(msg.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
      try {
        onPressRef.current?.({
          nativeEvent: { coordinate: { latitude: lat, longitude: lng } },
        });
      } catch {
        /* never crash host */
      }
      return;
    }
    if (msg.type === 'markerPress') {
      const fn = markerHandlers.current.get(msg.id);
      try {
        fn?.({
          nativeEvent: {
            coordinate: {
              latitude: Number(msg.latitude),
              longitude: Number(msg.longitude),
            },
          },
        });
      } catch {
        /* ignore */
      }
    }
  };

  return (
    <MapCtx.Provider value={ctx}>
      <View
        style={[styles.wrap, style]}
        onLayout={(e) => {
          const { width, height } = e.nativeEvent.layout || {};
          if (!(width > 0 && height > 0)) return;
          boxRef.current = { width, height };
          setBox((prev) =>
            prev.width === width && prev.height === height ? prev : { width, height }
          );
          bumpSize(width, height);
        }}
      >
        <WebView
          ref={webRef}
          originWhitelist={['*']}
          source={{
            html,
            baseUrl: 'https://tiles.openfreemap.org/',
          }}
          style={[
            styles.web,
            box.width > 0 && box.height > 0
              ? { width: box.width, height: box.height }
              : StyleSheet.absoluteFillObject,
          ]}
          onMessage={onMessage}
          onLoadEnd={() => {
            if (box.width > 0 && box.height > 0) bumpSize(box.width, box.height);
            else run('window.GendaMap&&window.GendaMap.resize(window.innerWidth,window.innerHeight)');
          }}
          onError={() => setError('Map failed to load — check connection')}
          onHttpError={() => setError('Map failed to load — check connection')}
          javaScriptEnabled
          domStorageEnabled
          allowFileAccess
          allowUniversalAccessFromFileURLs
          mixedContentMode="always"
          thirdPartyCookiesEnabled
          sharedCookiesEnabled
          cacheEnabled
          setSupportMultipleWindows={false}
          androidLayerType={Platform.OS === 'android' ? 'hardware' : undefined}
          nestedScrollEnabled
          scrollEnabled={false}
          showsHorizontalScrollIndicator={false}
          showsVerticalScrollIndicator={false}
        />
        {!ready && !error ? (
          <View style={styles.overlay} pointerEvents="none">
            <Text style={styles.overlayText}>Loading map…</Text>
          </View>
        ) : null}
        {error ? (
          <View style={styles.overlay}>
            <Text style={styles.overlayText}>{error}</Text>
          </View>
        ) : null}
        <View style={styles.childrenHost} pointerEvents="box-none">
          {children}
        </View>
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
  const id = useRef(`m-${Math.random().toString(36).slice(2, 9)}`).current;

  useEffect(() => {
    if (!ctx || !coordinate) return undefined;
    const lat = Number(coordinate.latitude);
    const lng = Number(coordinate.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return undefined;
    ctx.upsertMarker(
      id,
      {
        id,
        latitude: lat,
        longitude: lng,
        color: pinColor || Colors.primaryDeep,
        kind: kind || 'pin',
        label:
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
        title: title || '',
        description: description || '',
      },
      onPress
    );
    return () => ctx.removeMarker(id);
  }, [
    ctx,
    id,
    coordinate?.latitude,
    coordinate?.longitude,
    pinColor,
    title,
    description,
    kind,
    label,
    onPress,
  ]);

  return null;
}

export function Polyline({
  coordinates = [],
  strokeColor = Colors.primary,
  strokeWidth = 6,
  dashed = false,
}) {
  const ctx = useContext(MapCtx);
  const id = useRef(`p-${Math.random().toString(36).slice(2, 9)}`).current;
  const pathKey = coordinates.map((c) => `${c.latitude},${c.longitude}`).join('|');

  useEffect(() => {
    if (!ctx || coordinates.length < 2) return undefined;
    ctx.upsertPoly(id, {
      id,
      coords: coordinates.map((c) => ({
        latitude: Number(c.latitude),
        longitude: Number(c.longitude),
      })),
      color: strokeColor,
      width: strokeWidth,
      dashed: !!dashed,
    });
    return () => ctx.removePoly(id);
  }, [ctx, id, pathKey, strokeColor, strokeWidth, dashed]);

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
  },
  web: { backgroundColor: Colors.background },
  childrenHost: {
    ...StyleSheet.absoluteFillObject,
    zIndex: 2,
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
