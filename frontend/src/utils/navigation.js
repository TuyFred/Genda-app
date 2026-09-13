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

/**
 * Open the Google Maps app on the phone for turn-by-turn driving.
 * Falls back to geo: then the Google Maps website.
 */
export async function openGoogleMapsNav(lat, lng, label = 'Destination') {
  const latitude = num(lat);
  const longitude = num(lng);
  if (latitude == null || longitude == null) return;

  const dest = `${latitude},${longitude}`;
  const named = encodeURIComponent(String(label || 'Destination').slice(0, 80));

  const urls =
    Platform.OS === 'ios'
      ? [
          `comgooglemaps://?daddr=${dest}&directionsmode=driving`,
          `https://www.google.com/maps/dir/?api=1&destination=${dest}&travelmode=driving`,
        ]
      : [
          `google.navigation:q=${dest}&mode=d`,
          `geo:${dest}?q=${dest}(${named})`,
          `https://www.google.com/maps/dir/?api=1&destination=${dest}&travelmode=driving`,
        ];

  await tryOpen(urls);
}

/** Open Google Maps with a full origin → destination route (tracking / passenger view). */
export async function openGoogleMapsRoute(fromLat, fromLng, toLat, toLng, label = 'GENDA trip') {
  const oLat = num(fromLat);
  const oLng = num(fromLng);
  const dLat = num(toLat);
  const dLng = num(toLng);
  if (dLat == null || dLng == null) return;

  if (oLat == null || oLng == null) {
    return openGoogleMapsNav(dLat, dLng, label);
  }

  const origin = `${oLat},${oLng}`;
  const dest = `${dLat},${dLng}`;
  const web = `https://www.google.com/maps/dir/?api=1&origin=${origin}&destination=${dest}&travelmode=driving`;

  const urls =
    Platform.OS === 'ios'
      ? [`comgooglemaps://?saddr=${origin}&daddr=${dest}&directionsmode=driving`, web]
      : [
          `google.navigation:q=${dest}&mode=d`,
          web,
          `geo:${dest}?q=${dest}(${encodeURIComponent(label)})`,
        ];

  await tryOpen(urls);
}

/** Drop a pin in the Google Maps app (no navigation). */
export async function openInGoogleMapsApp(lat, lng, label = 'GENDA') {
  const latitude = num(lat);
  const longitude = num(lng);
  if (latitude == null || longitude == null) return;

  const dest = `${latitude},${longitude}`;
  const named = encodeURIComponent(String(label || 'GENDA').slice(0, 80));
  const web = `https://www.google.com/maps/search/?api=1&query=${dest}`;

  const urls =
    Platform.OS === 'ios'
      ? [`comgooglemaps://?q=${dest}&center=${dest}&zoom=16`, web]
      : [`geo:${dest}?q=${dest}(${named})`, web];

  await tryOpen(urls);
}
