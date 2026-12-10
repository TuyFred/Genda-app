import { useEffect, useRef, useState } from 'react';
import { mapsApi } from '../services/api';
import { roundCoord } from '../utils/placeAddress';
import { fetchNearbyFromOsm } from '../utils/nearbyOsm';

/**
 * Nearby named places for map signs.
 * Coarse grid (~1.1 km) so moving GPS / trip follow does not spam Overpass.
 */
export default function useNearbyPlaces(coords) {
  const [places, setPlaces] = useState([]);
  // Coarser than roundCoord(3) so TrackRide follow does not refetch every ~100m
  const lat = coords != null && Number.isFinite(Number(coords.latitude))
    ? Math.round(Number(coords.latitude) * 100) / 100
    : null;
  const lng = coords != null && Number.isFinite(Number(coords.longitude))
    ? Math.round(Number(coords.longitude) * 100) / 100
    : null;
  const lastFetchAt = useRef(0);

  useEffect(() => {
    if (lat == null || lng == null) return undefined;
    let cancelled = false;
    const id = setTimeout(async () => {
      const now = Date.now();
      // Min 45s between Overpass/API place fetches for the same coarse cell
      if (now - lastFetchAt.current < 45000 && places.length) return;
      lastFetchAt.current = now;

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
    }, 400);
    return () => {
      cancelled = true;
      clearTimeout(id);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- places.length only for skip
  }, [lat, lng]);

  return places;
}
