import { useEffect, useState } from 'react';
import { mapsApi } from '../services/api';
import { roundCoord } from '../utils/placeAddress';
import { fetchNearbyFromOsm } from '../utils/nearbyOsm';

/**
 * Nearby named places (hospital, church, airport, …) for map signs.
 * Tries GENDA API first, then OpenStreetMap Overpass as fallback.
 */
export default function useNearbyPlaces(coords) {
  const [places, setPlaces] = useState([]);
  const lat = coords ? roundCoord(coords.latitude) : null;
  const lng = coords ? roundCoord(coords.longitude) : null;

  useEffect(() => {
    if (lat == null || lng == null) return undefined;
    let cancelled = false;
    const id = setTimeout(async () => {
      let fromApi = [];
      try {
        const { data } = await mapsApi.nearby(lat, lng);
        fromApi = data?.data?.places || [];
        if (!cancelled && fromApi.length) setPlaces(fromApi);
      } catch {
        /* fall through to OSM */
      }
      if (cancelled) return;
      if (fromApi.length >= 8) return;
      try {
        const fromOsm = await fetchNearbyFromOsm(lat, lng);
        if (cancelled) return;
        if (fromOsm.length) {
          // Prefer API rows when present; merge unique OSM names
          const seen = new Set(fromApi.map((p) => `${p.kind}:${String(p.name || '').toLowerCase()}`));
          const merged = [...fromApi];
          for (const p of fromOsm) {
            const key = `${p.kind}:${String(p.name || '').toLowerCase()}`;
            if (seen.has(key)) continue;
            seen.add(key);
            merged.push(p);
          }
          setPlaces(merged);
        } else if (!fromApi.length) {
          setPlaces([]);
        }
      } catch {
        if (!cancelled && !fromApi.length) setPlaces([]);
      }
    }, 220);
    return () => {
      cancelled = true;
      clearTimeout(id);
    };
  }, [lat, lng]);

  return places;
}
