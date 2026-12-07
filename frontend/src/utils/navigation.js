import { Linking, Platform } from 'react-native';

function num(v) {
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

async function tryOpen(urls) {
  for (const url of urls) {
    if (!url) continue;
    try {
      await Linking.openURL(url);
      return true;
    } catch {
      /* try next scheme */
    }
  }
  return false;
}

function osmDirectionsUrl(oLat, oLng, dLat, dLng) {
  return (
    'https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route=' +
    `${oLat}%2C${oLng}%3B${dLat}%2C${dLng}`
  );
}

/**
 * Open turn-by-turn navigation using device maps / OpenStreetMap.
 * No Google Maps API key — uses geo: + OSM (optional Google Maps app deep link only).
 */
export async function openGoogleMapsNav(lat, lng, label = 'Destination') {
  const latitude = num(lat);
  const longitude = num(lng);
  if (latitude == null || longitude == null) return;

  const dest = `${latitude},${longitude}`;
  const named = encodeURIComponent(String(label || 'Destination').slice(0, 80));
  const osm = `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=17/${latitude}/${longitude}`;

  const urls =
    Platform.OS === 'ios'
      ? [
          `maps:0,0?q=${named}@${dest}`,
          `geo:${dest}?q=${dest}(${named})`,
          osm,
        ]
      : [
          `geo:${dest}?q=${dest}(${named})`,
          osm,
        ];

  await tryOpen(urls);
}

/** Open a full origin → destination route (tracking / passenger view). */
export async function openGoogleMapsRoute(fromLat, fromLng, toLat, toLng, label = 'GENDA trip') {
  const oLat = num(fromLat);
  const oLng = num(fromLng);
  const dLat = num(toLat);
  const dLng = num(toLng);
  if (dLat == null || dLng == null) return;

  if (oLat == null || oLng == null) {
    return openGoogleMapsNav(dLat, dLng, label);
  }

  const dest = `${dLat},${dLng}`;
  const named = encodeURIComponent(String(label || 'GENDA trip').slice(0, 80));
  const osm = osmDirectionsUrl(oLat, oLng, dLat, dLng);

  const urls =
    Platform.OS === 'ios'
      ? [
          `maps:?saddr=${oLat},${oLng}&daddr=${dest}`,
          `geo:${dest}?q=${dest}(${named})`,
          osm,
        ]
      : [
          `geo:${dest}?q=${dest}(${named})`,
          osm,
        ];

  await tryOpen(urls);
}

/** Drop a pin in the device map / OpenStreetMap (no navigation). */
export async function openInGoogleMapsApp(lat, lng, label = 'GENDA') {
  const latitude = num(lat);
  const longitude = num(lng);
  if (latitude == null || longitude == null) return;

  const dest = `${latitude},${longitude}`;
  const named = encodeURIComponent(String(label || 'GENDA').slice(0, 80));
  const osm = `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=17/${latitude}/${longitude}`;

  const urls =
    Platform.OS === 'ios'
      ? [`maps:0,0?q=${named}@${dest}`, `geo:${dest}?q=${dest}(${named})`, osm]
      : [`geo:${dest}?q=${dest}(${named})`, osm];

  await tryOpen(urls);
}
