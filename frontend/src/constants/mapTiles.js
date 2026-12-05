/**
 * OpenStreetMap street tiles only — no Google Maps / API keys.
 * Carto Voyager is primary on native: OSM.org often blanks UrlTile on Android
 * (missing User-Agent). Leaflet web keeps OSM France with Carto fallback.
 */
export const STREET_TILE = {
  /** Primary web (Leaflet) — OSM France is stable for high zoom */
  leaflet: 'https://{s}.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png',
  leafletSubdomains: 'abc',
  /** Primary native UrlTile — Carto (reliable on Android APK) */
  native: 'https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png',
  /** Fallbacks if primary tiles fail */
  fallbackLeaflet: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png',
  fallbackLeafletSubdomains: 'abcd',
  fallbackNative: 'https://tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png',
  /** Extra fallback — official OSM */
  osmLeaflet: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
  osmNative: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  attribution: '© OpenStreetMap',
  maxZoom: 19,
  minZoom: 3,
  /** Helps some tile CDNs that block empty UA (when UrlTile supports headers) */
  tileHeaders: {
    'User-Agent': 'GENDA/1.1.5 (Android; Leaflet WebView)',
    Accept: 'image/png,image/*;q=0.8,*/*;q=0.5',
  },
};

/** ~zoom 16–17 — street names readable after GPS is allowed */
export const STREET_DELTA = 0.0035;
