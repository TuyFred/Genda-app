import { POI_KINDS } from '../constants/poiKinds';

const OVERPASS = 'https://overpass-api.de/api/interpreter';

/** Global cooldown after Overpass 502/timeouts — stops console/network spam. */
let overpassCooldownUntil = 0;
let lastGoodPlaces = [];
let lastGoodKey = '';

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

/** Direct OpenStreetMap lookup so place signs work even if the API is slow. */
export async function fetchNearbyFromOsm(lat, lng, radius = 1800) {
  const la = Number(lat);
  const ln = Number(lng);
  if (!Number.isFinite(la) || !Number.isFinite(ln)) return [];

  const key = `${la.toFixed(3)},${ln.toFixed(3)}`;
  if (Date.now() < overpassCooldownUntil) {
    return lastGoodKey === key ? lastGoodPlaces : [];
  }

  // Prefer mirror first — public overpass-api.de often returns 502 under load.
  const endpoints = [
    'https://overpass.kumi.systems/api/interpreter',
    OVERPASS,
  ];

  const query = `[out:json][timeout:8];
(
  nwr["amenity"~"^(hospital|clinic|doctors|pharmacy|place_of_worship|marketplace|fuel|school|college|university|bank|police|bus_station|restaurant|fast_food|cafe|hotel)$"](around:${Number(radius)},${la},${ln});
  nwr["shop"~"^(supermarket|mall|convenience|marketplace)$"](around:${Number(radius)},${la},${ln});
  nwr["aeroway"~"^(aerodrome|terminal)$"](around:${Number(radius)},${la},${ln});
  nwr["tourism"~"^(hotel|guest_house|motel)$"](around:${Number(radius)},${la},${ln});
  nwr["highway"="bus_stop"](around:${Number(radius)},${la},${ln});
  nwr["railway"="station"](around:${Number(radius)},${la},${ln});
);
out center 40;`;

  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 9000) : null;
  try {
    let res = null;
    for (const url of endpoints) {
      try {
        res = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/x-www-form-urlencoded',
            'User-Agent': 'GENDA/1.5.31 (Rwanda mobility)',
          },
          body: `data=${encodeURIComponent(query)}`,
          signal: ctrl?.signal,
        });
        if (res.ok) break;
      } catch {
        res = null;
      }
    }
    if (!res || !res.ok) {
      // 502 / overload — cool down 5 minutes so DevTools stays quiet
      overpassCooldownUntil = Date.now() + 300000;
      return lastGoodKey === key ? lastGoodPlaces : [];
    }
    const data = await res.json();
    const seen = new Set();
    const places = [];
    for (const el of data?.elements || []) {
      const tags = el.tags || {};
      const kind = classifyPoi(tags);
      if (!kind) continue;
      const latitude = Number(el.lat ?? el.center?.lat);
      const longitude = Number(el.lon ?? el.center?.lng ?? el.center?.lon);
      if (latitude == null || longitude == null) continue;
      if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) continue;
      const name = tags.name || tags['name:en'] || tags['name:fr'] || tags['name:rw'];
      if (!name) continue;
      const seenKey = `${kind}:${name.toLowerCase()}`;
      if (seen.has(seenKey)) continue;
      seen.add(seenKey);
      const meta = POI_KINDS[kind] || POI_KINDS.market;
      const street = [tags['addr:housenumber'], tags['addr:street']].filter(Boolean).join(' ');
      const cell = tags['addr:suburb'] || tags['addr:neighbourhood'] || '';
      const sector = tags['addr:city_district'] || '';
      const district = tags['addr:city'] || tags['addr:county'] || '';
      places.push({
        id: `${el.type || 'n'}-${el.id}`,
        kind,
        name,
        latitude,
        longitude,
        color: meta.color,
        icon: meta.icon,
        glyph: meta.glyph,
        street,
        cell,
        sector,
        district,
        summary: [street, cell, sector, district].filter(Boolean).join(' · ') || kind,
        label: [name, street, cell, sector, district].filter(Boolean).join(', '),
      });
      if (places.length >= 40) break;
    }
    lastGoodPlaces = places;
    lastGoodKey = key;
    return places;
  } catch {
    overpassCooldownUntil = Date.now() + 300000;
    return lastGoodKey === key ? lastGoodPlaces : [];
  } finally {
    if (timer) clearTimeout(timer);
  }
}
