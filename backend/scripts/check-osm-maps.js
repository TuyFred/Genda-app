/**
 * Probe OpenStreetMap / OSRM — GENDA does not use a Google Maps API key.
 * Run: node scripts/check-osm-maps.js
 */
const maps = require('../src/services/googleMapsService');

async function main() {
  const probe = await maps.probeKey();
  const route = await maps.getDirections(-1.9441, 30.0619, -1.9536, 30.1044);
  console.log(
    JSON.stringify(
      {
        provider: 'openstreetmap',
        google_api_key_required: false,
        nominatim_ok: !!probe.ok,
        routing_source: route?.source || null,
        distance_km: route?.distanceKm ?? null,
        live_map: true,
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
