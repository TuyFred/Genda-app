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
import { STREET_TILE } from '../constants/mapTiles';
import { Colors } from '../constants/brand';
import { LEAFLET_CSS, LEAFLET_JS } from './map/leafletInline';

/**
 * Android/iOS map via WebView + Leaflet (same engine as web).
 * Avoids react-native-maps UrlTile crashes that force-quit the APK on Map / Book.
 */

const MapCtx = createContext(null);

function regionToZoom(region) {
  if (!region) return 8;
  const latDelta = Number(region.latitudeDelta) || 0.05;
  return Math.max(7, Math.min(19, Math.round(Math.log2(360 / latDelta))));
}

function buildHtml(initialRegion) {
  const lat = Number(initialRegion?.latitude ?? -1.94);
  const lng = Number(initialRegion?.longitude ?? 29.87);
  const zoom = regionToZoom(initialRegion);
  const primary = STREET_TILE.leaflet;
  const fallback = STREET_TILE.fallbackLeaflet;
  const osm = STREET_TILE.osmLeaflet;
  const maxZ = STREET_TILE.maxZoom;
  const minZ = STREET_TILE.minZoom;
  // Prevent embedded Leaflet from terminating the HTML script tag early
  const leafletJs = String(LEAFLET_JS).replace(/<\/script/gi, '<\\/script');
  const leafletCss = String(LEAFLET_CSS).replace(/<\/style/gi, '<\\/style');

  return `<!DOCTYPE html>
<html><head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no"/>
<style>
html,body,#map{margin:0;padding:0;height:100%;width:100%;background:#E8EEF8}
${leafletCss}
.genda-pin{background:transparent!important;border:0!important}
.genda-pin-inner{width:28px;height:28px;border-radius:14px;color:#fff;font:800 11px/28px system-ui,sans-serif;text-align:center;box-shadow:0 2px 8px rgba(0,0,0,.28);border:2px solid #fff}
.user-dot{width:16px;height:16px;border-radius:8px;background:#2563EB;border:3px solid #fff;box-shadow:0 0 0 6px rgba(37,99,235,.2)}
</style>
</head><body>
<div id="map"></div>
<script>${leafletJs}</script>
<script>
(function(){
  var map=L.map('map',{zoomControl:true,attributionControl:false,maxZoom:${maxZ},minZoom:${minZ}}).setView([${lat},${lng}],${zoom});
  var primary=L.tileLayer(${JSON.stringify(primary)},{maxZoom:${maxZ},minZoom:${minZ},subdomains:'abc'}).addTo(map);
  var fb=false;
  primary.on('tileerror',function(){
    if(fb) return; fb=true;
    L.tileLayer(${JSON.stringify(fallback)},{maxZoom:${maxZ},minZoom:${minZ},subdomains:'abcd'}).addTo(map);
    L.tileLayer(${JSON.stringify(osm)},{maxZoom:${maxZ},minZoom:${minZ},subdomains:'abc'}).addTo(map);
  });
  var markers={};
  var polys={};
  var userMarker=null;

  function post(type,payload){
    try{
      if(window.ReactNativeWebView) window.ReactNativeWebView.postMessage(JSON.stringify(Object.assign({type:type},payload||{})));
    }catch(e){}
  }

  map.on('click',function(e){
    if(!e||!e.latlng) return;
    post('press',{latitude:e.latlng.lat,longitude:e.latlng.lng});
  });

  function pinHtml(color,label){
    var g=(label||'•').toString().slice(0,2);
    return '<div class="genda-pin-inner" style="background:'+(color||'#0A2A6B')+'">'+g+'</div>';
  }

  window.GendaMap={
    setView:function(lat,lng,zoom,animate){
      map.setView([lat,lng],zoom||map.getZoom(),{animate:!!animate});
    },
    fit:function(points){
      if(!points||points.length<1) return;
      var b=L.latLngBounds(points.map(function(p){return [p.latitude,p.longitude]}));
      map.fitBounds(b,{padding:[48,48],animate:true});
    },
    syncMarkers:function(list){
      var seen={};
      (list||[]).forEach(function(m){
        if(!m||!m.id||m.latitude==null||m.longitude==null) return;
        seen[m.id]=1;
        var latlng=[m.latitude,m.longitude];
        var icon=L.divIcon({className:'genda-pin',html:pinHtml(m.color,m.label),iconSize:[28,28],iconAnchor:[14,14]});
        if(markers[m.id]){
          markers[m.id].setLatLng(latlng);
          markers[m.id].setIcon(icon);
        }else{
          var mk=L.marker(latlng,{icon:icon}).addTo(map);
          mk.on('click',function(ev){
            L.DomEvent.stopPropagation(ev);
            post('markerPress',{id:m.id,latitude:m.latitude,longitude:m.longitude});
          });
          if(m.title) mk.bindPopup(String(m.title));
          markers[m.id]=mk;
        }
      });
      Object.keys(markers).forEach(function(id){
        if(!seen[id]){ markers[id].remove(); delete markers[id]; }
      });
    },
    syncPolys:function(list){
      var seen={};
      (list||[]).forEach(function(p){
        if(!p||!p.id||!p.coords||p.coords.length<2) return;
        seen[p.id]=1;
        var latlngs=p.coords.map(function(c){return [c.latitude,c.longitude]});
        if(polys[p.id]){
          polys[p.id].setLatLngs(latlngs);
          polys[p.id].setStyle({color:p.color||'#16A34A',weight:p.width||6,opacity:p.dashed?0.55:0.95,dashArray:p.dashed?'8 10':null});
        }else{
          polys[p.id]=L.polyline(latlngs,{
            color:p.color||'#16A34A',weight:p.width||6,opacity:p.dashed?0.55:0.95,
            lineCap:'round',lineJoin:'round',dashArray:p.dashed?'8 10':null
          }).addTo(map);
        }
      });
      Object.keys(polys).forEach(function(id){
        if(!seen[id]){ polys[id].remove(); delete polys[id]; }
      });
    },
    setUser:function(lat,lng,show){
      if(!show){
        if(userMarker){ userMarker.remove(); userMarker=null; }
        return;
      }
      var ll=[lat,lng];
      var icon=L.divIcon({className:'genda-pin',html:'<div class="user-dot"></div>',iconSize:[16,16],iconAnchor:[8,8]});
      if(userMarker) userMarker.setLatLng(ll);
      else userMarker=L.marker(ll,{icon:icon,interactive:false}).addTo(map);
    }
  };

  post('ready',{});
  setTimeout(function(){ map.invalidateSize(); },120);
  setTimeout(function(){ map.invalidateSize(); },500);
})();
</script>
</body></html>`;
}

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
  const markersMap = useRef(new Map());
  const polysMap = useRef(new Map());
  const markerHandlers = useRef(new Map());
  const onPressRef = useRef(onPress);
  const userLocRef = useRef(null);
  onPressRef.current = onPress || onLongPress || onPoiClick;

  const html = useMemo(() => buildHtml(initialRegion || region), []);

  const run = useCallback((js) => {
    if (!webRef.current || !readyRef.current) return;
    try {
      webRef.current.injectJavaScript(`${js}; true;`);
    } catch {
      /* ignore */
    }
  }, []);

  const flush = useCallback(() => {
    if (!readyRef.current) return;
    const markers = Array.from(markersMap.current.values());
    const polys = Array.from(polysMap.current.values());
    run(`window.GendaMap&&window.GendaMap.syncMarkers(${JSON.stringify(markers)})`);
    run(`window.GendaMap&&window.GendaMap.syncPolys(${JSON.stringify(polys)})`);
    const u = userLocRef.current;
    if (showsUserLocation && u) {
      run(
        `window.GendaMap&&window.GendaMap.setUser(${u.latitude},${u.longitude},true)`
      );
    } else {
      run(`window.GendaMap&&window.GendaMap.setUser(0,0,false)`);
    }
  }, [run, showsUserLocation]);

  useImperativeHandle(ref, () => ({
    animateToRegion: (next) => {
      if (!next) return;
      const zoom = regionToZoom(next);
      run(
        `window.GendaMap&&window.GendaMap.setView(${Number(next.latitude)},${Number(next.longitude)},${zoom},true)`
      );
    },
    fitToCoordinates: (coords) => {
      if (!coords?.length) return;
      run(`window.GendaMap&&window.GendaMap.fit(${JSON.stringify(coords)})`);
    },
  }));

  useEffect(() => {
    if (!ready || !region) return;
    const zoom = regionToZoom(region);
    run(
      `window.GendaMap&&window.GendaMap.setView(${Number(region.latitude)},${Number(region.longitude)},${zoom},false)`
    );
  }, [region?.latitude, region?.longitude, region?.latitudeDelta, ready, run]);

  // Lightweight GPS pin (WebView map); does not drive booking logic.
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
        /* GPS optional for map display */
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
    () => ({
      ready,
      upsertMarker,
      removeMarker,
      upsertPoly,
      removePoly,
    }),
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
      <View style={[styles.wrap, style]}>
        <WebView
          ref={webRef}
          originWhitelist={['*']}
          source={{ html }}
          style={styles.web}
          onMessage={onMessage}
          onError={() => setError('Map failed to load')}
          onHttpError={() => setError('Map failed to load')}
          javaScriptEnabled
          domStorageEnabled
          allowFileAccess
          mixedContentMode="always"
          setSupportMultipleWindows={false}
          androidLayerType={Platform.OS === 'android' ? 'hardware' : undefined}
          nestedScrollEnabled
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
        {children}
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
        color: pinColor || '#0A2A6B',
        label: label || (kind === 'pickup' ? 'A' : kind === 'drop' ? 'B' : '•'),
        title: title || description || '',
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
  strokeColor = '#16A34A',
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
    backgroundColor: Colors.primarySoft,
    position: 'relative',
    minHeight: 180,
  },
  web: {
    flex: 1,
    backgroundColor: 'transparent',
  },
  overlay: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(232,238,248,0.75)',
  },
  overlayText: {
    color: Colors.onSurface,
    fontWeight: '700',
    fontSize: 14,
  },
});
