import { useEffect, useState } from 'react';
import { Platform } from 'react-native';
import { mapsApi } from '../services/api';
import { roundCoord } from '../utils/placeAddress';
import { fetchNearbyFromOsm } from '../utils/nearbyOsm';

/**
 * Nearby POIs for map chips. On flaky mobile networks, skip OSM fallback
 * (it often hangs and makes Map/Book feel frozen).
 */
export default function useNearbyPlaces(coords) {
  const [places, setPlaces] = useState([]);
  const lat = coords ? roundCoord(coords.latitude) : null;
  const lng = coords ? roundCoord(coords.longitude) : null;

  useEffect(() => {
    if (lat == null || lng == null) return undefined;
    let cancelled = false;
    const id = setTimeout(async () => {
      try {
        const { data } = await mapsApi.nearby(lat, lng);
        const fromApi = data?.data?.places || [];
        if (!cancelled) setPlaces(fromApi);
        if (fromApi.length || Platform.OS !== 'web') return;
      } catch {
        if (Platform.OS !== 'web') {
          if (!cancelled) setPlaces([]);
          return;
        }
      }
      if (Platform.OS !== 'web') return;
      try {
        const fromOsm = await fetchNearbyFromOsm(lat, lng);
        if (!cancelled) setPlaces(fromOsm);
      } catch {
        if (!cancelled) setPlaces([]);
      }
    }, 500);
    return () => {
      cancelled = true;
      clearTimeout(id);
    };
  }, [lat, lng]);

  return places;
}
