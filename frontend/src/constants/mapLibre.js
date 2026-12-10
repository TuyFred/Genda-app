import { Colors } from './brand';

/**
 * GENDA map stack (no API keys):
 * - Display: MapLibre GL
 * - Raster tiles: OpenStreetMap (osmfr + osm.org) — free, no key
 * - GPS: Expo Location
 * - Live tracking: Socket.IO
 * - Routes: OSRM (backend)
 * - Addresses: Nominatim (backend)
 *
 * Do NOT use basemaps.cartocdn.com — CARTO now watermarks "API KEY REQUIRED".
 */

export const MAPLIBRE_CDN = {
  css: 'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css',
  js: 'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js',
};

/** Free vector styles — OpenFreeMap (kept for optional use; raster is default) */
export const OPENFREEMAP_STYLES = {
  liberty: 'https://tiles.openfreemap.org/styles/liberty',
  positron: 'https://tiles.openfreemap.org/styles/positron',
  bright: 'https://tiles.openfreemap.org/styles/bright',
};

export const GENDA_STYLE_URL = OPENFREEMAP_STYLES.positron;

/**
 * Raster OpenStreetMap only — no CARTO, no Google, no API key.
 * Primary: OSM France. Fallback source: OSM.org (switched on tile error).
 */
export const GENDA_RASTER_STYLE = {
  version: 8,
  name: 'GENDA OpenStreetMap',
  sources: {
    osmfr: {
      type: 'raster',
      tiles: [
        'https://a.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png',
        'https://b.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png',
        'https://c.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png',
      ],
      tileSize: 256,
      attribution: '© OpenStreetMap',
      maxzoom: 20,
    },
    osm: {
      type: 'raster',
      tiles: [
        'https://tile.openstreetmap.org/{z}/{x}/{y}.png',
      ],
      tileSize: 256,
      attribution: '© OpenStreetMap',
      maxzoom: 19,
    },
  },
  layers: [
    { id: 'osmfr', type: 'raster', source: 'osmfr', minzoom: 0, maxzoom: 22 },
  ],
};

/** Style that uses only OSM.org (second choice if osmfr fails). */
export const GENDA_RASTER_STYLE_OSM = {
  version: 8,
  name: 'GENDA OpenStreetMap.org',
  sources: {
    osm: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      attribution: '© OpenStreetMap',
      maxzoom: 19,
    },
  },
  layers: [{ id: 'osm', type: 'raster', source: 'osm', minzoom: 0, maxzoom: 22 }],
};

export const GENDA_PAINT_OVERRIDES = [
  { idIncludes: 'water', prop: 'fill-color', value: '#B8D4E8' },
  { idIncludes: 'park', prop: 'fill-color', value: '#D4EBDA' },
  { idIncludes: 'building', prop: 'fill-color', value: '#E8EEF5' },
];

export const MAP_BRAND = {
  route: Colors.primary,
  routeOutline: '#1A3A6B',
  pickup: '#16A34A',
  drop: Colors.cta,
  rider: '#EAB308',
  user: Colors.primary,
  badge: '© OpenStreetMap',
};
