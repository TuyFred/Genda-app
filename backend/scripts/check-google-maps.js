/**
 * Prints API statuses only — never the key.
 * Run: node scripts/check-google-maps.js
 */
require('dotenv').config();
const axios = require('axios');
const maps = require('../src/services/googleMapsService');

function key() {
  return process.env.GOOGLE_MAPS_API_KEY || '';
}

async function probe(name, url, params) {
  const { data } = await axios.get(url, {
    params: { ...params, key: key() },
    timeout: 12000,
  });
  return {
    name,
    status: data.status,
    error: data.error_message || null,
    count: data.results?.length || data.routes?.length || data.predictions?.length || 0,
  };
}

(async () => {
  const out = { has_key: maps.hasKey() };
  const tests = [
    probe('geocode', 'https://maps.googleapis.com/maps/api/geocode/json', {
      address: 'Kigali, Rwanda',
      region: 'rw',
    }),
    probe('directions', 'https://maps.googleapis.com/maps/api/directions/json', {
      origin: '-1.9441,30.0619',
      destination: '-1.9536,30.0605',
      mode: 'driving',
    }),
    probe('places', 'https://maps.googleapis.com/maps/api/place/autocomplete/json', {
      input: 'Kimironko',
      components: 'country:rw',
    }),
  ];
  for (const t of tests) {
    try {
      const r = await t;
      out[r.name] = { status: r.status, error: r.error, count: r.count };
    } catch (e) {
      out[e.config ? 'network' : 'unknown'] = e.message;
    }
  }
  console.log(JSON.stringify(out, null, 2));
})();
