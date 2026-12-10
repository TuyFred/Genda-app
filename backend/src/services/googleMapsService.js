const axios = require('axios');
const { haversineKm } = require('../utils/helpers');

const OSM_UA = { 'User-Agent': 'GENDA/1.0 (https://genda.zadokds.com; Rwanda mobility)' };
const NOMINATIM = 'https://nominatim.openstreetmap.org';
const PHOTON = 'https://photon.komoot.io/api';
const OSRM = 'https://router.project-osrm.org';
const OVERPASS = 'https://overpass-api.de/api/interpreter';
/** Default bias: central Kigali — keeps Rwanda results on top when GPS bias is missing. */
const KIGALI_BIAS = { lat: -1.9536, lng: 30.0605 };
/** Rwanda bounding box for Nominatim viewbox (left,top,right,bottom). */
const RWANDA_VIEWBOX = '28.85,-1.05,30.90,-2.85';

const autocompleteCache = new Map();
const AUTOCOMPLETE_CACHE_TTL_MS = 45000;

const KIND_META = {
  hospital: { color: '#DC2626', icon: 'plus-square', glyph: 'H+' },
  pharmacy: { color: '#059669', icon: 'pills', glyph: 'Rx' },
  market: { color: '#EA580C', icon: 'shopping-basket', glyph: 'Mk' },
  church: { color: '#7C3AED', icon: 'church', glyph: '†' },
  mosque: { color: '#0F766E', icon: 'moon', glyph: '☪' },
  school: { color: '#2563EB', icon: 'graduation-cap', glyph: 'Sc' },
  fuel: { color: '#64748B', icon: 'gas-pump', glyph: '⛽' },
  bank: { color: '#1D4ED8', icon: 'university', glyph: 'Bk' },
  police: { color: '#1E3A8A', icon: 'shield-alt', glyph: 'P' },
  airport: { color: '#0EA5E9', icon: 'plane', glyph: '✈' },
  hotel: { color: '#DB2777', icon: 'bed', glyph: 'Ht' },
  bus: { color: '#CA8A04', icon: 'bus', glyph: 'Bus' },
  restaurant: { color: '#EA580C', icon: 'utensils', glyph: 'Fd' },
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
  const aeroway = String(tags.aeroway || '').toLowerCase();
  const tourism = String(tags.tourism || '').toLowerCase();
  const railway = String(tags.railway || '').toLowerCase();
  const highway = String(tags.highway || '').toLowerCase();

  if (aeroway === 'aerodrome' || aeroway === 'terminal' || amenity === 'airport') return 'airport';
  if (['hospital', 'clinic', 'doctors', 'dentist'].includes(amenity)) return 'hospital';
  if (amenity === 'pharmacy') return 'pharmacy';
  if (
    amenity === 'marketplace' ||
    ['supermarket', 'mall', 'convenience', 'marketplace', 'general'].includes(shop)
  ) {
    return 'market';
  }
  if (amenity === 'place_of_worship') {
    if (religion.includes('muslim') || religion.includes('islam')) return 'mosque';
    return 'church';
  }
  if (['school', 'college', 'university', 'kindergarten'].includes(amenity)) return 'school';
  if (amenity === 'fuel') return 'fuel';
  if (amenity === 'bank' || amenity === 'atm') return 'bank';
  if (amenity === 'police') return 'police';
  if (tourism === 'hotel' || tourism === 'guest_house' || tourism === 'motel' || amenity === 'hotel') {
    return 'hotel';
  }
  if (amenity === 'bus_station' || amenity === 'bus_stop' || highway === 'bus_stop' || railway === 'station') {
    return 'bus';
  }
  if (['restaurant', 'fast_food', 'cafe', 'food_court'].includes(amenity)) return 'restaurant';
  return null;
}

/** Always true — GENDA maps do not need a Google Maps API key (OSM + OSRM + GPS). */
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
      // Keep nearby/book snappy — haversine ETA already fills in if OSRM is slow
      timeout: 2500,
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

