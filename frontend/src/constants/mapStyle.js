/**
 * Clean Google Maps style for GENDA (Expo Go + native).
 * Soft roads, muted POIs, Rwanda-friendly greens.
 */
export const GENDA_MAP_STYLE = [
  { elementType: 'geometry', stylers: [{ color: '#f0f4f2' }] },
  { elementType: 'labels.text.fill', stylers: [{ color: '#3d4f46' }] },
  { elementType: 'labels.text.stroke', stylers: [{ color: '#f5f8f6' }] },
  {
    featureType: 'administrative',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#c5d4cc' }],
  },
  {
    featureType: 'poi',
    elementType: 'geometry',
    stylers: [{ color: '#e4efe8' }],
  },
  {
    featureType: 'poi',
    elementType: 'labels.icon',
    stylers: [{ visibility: 'off' }],
  },
  {
    featureType: 'poi.park',
    elementType: 'geometry',
    stylers: [{ color: '#d4ebda' }],
  },
  {
    featureType: 'road',
    elementType: 'geometry',
    stylers: [{ color: '#ffffff' }],
  },
  {
    featureType: 'road',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#d7e3dc' }],
  },
  {
    featureType: 'road.highway',
    elementType: 'geometry',
    stylers: [{ color: '#dceee4' }],
  },
  {
    featureType: 'road.highway',
    elementType: 'geometry.stroke',
    stylers: [{ color: '#b8d4c4' }],
  },
  {
    featureType: 'transit',
    stylers: [{ visibility: 'off' }],
  },
  {
    featureType: 'water',
    elementType: 'geometry',
    stylers: [{ color: '#b8d4e8' }],
  },
];
