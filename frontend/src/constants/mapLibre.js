import { Colors } from './brand';

/**
 * GENDA motorcycle ride maps — MapLibre GL (open-source) + OpenStreetMap.
 *
 * MapLibre powers:
 * 1. Interactive map of Kigali / Rwanda
 * 2. Passenger live GPS (Expo Location → blue user marker)
 * 3. Nearby motorcycle riders (green / amber markers)
 * 4. Pickup (A) and destination (B) markers
 * 5. Road routes passenger → destination (OSRM polyline)
 * 6. Live rider tracking during a trip (Socket.IO → marker moves)
 * 7. Accepted-ride markers on track / rider screens
 *
 * No Google Maps. No CARTO. No API key for tiles.
 */

/** Kigali city center — default camera when GPS is not ready yet */
export const KIGALI_MAP = {
  latitude: -1.9441,
  longitude: 30.0619,
  latitudeDelta: 0.08,
  longitudeDelta: 0.08,
  zoom: 12,
};

export const MAPLIBRE_CDN = {
  css: 'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.css',
  js: 'https://unpkg.com/maplibre-gl@4.7.1/dist/maplibre-gl.js',
};

/** Optional vector styles (OpenFreeMap). Raster OSM is the runtime default. */
export const OPENFREEMAP_STYLES = {
  liberty: 'https://tiles.openfreemap.org/styles/liberty',
  positron: 'https://tiles.openfreemap.org/styles/positron',
  bright: 'https://tiles.openfreemap.org/styles/bright',
};

export const GENDA_STYLE_URL = OPENFREEMAP_STYLES.positron;

/**
 * Raster OpenStreetMap only — free tiles, no API key.
 * Primary: OSM France. Fallback: OSM.org.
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
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      attribution: '© OpenStreetMap',
      maxzoom: 19,
    },
  },
  layers: [{ id: 'osmfr', type: 'raster', source: 'osmfr', minzoom: 0, maxzoom: 22 }],
};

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
  badge: 'MapLibre · © OpenStreetMap',
  engine: 'maplibre-gl',
};
