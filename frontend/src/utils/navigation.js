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

function googleDirUrl(oLat, oLng, dLat, dLng) {
  if (oLat != null && oLng != null) {
    return (
      `https://www.google.com/maps/dir/?api=1` +
      `&origin=${oLat},${oLng}&destination=${dLat},${dLng}&travelmode=driving`
    );
  }
  return `https://www.google.com/maps/dir/?api=1&destination=${dLat},${dLng}&travelmode=driving`;
}

/**
 * Open turn-by-turn navigation.
 * Web: HTTPS Google Maps / OSM (geo: has no handler in browsers).
 * Native: geo: / Apple Maps, then HTTPS fallbacks.
 */
export async function openGoogleMapsNav(lat, lng, label = 'Destination') {
  const latitude = num(lat);
  const longitude = num(lng);
  if (latitude == null || longitude == null) return false;

  const dest = `${latitude},${longitude}`;
  const named = encodeURIComponent(String(label || 'Destination').slice(0, 80));
  const gmaps = googleDirUrl(null, null, latitude, longitude);
  const osm = `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=17/${latitude}/${longitude}`;

  if (Platform.OS === 'web') {
    return tryOpen([gmaps, osm]);
  }

  const urls =
    Platform.OS === 'ios'
      ? [`maps:0,0?q=${named}@${dest}`, gmaps, osm]
      : [
          `google.navigation:q=${dest}`,
          `geo:${dest}?q=${dest}(${named})`,
          gmaps,
          osm,
        ];

  return tryOpen(urls);
}

/** Open a full origin → destination route (tracking / passenger view). */
export async function openGoogleMapsRoute(fromLat, fromLng, toLat, toLng, label = 'GENDA trip') {
  const oLat = num(fromLat);
  const oLng = num(fromLng);
  const dLat = num(toLat);
  const dLng = num(toLng);
  if (dLat == null || dLng == null) return false;

  if (oLat == null || oLng == null) {
    return openGoogleMapsNav(dLat, dLng, label);
  }

  const dest = `${dLat},${dLng}`;
  const named = encodeURIComponent(String(label || 'GENDA trip').slice(0, 80));
  const gmaps = googleDirUrl(oLat, oLng, dLat, dLng);
  const osm = osmDirectionsUrl(oLat, oLng, dLat, dLng);

  if (Platform.OS === 'web') {
    return tryOpen([gmaps, osm]);
  }

  const urls =
    Platform.OS === 'ios'
      ? [`maps:?saddr=${oLat},${oLng}&daddr=${dest}`, gmaps, osm]
      : [
          `google.navigation:q=${dest}`,
          `geo:${dest}?q=${dest}(${named})`,
          gmaps,
          osm,
        ];

  return tryOpen(urls);
}

/** Drop a pin in the device map / OpenStreetMap (no navigation). */
export async function openInGoogleMapsApp(lat, lng, label = 'GENDA') {
  const latitude = num(lat);
  const longitude = num(lng);
  if (latitude == null || longitude == null) return false;

  const dest = `${latitude},${longitude}`;
  const named = encodeURIComponent(String(label || 'GENDA').slice(0, 80));
  const gmaps = `https://www.google.com/maps/search/?api=1&query=${dest}`;
  const osm = `https://www.openstreetmap.org/?mlat=${latitude}&mlon=${longitude}#map=17/${latitude}/${longitude}`;

  if (Platform.OS === 'web') {
    return tryOpen([gmaps, osm]);
  }

  const urls =
    Platform.OS === 'ios'
      ? [`maps:0,0?q=${named}@${dest}`, gmaps, osm]
      : [`geo:${dest}?q=${dest}(${named})`, gmaps, osm];

  return tryOpen(urls);
}
