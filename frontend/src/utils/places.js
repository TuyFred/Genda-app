import { mapsApi } from '../services/api';

/**
 * Places across Rwanda (cities, districts, Kigali sectors/cells).
 * Used with OpenStreetMap search for pickup / destination.
 */
export const RWANDA_PLACES = [
  { name: 'Kigali Convention Centre', area: 'Kigali', sector: 'Kimihurura', latitude: -1.9545, longitude: 30.0936 },
  { name: 'Kimironko', area: 'Kigali', sector: 'Kimironko', latitude: -1.9368, longitude: 30.1305 },
  { name: 'Remera', area: 'Kigali', sector: 'Remera', latitude: -1.9570, longitude: 30.1120 },
  { name: 'Kacyiru', area: 'Kigali', sector: 'Kacyiru', latitude: -1.9440, longitude: 30.0920 },
  { name: 'Nyarutarama', area: 'Kigali', sector: 'Remera', latitude: -1.9320, longitude: 30.1125 },
  { name: 'Gisozi', area: 'Kigali', sector: 'Gisozi', latitude: -1.9205, longitude: 30.0870 },
  { name: 'Nyabugogo', area: 'Kigali', sector: 'Muhima', latitude: -1.9395, longitude: 30.0445 },
  { name: 'Nyamirambo', area: 'Kigali', sector: 'Nyamirambo', latitude: -1.9805, longitude: 30.0440 },
  { name: 'Kicukiro', area: 'Kigali', sector: 'Kicukiro', latitude: -1.9820, longitude: 30.1010 },
  { name: 'Kanombe', area: 'Kigali', sector: 'Kanombe', latitude: -1.9685, longitude: 30.1420 },
  { name: 'Kigali International Airport', area: 'Kigali', sector: 'Kanombe', latitude: -1.9686, longitude: 30.1395 },
  { name: 'Downtown Kigali', area: 'Kigali', sector: 'Nyarugenge', latitude: -1.9536, longitude: 30.0605 },
  { name: 'Muhima', area: 'Kigali', sector: 'Muhima', latitude: -1.9450, longitude: 30.0550 },
  { name: 'Gikondo', area: 'Kigali', sector: 'Gikondo', latitude: -1.9750, longitude: 30.0750 },
  { name: 'Kimisagara', area: 'Kigali', sector: 'Kimisagara', latitude: -1.9600, longitude: 30.0400 },
  { name: 'Gatenga', area: 'Kigali', sector: 'Kicukiro', latitude: -1.9900, longitude: 30.0950 },
  { name: 'Kibagabaga', area: 'Kigali', sector: 'Kimironko', latitude: -1.9350, longitude: 30.1200 },
  { name: 'Kinyinya', area: 'Kigali', sector: 'Kinyinya', latitude: -1.9100, longitude: 30.1000 },
  { name: 'Kabeza', area: 'Kigali', sector: 'Kanombe', latitude: -1.9700, longitude: 30.1300 },
  { name: 'Kabuga', area: 'Kigali', sector: 'Ndera', latitude: -1.9450, longitude: 30.1650 },
  { name: 'Masaka', area: 'Kigali', sector: 'Masaka', latitude: -2.0000, longitude: 30.1500 },
  { name: 'Musanze', area: 'Northern', sector: 'Muhoza', latitude: -1.4990, longitude: 29.6350 },
  { name: 'Ruhengeri', area: 'Northern', sector: 'Muhoza', latitude: -1.4998, longitude: 29.6340 },
  { name: 'Rubavu', area: 'Western', sector: 'Gisenyi', latitude: -1.7020, longitude: 29.2560 },
  { name: 'Gisenyi', area: 'Western', sector: 'Gisenyi', latitude: -1.7028, longitude: 29.2564 },
  { name: 'Huye', area: 'Southern', sector: 'Ngoma', latitude: -2.5967, longitude: 29.7394 },
  { name: 'Butare', area: 'Southern', sector: 'Ngoma', latitude: -2.5960, longitude: 29.7380 },
  { name: 'Muhanga', area: 'Southern', sector: 'Nyamabuye', latitude: -2.0810, longitude: 29.7530 },
  { name: 'Gitarama', area: 'Southern', sector: 'Nyamabuye', latitude: -2.0744, longitude: 29.7560 },
  { name: 'Rwamagana', area: 'Eastern', sector: 'Kigabiro', latitude: -1.9487, longitude: 30.4347 },
  { name: 'Kayonza', area: 'Eastern', sector: 'Mukarange', latitude: -1.8700, longitude: 30.5800 },
  { name: 'Nyagatare', area: 'Eastern', sector: 'Nyagatare', latitude: -1.3000, longitude: 30.3200 },
  { name: 'Rusizi', area: 'Western', sector: 'Kamembe', latitude: -2.4833, longitude: 28.9000 },
  { name: 'Kamembe', area: 'Western', sector: 'Kamembe', latitude: -2.4860, longitude: 28.9070 },
  { name: 'Karongi', area: 'Western', sector: 'Bwishyura', latitude: -2.0500, longitude: 29.3500 },
  { name: 'Kibuye', area: 'Western', sector: 'Bwishyura', latitude: -2.0600, longitude: 29.3500 },
  { name: 'Nyamagabe', area: 'Southern', sector: 'Gasaka', latitude: -2.4830, longitude: 29.4670 },
  { name: 'Nyanza', area: 'Southern', sector: 'Busasamana', latitude: -2.3510, longitude: 29.7510 },
  { name: 'Bugesera', area: 'Eastern', sector: 'Nyamata', latitude: -2.1500, longitude: 30.1000 },
  { name: 'Nyamata', area: 'Eastern', sector: 'Nyamata', latitude: -2.1400, longitude: 30.0900 },
  { name: 'Gicumbi', area: 'Northern', sector: 'Byumba', latitude: -1.5800, longitude: 30.0700 },
  { name: 'Byumba', area: 'Northern', sector: 'Byumba', latitude: -1.5760, longitude: 30.0670 },
];

