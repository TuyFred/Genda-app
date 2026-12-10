import { Colors } from './brand';

/**
 * GENDA map stack (no Google Maps API key):
 * - Display: MapLibre GL
 * - Vector tiles: OpenFreeMap (OSM data, free)
 * - Raster fallback: CARTO Voyager (OSM-based)
 * - GPS: Expo Location
 * - Live tracking: Socket.IO
 * - Routes: OSRM (backend)
 * - Addresses: Nominatim (backend)
 */

export const MAPLIBRE_CDN = {
  css: 'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css',
  js: 'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js',
};

/** Free vector styles — OpenFreeMap, no API key */
export const OPENFREEMAP_STYLES = {
  liberty: 'https://tiles.openfreemap.org/styles/liberty',
  positron: 'https://tiles.openfreemap.org/styles/positron',
  bright: 'https://tiles.openfreemap.org/styles/bright',
};

/**
 * Prefer raster in MapView.web — OpenFreeMap vector styles still emit
 * MapLibre worker "Expected number, found null" on some tiles/filters.
 * Liberty/positron kept for native WebView HTML builder fallback.
 */
export const GENDA_STYLE_URL = OPENFREEMAP_STYLES.positron;

/** Raster fallback if WebGL / vector tiles fail */
export const GENDA_RASTER_STYLE = {
  version: 8,
  name: 'GENDA OSM Raster',
  sources: {
    carto: {
      type: 'raster',
      tiles: [
        'https://a.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png',
        'https://b.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png',
        'https://c.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png',
        'https://d.basemaps.cartocdn.com/rastertiles/voyager/{z}/{x}/{y}.png',
      ],
      tileSize: 256,
      attribution: '© OpenStreetMap © CARTO',
      maxzoom: 19,
    },
    osm: {
      type: 'raster',
      tiles: [
        'https://a.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png',
        'https://b.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png',
        'https://c.tile.openstreetmap.fr/osmfr/{z}/{x}/{y}.png',
      ],
      tileSize: 256,
      attribution: '© OpenStreetMap',
      maxzoom: 19,
    },
  },
  layers: [
    { id: 'carto', type: 'raster', source: 'carto', minzoom: 0, maxzoom: 22 },
  ],
};

/** Light GENDA tint — keep street/place labels readable (friendly bright basemap) */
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
  badge: 'MapLibre · © OpenStreetMap',
};
