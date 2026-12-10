const { ok, fail } = require('../utils/response');
const maps = require('../services/googleMapsService');

async function directions(req, res) {
  try {
    const { origin_lat, origin_lng, dest_lat, dest_lng } = req.query;
    if ([origin_lat, origin_lng, dest_lat, dest_lng].some((v) => v === undefined)) {
      return fail(res, 'origin_lat, origin_lng, dest_lat, dest_lng required', 400);
    }
    const result = await maps.getDirections(
      Number(origin_lat),
      Number(origin_lng),
      Number(dest_lat),
      Number(dest_lng)
    );
    return ok(res, { route: result, live_map: true });
  } catch (err) {
    console.error('directions error', err.message);
    return fail(res, 'Failed to get directions', 500);
  }
}

async function autocomplete(req, res) {
  try {
    const { input, session_token, lat, lng } = req.query;
    const predictions = await maps.autocompletePlaces(input, session_token, { lat, lng });
    return ok(res, { predictions, live_map: true });
  } catch (err) {
    console.error('autocomplete error', err.message);
    return fail(res, 'Failed to autocomplete places', 500);
  }
}

async function details(req, res) {
  try {
    const { place_id } = req.query;
    if (!place_id) return fail(res, 'place_id required', 400);
    const place = await maps.placeDetails(place_id);
    if (!place) return fail(res, 'Place not found', 404);
    return ok(res, { place });
  } catch (err) {
    console.error('place details error', err.message);
    return fail(res, 'Failed to load place', 500);
  }
}

async function geocode(req, res) {
  try {
    const { address, lat, lng } = req.query;
    if (lat != null && lng != null) {
      const place = await maps.reverseGeocode(Number(lat), Number(lng));
      return ok(res, { place });
    }
    if (!address) return fail(res, 'address or lat/lng required', 400);
    const place = await maps.geocodeAddress(address);
    // Soft miss — client falls back to local Rwanda places / Nominatim
    return ok(res, { place: place || null, found: Boolean(place) });
  } catch (err) {
    console.error('geocode error', err.message);
    return fail(res, 'Failed to geocode', 500);
  }
}

async function nearby(req, res) {
  try {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
      return fail(res, 'lat and lng required', 400);
    }
    const places = await maps.nearbyPlaces(lat, lng);
    return ok(res, { places, live_map: true });
  } catch (err) {
    console.error('nearby error', err.message);
    return fail(res, 'Failed to load nearby places', 500);
  }
}

async function status(req, res) {
  const probe = await maps.probeKey();
  return ok(res, {
    live_map: true,
    display: 'maplibre',
    provider: 'openfreemap',
    map_data: 'openstreetmap',
    tiles: 'openfreemap+carto_fallback',
    routing: 'osrm',
    geocoding: 'photon+nominatim',
    geolocation: true,
    socket_io: true,
    google_maps_enabled: false,
    google_maps_ok: false,
    google_api_key_required: false,
    osm_ok: !!probe.ok,
    google_status: 'disabled',
    message:
      'GENDA: MapLibre + OpenStreetMap (OpenFreeMap tiles), OSRM routes, Photon+Nominatim search, Expo Location GPS, Socket.IO tracking — no Google Maps API key.',
  });
}

module.exports = { directions, autocomplete, details, geocode, nearby, status };
