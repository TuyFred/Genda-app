const axios = require('axios');
const { haversineKm } = require('../utils/helpers');

const OSM_UA = { 'User-Agent': 'GENDA/1.0 (https://api.gnitafrica.com; Rwanda mobility)' };
const NOMINATIM = 'https://nominatim.openstreetmap.org';
const OSRM = 'https://router.project-osrm.org';
const OVERPASS = 'https://overpass-api.de/api/interpreter';

const KIND_META = {
  hospital: { color: '#DC2626', icon: 'plus-square' },
  pharmacy: { color: '#059669', icon: 'pills' },
  market: { color: '#EA580C', icon: 'shopping-basket' },
  church: { color: '#7C3AED', icon: 'church' },
  mosque: { color: '#0F766E', icon: 'moon' },
  school: { color: '#2563EB', icon: 'graduation-cap' },
  fuel: { color: '#64748B', icon: 'gas-pump' },
  bank: { color: '#1D4ED8', icon: 'university' },
  police: { color: '#1E3A8A', icon: 'shield-alt' },
};

function uniqueBits(parts) {
  const seen = new Set();
  const out = [];
  parts.forEach((p) => {
    const v = String(p || '').trim();
    if (!v) return;
    const key = v.toLowerCase();
    if (seen.has(key)) return;
    seen.add(key);
    out.push(v);
  });
  return out;
}

function parseRwandaAddress(addr = {}, displayName = '') {
  const house = addr.house_number || addr.housenumber || '';
  const road = addr.road || addr.pedestrian || addr.path || addr.residential || '';
  const street = [house, road].filter(Boolean).join(' ');
  const cell =
    addr.neighbourhood || addr.quarter || addr.suburb || addr.village || addr.hamlet || addr.city_block || '';
  let sector = addr.city_district || addr.municipality || '';
  if (!sector && addr.town && addr.town !== addr.city) sector = addr.town;
  const kigaliDistricts = ['Gasabo', 'Kicukiro', 'Nyarugenge'];
  const district =
    addr.county ||
    (kigaliDistricts.includes(addr.city) ? addr.city : '') ||
    addr.state_district ||
    '';
  const province = addr.state || addr.region || (!district && addr.city ? addr.city : '') || '';
  const name =
    addr.amenity ||
    addr.shop ||
    addr.building ||
    addr.tourism ||
    addr.leisure ||
    String(displayName || '').split(',')[0] ||
    'Place';
  if (sector && cell && sector.toLowerCase() === cell.toLowerCase()) {
    sector = addr.city_district && addr.city_district !== cell ? addr.city_district : '';
  }
  const bits = uniqueBits([street || name, cell, sector, district, province, 'Rwanda']);
  return {
    name,
    house_number: house,
    street,
    cell,
    sector,
    district,
    province,
    label: bits.join(', ') || displayName,
    summary: uniqueBits([street, cell, sector, district]).join(' · '),
  };
}

function classifyPoi(tags = {}) {
  const amenity = String(tags.amenity || '').toLowerCase();
  const shop = String(tags.shop || '').toLowerCase();
  const religion = String(tags.religion || '').toLowerCase();
  if (['hospital', 'clinic', 'doctors', 'dentist'].includes(amenity)) return 'hospital';
  if (amenity === 'pharmacy') return 'pharmacy';
  if (amenity === 'marketplace' || ['supermarket', 'mall', 'convenience', 'marketplace', 'general'].includes(shop)) {
    return 'market';
  }
  if (amenity === 'place_of_worship') {
    if (religion.includes('muslim') || religion.includes('islam')) return 'mosque';
    return 'church';
  }
  if (amenity === 'school' || amenity === 'college' || amenity === 'university' || amenity === 'kindergarten') {
    return 'school';
  }
  if (amenity === 'fuel') return 'fuel';
  if (amenity === 'bank' || amenity === 'atm') return 'bank';
  if (amenity === 'police') return 'police';
  return null;
}

function hasKey() {
  return true;
}

function straightLine(originLat, originLng, destLat, destLng) {
  const distanceKm = Math.round(haversineKm(originLat, originLng, destLat, destLng) * 100) / 100;
  const etaSeconds = Math.max(60, Math.round((distanceKm / 25) * 3600));
  return {
    source: 'gps',
    distanceKm,
    durationSeconds: etaSeconds,
    polyline: [
      { latitude: Number(originLat), longitude: Number(originLng) },
      { latitude: Number(destLat), longitude: Number(destLng) },
    ],
    summary: null,
  };
}

