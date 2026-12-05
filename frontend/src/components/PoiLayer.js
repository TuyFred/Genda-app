import React from 'react';
import { Marker } from './MapView';

/**
 * Nearby place pins. Only pass props that react-native-maps Marker supports
 * on Android — unknown props have caused native crashes on some devices.
 */
export default function PoiLayer({ places = [], onSelect }) {
  return places.map((p) => {
    const lat = Number(p.latitude);
    const lng = Number(p.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    const key = String(p.id || `${p.kind}-${p.name}-${lat}-${lng}`);
    return (
      <Marker
        key={key}
        coordinate={{ latitude: lat, longitude: lng }}
        title={p.name || undefined}
        description={p.summary || p.kind || undefined}
        pinColor={p.color || '#EA580C'}
        tracksViewChanges={false}
        onPress={() => {
          try {
            onSelect?.(p);
          } catch {
            /* never let a place tap kill the APK */
          }
        }}
      />
    );
  });
}