function scorePrediction(p, q, biasLat, biasLng) {
  const name = String(p.main_text || '').toLowerCase();
  const desc = String(p.description || '').toLowerCase();
  const needle = String(q || '').toLowerCase();
  let score = 0;
  if (name === needle) score += 120;
  else if (name.startsWith(needle)) score += 90;
  else if (name.includes(needle)) score += 55;
  else if (desc.includes(needle)) score += 25;
  if (/\brwanda\b|kigali|gasabo|kicukiro|nyarugenge/i.test(desc)) score += 15;
  const lat = Number(p.latitude);
  const lng = Number(p.longitude);
  if (Number.isFinite(lat) && Number.isFinite(lng) && Number.isFinite(biasLat) && Number.isFinite(biasLng)) {
    const d = haversineKm(biasLat, biasLng, lat, lng);
    if (Number.isFinite(d)) score += Math.max(0, 40 - Math.min(d, 40));
  }
  return score;
}

function dedupePredictions(list) {
  const seen = new Set();
  const out = [];
  for (const p of list) {
    const key = `${String(p.main_text || '').toLowerCase()}|${Number(p.latitude).toFixed(4)},${Number(p.longitude).toFixed(4)}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(p);
  }
  return out;
}

/** Trusted Rwanda pins so autocomplete never goes blank when OSM is slow. */
const RWANDA_SEED = [
  ['Kigali Convention Centre', 'Kimihurura / Kigali', -1.9545, 30.0936],
  ['Kimironko', 'Kimironko / Kigali', -1.9368, 30.1305],
  ['Kimironko Market', 'Kimironko / Kigali', -1.9375, 30.1318],
  ['Remera', 'Remera / Kigali', -1.957, 30.112],
  ['Kacyiru', 'Kacyiru / Kigali', -1.944, 30.092],
  ['Nyabugogo', 'Muhima / Kigali', -1.9395, 30.0445],
  ['Nyabugogo Bus Park', 'Muhima / Kigali', -1.9402, 30.0438],
  ['Nyamirambo', 'Nyamirambo / Kigali', -1.9805, 30.044],
  ['Kicukiro', 'Kicukiro / Kigali', -1.982, 30.101],
  ['Kanombe', 'Kanombe / Kigali', -1.9685, 30.142],
  ['Kigali International Airport', 'Kanombe / Kigali', -1.9686, 30.1395],
  ['Airport', 'Kanombe / Kigali', -1.9686, 30.1395],
  ['Downtown Kigali', 'Nyarugenge / Kigali', -1.9536, 30.0605],
  ['Muhima', 'Muhima / Kigali', -1.945, 30.055],
  ['Gisozi', 'Gisozi / Kigali', -1.9205, 30.087],
  ['Nyarutarama', 'Remera / Kigali', -1.932, 30.1125],
  ['Gikondo', 'Gikondo / Kigali', -1.975, 30.075],
  ['Kimihurura', 'Kimihurura / Kigali', -1.9555, 30.095],
  ['Kabeza', 'Kanombe / Kigali', -1.97, 30.13],
  ['Kabuga', 'Ndera / Kigali', -1.945, 30.165],
  ['Amahoro Stadium', 'Remera / Kigali', -1.9528, 30.1125],
  ['BK Arena', 'Remera / Kigali', -1.9548, 30.1142],
  ['CHUK', 'Nyarugenge / Kigali', -1.9578, 30.0602],
  ['King Faisal Hospital', 'Kacyiru / Kigali', -1.9442, 30.0928],
  ['MTN Centre', 'Nyarutarama / Kigali', -1.9448, 30.0985],
  ['Kigali Genocide Memorial', 'Gisozi / Kigali', -1.9312, 30.0598],
  ['Musanze', 'Muhoza / Northern', -1.499, 29.635],
  ['Rubavu', 'Gisenyi / Western', -1.702, 29.256],
  ['Huye', 'Ngoma / Southern', -2.5967, 29.7394],
  ['Muhanga', 'Nyamabuye / Southern', -2.081, 29.753],
  ['Rwamagana', 'Kigabiro / Eastern', -1.9487, 30.4347],
  ['Nyamata', 'Nyamata / Eastern', -2.14, 30.09],
];

function seedAutocomplete(q) {
  const needle = String(q || '').toLowerCase();
  if (needle.length < 2) return [];
  return RWANDA_SEED.filter(([name, secondary]) => {
    const n = name.toLowerCase();
    const s = secondary.toLowerCase();
    return n.includes(needle) || needle.includes(n) || s.includes(needle) || n.startsWith(needle);
  })
    .slice(0, 8)
    .map(([name, secondary, lat, lng]) => ({
      place_id: `${lat.toFixed(5)},${lng.toFixed(5)}`,
      description: `${name} · ${secondary}`,
      main_text: name,
      secondary_text: secondary,
      latitude: lat,
      longitude: lng,
      source: 'seed',
    }));
}

async function photonAutocomplete(q, lat, lng) {
  const params = {
    q,
    limit: 10,
    lang: 'en',
  };
  if (Number.isFinite(lat) && Number.isFinite(lng)) {
    params.lat = lat;
    params.lon = lng;
  }
  const { data } = await axios.get(PHOTON, {
    params,
    timeout: 4000,
    headers: OSM_UA,
  });
  return (data?.features || [])
    .map((f) => {
      const props = f.properties || {};
      const coords = f.geometry?.coordinates || [];
      const lngP = Number(coords[0]);
      const latP = Number(coords[1]);
      if (!Number.isFinite(latP) || !Number.isFinite(lngP)) return null;
      const country = String(props.country || props.countrycode || '').toLowerCase();
      // Prefer Rwanda; still allow near-border hits when bias is Kigali
      if (country && !['rwanda', 'rw'].includes(country) && !/rwanda/i.test(String(props.state || ''))) {
        const d = haversineKm(lat || KIGALI_BIAS.lat, lng || KIGALI_BIAS.lng, latP, lngP);
        if (!Number.isFinite(d) || d > 80) return null;
      }
      const main =
        props.name ||
        props.street ||
        props.city ||
        props.district ||
        [props.housenumber, props.street].filter(Boolean).join(' ') ||
        'Place';
      const secondary = [props.street, props.district, props.city, props.county, props.state, props.country || 'Rwanda']
        .filter((v, i, arr) => v && String(v).toLowerCase() !== String(main).toLowerCase() && arr.indexOf(v) === i)
        .join(', ');
      const osmType = String(props.osm_type || 'N').charAt(0).toUpperCase();
      const osmId = props.osm_id ? `${osmType}${props.osm_id}` : `${latP.toFixed(5)},${lngP.toFixed(5)}`;
      return {
        place_id: osmId,
        description: secondary ? `${main}, ${secondary}` : main,
        main_text: main,
        secondary_text: secondary || 'Rwanda',
        latitude: latP,
        longitude: lngP,
        source: 'photon',
      };
    })
    .filter(Boolean);
}

async function nominatimAutocomplete(q, lat, lng) {
  const params = {
    q: /rwanda/i.test(q) ? q : `${q}, Rwanda`,
    format: 'json',
    addressdetails: 1,
    limit: 8,
    countrycodes: 'rw',
    viewbox: RWANDA_VIEWBOX,
    bounded: 0,
  };
  if (Number.isFinite(lat) && Number.isFinite(lng)) {
    // Soft local bias (~0.35° ≈ 40km)
    const d = 0.35;
    params.viewbox = `${lng - d},${lat + d},${lng + d},${lat - d}`;
  }
  const { data } = await axios.get(`${NOMINATIM}/search`, {
    params,
    timeout: 5500,
    headers: OSM_UA,
  });
  return (data || []).map((p) => ({
    place_id: `${String(p.osm_type || 'n').charAt(0).toUpperCase()}${p.osm_id}`,
    description: p.display_name,
    main_text: p.display_name.split(',')[0],
    secondary_text: (p.display_name.split(',').slice(1).join(',') || 'Rwanda').trim(),
    latitude: Number(p.lat),
    longitude: Number(p.lon),
    source: 'nominatim',
  }));
}

async function autocompletePlaces(input, _sessionToken, bias) {
  const q = String(input || '').trim();
  if (q.length < 2) return [];

  let lat = Number(bias?.lat ?? bias?.latitude);
  let lng = Number(bias?.lng ?? bias?.longitude);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
    lat = KIGALI_BIAS.lat;
    lng = KIGALI_BIAS.lng;
  }

  const cacheKey = `${q.toLowerCase()}|${lat.toFixed(2)},${lng.toFixed(2)}`;
  const hit = autocompleteCache.get(cacheKey);
  if (hit && Date.now() - hit.at < AUTOCOMPLETE_CACHE_TTL_MS) {
    return hit.list;
  }

  const seed = seedAutocomplete(q);
  const results = await Promise.allSettled([
    photonAutocomplete(q, lat, lng),
    nominatimAutocomplete(q, lat, lng),
  ]);

  const merged = [...seed];
  for (const r of results) {
    if (r.status === 'fulfilled' && Array.isArray(r.value)) merged.push(...r.value);
    else if (r.status === 'rejected') console.warn('autocomplete provider', r.reason?.message || r.reason);
  }

  const ranked = dedupePredictions(merged)
    .map((p) => ({ ...p, _score: scorePrediction(p, q, lat, lng) + (p.source === 'seed' ? 20 : 0) }))
    .sort((a, b) => b._score - a._score)
    .slice(0, 12)
    .map(({ _score, ...rest }) => rest);

  autocompleteCache.set(cacheKey, { at: Date.now(), list: ranked });
  if (autocompleteCache.size > 200) {
    const oldest = autocompleteCache.keys().next().value;
    autocompleteCache.delete(oldest);
  }
  return ranked;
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

async function nearbyPlaces(lat, lng, radius = 1800) {
  const la = Number(lat);
  const ln = Number(lng);
  if (!Number.isFinite(la) || !Number.isFinite(ln)) return [];
  const query = `[out:json][timeout:18];
(
  nwr["amenity"~"^(hospital|clinic|doctors|pharmacy|place_of_worship|marketplace|fuel|school|college|university|bank|police|bus_station|restaurant|fast_food|cafe|hotel)$"](around:${Number(radius)},${la},${ln});
  nwr["shop"~"^(supermarket|mall|convenience|marketplace)$"](around:${Number(radius)},${la},${ln});
  nwr["aeroway"~"^(aerodrome|terminal)$"](around:${Number(radius)},${la},${ln});
  nwr["tourism"~"^(hotel|guest_house|motel)$"](around:${Number(radius)},${la},${ln});
  nwr["highway"="bus_stop"](around:${Number(radius)},${la},${ln});
  nwr["railway"="station"](around:${Number(radius)},${la},${ln});
);
out center 50;`;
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
      const parsed = parseRwandaAddress({ ...tags, ...parseAddrTags(tags) }, name);
      places.push({
        id: `${el.type || 'n'}-${el.id}`,
        kind,
        name,
        latitude,
        longitude,
        color: meta.color,
        icon: meta.icon,
        glyph: meta.glyph,
        street: parsed.street || [tags['addr:housenumber'], tags['addr:street']].filter(Boolean).join(' '),
        cell: parsed.cell || tags['addr:suburb'] || tags['addr:neighbourhood'] || '',
        sector: parsed.sector || tags['addr:city_district'] || '',
        district: parsed.district || tags['addr:city'] || tags['addr:county'] || '',
        province: parsed.province,
        summary: parsed.summary || kind,
        label: [name, parsed.street, parsed.cell, parsed.sector, parsed.district]
          .filter(Boolean)
          .join(', ') || parsed.label,
      });
      if (places.length >= 48) break;
    }
    return places;
  } catch (err) {
    console.warn('Overpass nearby', err.message);
    return [];
  }
}

function parseAddrTags(tags = {}) {
  return {
    house_number: tags['addr:housenumber'],
    road: tags['addr:street'],
    suburb: tags['addr:suburb'] || tags['addr:neighbourhood'],
    city_district: tags['addr:city_district'],
    city: tags['addr:city'],
    county: tags['addr:county'],
  };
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
