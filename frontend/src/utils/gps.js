import { Platform } from 'react-native';
import * as Location from 'expo-location';

function hasBrowserGps() {
  return typeof navigator !== 'undefined' && !!navigator.geolocation;
}

function toCoords(loc) {
  const c = loc?.coords;
  if (!c) return null;
  const latitude = Number(c.latitude);
  const longitude = Number(c.longitude);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  return {
    latitude,
    longitude,
    heading: c.heading,
    speed: c.speed,
    accuracy: c.accuracy,
  };
}

function browserPosition(options) {
  return new Promise((resolve, reject) => {
    navigator.geolocation.getCurrentPosition(resolve, reject, options);
  });
}

/**
 * Ask the phone / browser to turn on GPS and allow GENDA to read live location.
 */
export async function ensurePhoneGps() {
  if (Platform.OS === 'web') {
    if (!hasBrowserGps()) return { ok: false, status: 'unavailable' };
    return { ok: true, status: 'granted' };
  }

  try {
    const services = await Location.hasServicesEnabledAsync();
    if (!services) {
      try {
        await Location.enableNetworkProviderAsync();
      } catch {
        return { ok: false, status: 'services_off' };
      }
    }
  } catch {
    /* continue to permission request */
  }

  const fg = await Location.requestForegroundPermissionsAsync();
  if (fg.status !== 'granted') {
    return { ok: false, status: fg.status };
  }

  try {
    await Location.enableNetworkProviderAsync();
  } catch {
    /* Android only; ignore on iOS / Expo Go */
  }
  return { ok: true, status: 'granted' };
}

async function getBrowserGps() {
  if (!hasBrowserGps()) return null;
  const attempts = [
    { enableHighAccuracy: true, timeout: 12000, maximumAge: 2000 },
    { enableHighAccuracy: true, timeout: 20000, maximumAge: 10000 },
    { enableHighAccuracy: false, timeout: 15000, maximumAge: 30000 },
  ];
  for (const opts of attempts) {
    try {
      const loc = await browserPosition(opts);
      const coords = toCoords(loc);
      if (coords) return coords;
    } catch {
      /* try next accuracy */
    }
  }
  return null;
}

function accurateEnough(coords, maxMeters) {
  const meters = Number(coords?.accuracy);
  return Number.isFinite(meters) && meters >= 0 && meters <= maxMeters;
}

/**
 * One-shot live GPS from the phone (or browser geolocation on web).
 * Prefers a tight fix, but still returns a usable pin on Android when the
 * first reading is coarse — otherwise map + booking never start.
 */
export async function getPhoneGps() {
  const gate = await ensurePhoneGps();
  if (!gate.ok) return { ok: false, status: gate.status, coords: null };

  if (Platform.OS === 'web') {
    const coords = await getBrowserGps();
    if (coords) return { ok: true, status: 'granted', coords };
    return { ok: false, status: 'unavailable', coords: null };
  }

  // Skip BestForNavigation on first pass — it hangs or OOMs on some low-end Androids.
  const accuracies = [
    Location.Accuracy.High,
    Location.Accuracy.Balanced,
    Location.Accuracy.Low,
  ];
  let best = null;
  for (const accuracy of accuracies) {
    try {
      const loc = await Location.getCurrentPositionAsync({
        accuracy,
        mayShowUserSettingsDialog: true,
      });
      const coords = toCoords(loc);
      if (!coords) continue;
      const meters = Number(coords.accuracy);
      if (
        !best ||
        (Number.isFinite(meters) && meters < Number(best.accuracy ?? 99999))
      ) {
        best = coords;
      }
      // Prefer a good fix when available
      if (accurateEnough(coords, 250)) {
        return { ok: true, status: 'granted', coords };
      }
    } catch {
      /* try a looser accuracy */
    }
  }

  try {
    const last = await Location.getLastKnownPositionAsync();
    const coords = toCoords(last);
    if (coords) {
      const meters = Number(coords.accuracy);
      if (
        !best ||
        (Number.isFinite(meters) && meters < Number(best.accuracy ?? 99999))
      ) {
        best = coords;
      }
    }
  } catch {
    /* none */
  }

  // Accept any valid pin so booking/map can proceed; UI can still refine via watch.
  if (best) return { ok: true, status: 'granted', coords: best };
  return { ok: false, status: 'unavailable', coords: null };
}

/**
 * Stream live GPS. Returns a handle with .remove().
 */
export async function watchPhoneGps(onChange, opts = {}) {
  if (Platform.OS === 'web' && hasBrowserGps()) {
    const id = navigator.geolocation.watchPosition(
      (pos) => {
        const coords = toCoords(pos);
        if (coords) onChange(coords);
      },
      () => {},
      {
        enableHighAccuracy: true,
        maximumAge: opts.maximumAge ?? 2000,
        timeout: opts.timeout ?? 15000,
      }
    );
    return { remove: () => navigator.geolocation.clearWatch(id) };
  }

  return Location.watchPositionAsync(
    {
      accuracy: opts.accuracy || Location.Accuracy.High,
      timeInterval: opts.timeInterval || 2000,
      distanceInterval: opts.distanceInterval ?? 5,
      mayShowUserSettingsDialog: true,
    },
    (pos) => {
      const coords = toCoords(pos);
      if (coords) onChange(coords);
    }
  );
}

export function regionFromCoords(coords, delta = 0.008) {
  if (!coords) return null;
  const latitude = Number(coords.latitude ?? coords.lat);
  const longitude = Number(coords.longitude ?? coords.lng);
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return null;
  return {
    latitude,
    longitude,
    latitudeDelta: delta,
    longitudeDelta: delta,
  };
}

/** Read lat/lng from native maps or Leaflet press events. */
export function coordFromMapEvent(e) {
  const n = e?.nativeEvent || e || {};
  const c = n.coordinate || n.latlng || n;
  const lat = Number(c?.latitude ?? c?.lat);
  const lng = Number(c?.longitude ?? c?.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
  return { latitude: lat, longitude: lng };
}

export function placeFromMapEvent(e) {
  const coords = coordFromMapEvent(e);
  if (!coords) return null;
  const n = e?.nativeEvent || e || {};
  return {
    ...coords,
    name: n.name || n.placeName || null,
  };
}
