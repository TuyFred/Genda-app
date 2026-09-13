import { useEffect, useState } from 'react';
import { mapsApi } from '../services/api';
import { roundCoord } from '../utils/placeAddress';
import { fetchNearbyFromOsm } from '../utils/nearbyOsm';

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
        if (fromApi.length) {
          if (!cancelled) setPlaces(fromApi);
          return;
        }
      } catch {
        /* live API may not have /maps/nearby yet */
      }
      try {
        const fromOsm = await fetchNearbyFromOsm(lat, lng);
        if (!cancelled) setPlaces(fromOsm);
      } catch {
        if (!cancelled) setPlaces([]);
      }
    }, 350);
    return () => {
      cancelled = true;
      clearTimeout(id);
    };
  }, [lat, lng]);

  return places;
}