function decodePolyline() {
  return [];
}

async function getDirections(originLat, originLng, destLat, destLng) {
  const coords = `${originLng},${originLat};${destLng},${destLat}`;
  const attempts = [
    { overview: 'full', geometries: 'geojson', alternatives: false, steps: false, continue_straight: true, radiuses: '200;200' },
    { overview: 'full', geometries: 'geojson', alternatives: false, steps: false },
  ];
  for (const params of attempts) {
    try {
      const { data } = await axios.get(`${OSRM}/route/v1/driving/${coords}`, {
        params,
        timeout: 14000,
        headers: OSM_UA,
      });
      const route = data?.routes?.[0];
      if (data?.code === 'Ok' && route) {
        const polyline = (route.geometry?.coordinates || []).map(([lng, lat]) => ({
          latitude: lat,
          longitude: lng,
        }));
        return {
          source: 'osrm',
          distanceKm: Math.round((route.distance / 1000) * 100) / 100,
          durationSeconds: Math.round(route.duration),
          polyline: polyline.length > 1 ? polyline : straightLine(originLat, originLng, destLat, destLng).polyline,
          summary: null,
        };
      }
    } catch (err) {
      console.warn('OSRM directions', err.message);
    }
  }
  return straightLine(originLat, originLng, destLat, destLng);
}

/**
 * Road durations from several origins to one destination (OSRM table).
 * origins: [{ latitude, longitude }]
 */
async function durationsToPoint(destLat, destLng, origins = []) {
  const points = (origins || [])
    .slice(0, 10)
    .map((o) => ({
      latitude: Number(o.latitude ?? o.lat ?? o.current_lat),
      longitude: Number(o.longitude ?? o.lng ?? o.current_lng),
    }))
    .filter((p) => Number.isFinite(p.latitude) && Number.isFinite(p.longitude));

  if (!points.length) return [];

  try {
    const coords = [
      `${Number(destLng)},${Number(destLat)}`,
      ...points.map((p) => `${p.longitude},${p.latitude}`),
    ].join(';');
    const sources = points.map((_, i) => i + 1).join(';');
    const { data } = await axios.get(`${OSRM}/table/v1/driving/${coords}`, {
      params: { sources, destinations: 0, annotations: 'duration,distance' },
      timeout: 12000,
      headers: OSM_UA,
    });
    return points.map((_, i) => {
      const sec = Number(data?.durations?.[i]?.[0]);
      const meters = Number(data?.distances?.[i]?.[0]);
      if (!Number.isFinite(sec) || sec < 0) return null;
      return {
        durationSeconds: Math.max(30, Math.round(sec)),
        distanceKm: Number.isFinite(meters)
          ? Math.round((meters / 1000) * 100) / 100
          : null,
      };
    });
  } catch (err) {
    console.warn('OSRM table', err.message);
    return points.map(() => null);
  }
}

async function autocompletePlaces(input, _sessionToken, bias) {
  const q = String(input || '').trim();
  if (q.length < 2) return [];

  try {
    const params = {
      q: `${q}, Rwanda`,
      format: 'json',
      addressdetails: 1,
      limit: 8,
      countrycodes: 'rw',
    };
    const lat = Number(bias?.lat ?? bias?.latitude);
    const lng = Number(bias?.lng ?? bias?.longitude);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      params.lat = lat;
      params.lon = lng;
    }
    const { data } = await axios.get(`${NOMINATIM}/search`, {
      params,
      timeout: 10000,
      headers: OSM_UA,
    });
    return (data || []).map((p) => ({
      place_id: `${String(p.osm_type || 'n').charAt(0).toUpperCase()}${p.osm_id}`,
      description: p.display_name,
      main_text: p.display_name.split(',')[0],
      secondary_text: (p.display_name.split(',').slice(1).join(',') || 'Rwanda').trim(),
      latitude: Number(p.lat),
      longitude: Number(p.lon),
    }));
  } catch (err) {
    console.warn('Nominatim autocomplete', err.message);
    return [];
  }
}

async function placeDetails(placeId) {
  if (!placeId) return null;
  if (String(placeId).includes(',')) {
    const [lat, lng] = String(placeId).split(',').map(Number);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      const rev = await reverseGeocode(lat, lng);
      return {
        name: rev?.label?.split(',')[0] || 'Place',
        label: rev?.label || `${lat}, ${lng}`,
        latitude: lat,
        longitude: lng,
        source: 'gps',
      };
    }
  }
  try {
    const { data } = await axios.get(`${NOMINATIM}/lookup`, {
      params: { osm_ids: placeId, format: 'json' },
      timeout: 10000,
      headers: OSM_UA,
    });
    const p = data?.[0];
    if (!p) return null;
    return {
      name: p.display_name.split(',')[0],
      label: p.display_name,
      latitude: Number(p.lat),
      longitude: Number(p.lon),
      source: 'nominatim',
    };
  } catch (err) {
    console.warn('Nominatim details', err.message);
    return null;
  }
}

