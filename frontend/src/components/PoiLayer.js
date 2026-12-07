import React from 'react';
import { Marker } from './MapView';
import { poiColor, poiGlyph } from '../constants/poiKinds';

/**
 * Named place signs on the map (hospital, church, airport, …).
 */
export default function PoiLayer({ places = [], onSelect, max = 48 }) {
  return places.slice(0, max).map((p) => {
    const lat = Number(p.latitude);
    const lng = Number(p.longitude);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
    const kind = p.kind || 'market';
    const key = String(p.id || `${kind}-${p.name}-${lat}-${lng}`);
    const glyph = p.glyph || poiGlyph(kind);
    const color = p.color || poiColor(kind);
    return (
      <Marker
        key={key}
        coordinate={{ latitude: lat, longitude: lng }}
        title={p.name || undefined}
        description={p.summary || kind}
        pinColor={color}
        kind={kind}
        label={glyph}
        onPress={() => {
          try {
            onSelect?.(p);
          } catch {
            /* never let a place tap kill the app */
          }
        }}
      />
    );
  });
}
