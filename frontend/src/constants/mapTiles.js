/**
 * OpenStreetMap street tiles only — no Google Maps / API keys.
 * Multiple free endpoints so zoom still works if one host rate-limits.
 */
export const STREET_TILE = {
  /** Primary web (Leaflet) — OSM France is stable for high zoom */
  leaflet: 'https://{s}.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png',
  leafletSubdomains: 'abc',
  /** Primary native UrlTile */
  native: 'https://tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png',
  /** Fallbacks if primary tiles fail */
  fallbackLeaflet: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png',
  fallbackLeafletSubdomains: 'abcd',
  fallbackNative: 'https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png',
  /** Extra fallback — official OSM */
  osmLeaflet: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
  osmNative: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  attribution: '© OpenStreetMap',
  maxZoom: 20,
  minZoom: 3,
};

/** ~zoom 16–17 — street names readable after GPS is allowed */
export const STREET_DELTA = 0.0035;