async function geocodeAddress(address) {
  const q = String(address || '').trim();
  if (!q) return null;
  try {
    const { data } = await axios.get(`${NOMINATIM}/search`, {
      params: {
        q: `${q}, Rwanda`,
        format: 'json',
        limit: 1,
        countrycodes: 'rw',
      },
      timeout: 10000,
      headers: OSM_UA,
    });
    const r = data?.[0];
    if (!r) return null;
    return {
      name: r.display_name.split(',')[0],
      label: r.display_name,
      latitude: Number(r.lat),
      longitude: Number(r.lon),
      source: 'nominatim',
    };
  } catch (err) {
    console.warn('Nominatim geocode', err.message);
    return null;
  }
}

async function reverseGeocode(lat, lng) {
  try {
    const { data } = await axios.get(`${NOMINATIM}/reverse`, {
      params: { lat, lon: lng, format: 'json', addressdetails: 1, zoom: 18 },
      timeout: 10000,
      headers: OSM_UA,
    });
    if (!data?.display_name) return null;
    const parsed = parseRwandaAddress(data.address || {}, data.display_name);
    return {
      ...parsed,
      latitude: Number(data.lat || lat),
      longitude: Number(data.lon || lng),
      source: 'nominatim',
    };
  } catch (err) {
    console.warn('Nominatim reverse', err.message);
    return null;
  }
}

async function nearbyPlaces(lat, lng, radius = 1400) {
  const la = Number(lat);
  const ln = Number(lng);
  if (!Number.isFinite(la) || !Number.isFinite(ln)) return [];
  const query = `[out:json][timeout:18];
(
  nwr["amenity"~"^(hospital|clinic|doctors|pharmacy|place_of_worship|marketplace|fuel|school|college|university|bank|police)$"](around:${Number(radius)},${la},${ln});
  nwr["shop"~"^(supermarket|mall|convenience|marketplace)$"](around:${Number(radius)},${la},${ln});
);
out center 40;`;
  try {
    const { data } = await axios.get(OVERPASS, {
      params: { data: query },
      timeout: 20000,
      headers: OSM_UA,
    });
    const seen = new Set();
    const places = [];
    for (const el of data?.elements || []) {
      const tags = el.tags || {};
      const kind = classifyPoi(tags);
      if (!kind) continue;
      const latitude = Number(el.lat ?? el.center?.lat);
      const longitude = Number(el.lon ?? el.center?.lng ?? el.center?.lon);
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) continue;
      const name = tags.name || tags['name:en'] || tags['name:fr'] || tags['name:rw'];
      if (!name) continue;
      const key = `${kind}:${name.toLowerCase()}`;
      if (seen.has(key)) continue;
      seen.add(key);
      const meta = KIND_META[kind] || KIND_META.market;
      const parsed = parseRwandaAddress(tags, name);
      places.push({
        id: `${el.type || 'n'}-${el.id}`,
        kind,
        name,
        latitude,
        longitude,
        color: meta.color,
        icon: meta.icon,
        street: parsed.street,
        cell: parsed.cell,
        sector: parsed.sector,
        district: parsed.district,
        province: parsed.province,
        summary: parsed.summary || kind,
        label: parsed.label,
      });
      if (places.length >= 36) break;
    }
    return places;
  } catch (err) {
    console.warn('Overpass nearby', err.message);
    return [];
  }
}

async function probeKey() {
  try {
    const { data } = await axios.get(`${NOMINATIM}/search`, {
      params: { q: 'Kigali, Rwanda', format: 'json', limit: 1 },
      timeout: 8000,
      headers: OSM_UA,
    });
    return {
      ok: Array.isArray(data) && data.length > 0,
      status: 'OSM',
      error: null,
    };
  } catch (err) {
    return { ok: true, status: 'GPS', error: err.message };
  }
}

module.exports = {
  hasKey,
  probeKey,
  getDirections,
  autocompletePlaces,
  placeDetails,
  geocodeAddress,
  reverseGeocode,
  nearbyPlaces,
  decodePolyline,
  durationsToPoint,
};
