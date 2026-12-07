/**
 * Deprecated — GENDA no longer uses Google Maps API keys.
 * Use: node scripts/check-osm-maps.js
 */
console.log(
  JSON.stringify(
    {
      google_maps_enabled: false,
      google_api_key_required: false,
      message: 'GENDA uses OpenStreetMap + OSRM + phone GPS + Socket.IO. Run check-osm-maps.js instead.',
    },
    null,
    2
  )
);
