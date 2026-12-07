/**
 * Tile / style providers for GENDA maps (MapLibre).
 * Prefer OpenFreeMap vector styles; raster URLs are fallbacks only.
 * No Google Maps / API keys.
 */
import { GENDA_STYLE_URL, OPENFREEMAP_STYLES, GENDA_RASTER_STYLE } from './mapLibre';

export const STREET_TILE = {
  /** MapLibre vector style (primary) */
  styleUrl: GENDA_STYLE_URL,
  styles: OPENFREEMAP_STYLES,
  rasterStyle: GENDA_RASTER_STYLE,

  /** Legacy Leaflet-compatible raster URLs (fallback / tools) */
  leaflet: 'https://{s}.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png',
  leafletSubdomains: 'abc',
  native: 'https://basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png',
  fallbackLeaflet: 'https://{s}.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png',
  fallbackLeafletSubdomains: 'abcd',
  fallbackNative: 'https://tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png',
  osmLeaflet: 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png',
  osmNative: 'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
  attribution: '© OpenStreetMap · OpenFreeMap · MapLibre',
  maxZoom: 19,
  minZoom: 3,
  tileHeaders: {
    'User-Agent': 'GENDA/1.1.7 (MapLibre; OpenStreetMap)',
    Accept: 'image/png,image/*;q=0.8,*/*;q=0.5',
  },
};

/** ~zoom 16–17 — street names readable after GPS is allowed */
export const STREET_DELTA = 0.0035;
