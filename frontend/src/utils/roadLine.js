const OSRM_HOSTS = [
  'https://router.project-osrm.org',
  'https://routing.openstreetmap.de/routed-car',
];

function toLine(coordinates) {
  return (coordinates || [])
    .map(([lng, lat]) => ({ latitude: Number(lat), longitude: Number(lng) }))
    .filter((p) => Number.isFinite(p.latitude) && Number.isFinite(p.longitude));
}

async function queryOsrm(host, from, to, withRadiuses) {
  const path =
    `/route/v1/driving/${from.longitude},${from.latitude};${to.longitude},${to.latitude}` +
    `?overview=full&geometries=geojson&alternatives=false&steps=false&continue_straight=true` +
    (withRadiuses ? '&radiuses=200;200' : '');
  const res = await fetch(`${host}${path}`, {
    headers: { 'User-Agent': 'GENDA/1.1 (Rwanda moto routing)' },
  });
  const data = await res.json();
  const route = data?.routes?.[0];
  if (data?.code !== 'Ok' || !route) return null;
  const polyline = toLine(route.geometry?.coordinates);
  const distanceKm = Math.round((Number(route.distance) / 1000) * 100) / 100;
  const durationSeconds = Math.max(60, Math.round(Number(route.duration) || 0));
  if (polyline.length < 2 || !Number.isFinite(distanceKm) || distanceKm <= 0) return null;
  return { polyline, distanceKm, durationSeconds, source: 'osrm' };
}

/**
 * One passable-road route a moto can follow (OSRM driving, snapped to streets).
 */
export async function fetchMotoRoute(from, to) {
  if (!from || !to) return null;
  for (const host of OSRM_HOSTS) {
    for (const snap of [true, false]) {
      try {
        const route = await queryOsrm(host, from, to, snap);
        if (route) return route;
      } catch {
        /* try next */
      }
    }
  }
  return null;
}

export async function fetchRoadLine(from, to) {
  const route = await fetchMotoRoute(from, to);
  return route?.polyline || [];
}