export function searchPlaces(query) {
  // Support labels like "Kimironko · Kimironko / Kigali"
  const raw = String(query || '').trim().toLowerCase();
  const q = raw.split('·')[0].split(',')[0].split('/')[0].trim();
  if (!q || q.length < 2) return [];
  return RWANDA_PLACES.filter((p) => {
    const name = p.name.toLowerCase();
    const sector = p.sector.toLowerCase();
    const area = p.area.toLowerCase();
    return (
      name.includes(q) ||
      q.includes(name) ||
      sector.includes(q) ||
      area.includes(q) ||
      raw.includes(name)
    );
  }).slice(0, 10);
}

/**
 * Place search via backend (OpenStreetMap) and local Rwanda list.
 */
export async function autocompletePlaces(query, bias) {
  const q = String(query || '').trim();
  if (q.length < 2) return [];

  const local = searchPlaces(q).map((p) => ({
    ...p,
    description: `${p.name} · ${p.sector} / ${p.area}`,
    source: 'local',
  }));

  try {
    const { data } = await mapsApi.autocomplete(q, bias);
    const predictions = data?.data?.predictions || [];
    if (predictions.length) {
      const remote = predictions.map((p) => ({
        place_id: p.place_id,
        name: p.main_text,
        sector: p.secondary_text,
        area: 'Rwanda',
        description: p.description,
        latitude: p.latitude,
        longitude: p.longitude,
        source: 'osm',
      }));
      const seen = new Set(remote.map((g) => g.name.toLowerCase()));
      return [
        ...remote,
        ...local.filter((l) => !seen.has(String(l.name).toLowerCase())),
      ].slice(0, 12);
    }
  } catch {
    /* use local */
  }

  return local;
}

/**
 * Resolve typed place → coordinates (OpenStreetMap / local Rwanda places).
 */
export async function resolvePlace(queryOrPlace) {
  if (queryOrPlace?.latitude != null && queryOrPlace?.longitude != null) {
    return {
      name: queryOrPlace.name,
      label:
        queryOrPlace.description ||
        `${queryOrPlace.name} · ${queryOrPlace.sector || ''} / ${queryOrPlace.area || ''}`.replace(' ·  / ', ''),
      latitude: queryOrPlace.latitude,
      longitude: queryOrPlace.longitude,
      source: queryOrPlace.source || 'local',
    };
  }

  if (queryOrPlace?.place_id) {
    try {
      const { data } = await mapsApi.placeDetails(queryOrPlace.place_id);
      if (data?.data?.place) return data.data.place;
    } catch {
      /* fall through */
    }
  }

  const q = typeof queryOrPlace === 'string' ? queryOrPlace : queryOrPlace?.name || '';
  const local = searchPlaces(q);
  if (local.length) {
    const best = local[0];
    return {
      name: best.name,
      label: `${best.name} · ${best.sector} / ${best.area}`,
      latitude: best.latitude,
      longitude: best.longitude,
      source: 'local',
    };
  }

  if (!q) return null;

  // OpenStreetMap geocode for typed addresses
  const clean = q.split('·')[0].trim();
  if (clean.length >= 2 && !clean.includes('/')) {
    try {
      const { data } = await mapsApi.geocode(clean);
      if (data?.data?.place) return data.data.place;
    } catch {
      /* fall through */
    }
  }

  try {
    const url =
      'https://nominatim.openstreetmap.org/search?' +
      `q=${encodeURIComponent(q + ', Rwanda')}` +
      '&format=json&limit=1&countrycodes=rw';
    const res = await fetch(url, {
      headers: { 'User-Agent': 'GENDA/1.0 (Rwanda mobility)' },
    });
    const data = await res.json();
    if (data?.[0]) {
      return {
        name: data[0].display_name.split(',')[0],
        label: data[0].display_name,
        latitude: Number(data[0].lat),
        longitude: Number(data[0].lon),
        source: 'nominatim',
      };
    }
  } catch {
    /* ignore */
  }
  return null;
}

export async function reverseGeocodeDetails(lat, lng) {
  if (lat == null || lng == null) return null;
  try {
    const { data } = await mapsApi.reverseGeocode(lat, lng);
    const place = data?.data?.place;
    if (place?.label || place?.name) return place;
  } catch {
    /* fall through */
  }
  try {
    const url =
      'https://nominatim.openstreetmap.org/reverse?' +
      `lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&format=json&addressdetails=1`;
    const res = await fetch(url, {
      headers: { 'User-Agent': 'GENDA/1.0 (Rwanda mobility)' },
    });
    const data = await res.json();
    if (data?.display_name) {
      const a = data.address || {};
      return {
        name: data.display_name.split(',')[0],
        label: data.display_name,
        street: [a.house_number, a.road || a.pedestrian].filter(Boolean).join(' '),
        house_number: a.house_number || '',
        cell: a.neighbourhood || a.suburb || a.village || '',
        sector: a.city_district || a.municipality || '',
        district: a.county || a.city || '',
        province: a.state || '',
        latitude: Number(lat),
        longitude: Number(lng),
      };
    }
  } catch {
    /* ignore */
  }
  return null;
}

export async function reverseGeocodeCoords(lat, lng) {
  const place = await reverseGeocodeDetails(lat, lng);
  return place?.label || null;
}

export const KIGALI_PLACES = RWANDA_PLACES;
