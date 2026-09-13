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

/** Direct OpenStreetMap lookup so nearby icons work even if the live API is old. */
export async function fetchNearbyFromOsm(lat, lng, radius = 1400) {
  const la = Number(lat);
  const ln = Number(lng);
  if (!Number.isFinite(la) || !Number.isFinite(ln)) return [];
  const query = `[out:json][timeout:18];
(
  nwr["amenity"~"^(hospital|clinic|doctors|pharmacy|place_of_worship|marketplace|fuel|school|college|university|bank|police)$"](around:${Number(radius)},${la},${ln});
  nwr["shop"~"^(supermarket|mall|convenience|marketplace)$"](around:${Number(radius)},${la},${ln});
);
out center 40;`;
  const res = await fetch(`${OVERPASS}?data=${encodeURIComponent(query)}`, {
    headers: { 'User-Agent': 'GENDA/1.1 (Rwanda mobility)' },
  });
  if (!res.ok) return [];
  const data = await res.json();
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
      street,
      cell,
      sector,
      district,
      summary: [street, cell, sector, district].filter(Boolean).join(' · ') || kind,
      label: [name, street, cell, sector, district].filter(Boolean).join(', '),
    });
    if (places.length >= 36) break;
  }
  return places;
}
