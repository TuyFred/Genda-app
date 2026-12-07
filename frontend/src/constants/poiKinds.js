/**
 * Named place signs for GENDA maps (OpenStreetMap amenities).
 * `glyph` is shown on the map pin; `icon` is FontAwesome5.
 */
export const POI_KINDS = {
  hospital: { color: '#DC2626', icon: 'plus-square', glyph: 'H+', labelKey: 'poiHospital' },
  pharmacy: { color: '#059669', icon: 'pills', glyph: 'Rx', labelKey: 'poiPharmacy' },
  market: { color: '#EA580C', icon: 'shopping-basket', glyph: 'Mk', labelKey: 'poiMarket' },
  church: { color: '#7C3AED', icon: 'church', glyph: '†', labelKey: 'poiChurch' },
  mosque: { color: '#0F766E', icon: 'moon', glyph: '☪', labelKey: 'poiMosque' },
  school: { color: '#2563EB', icon: 'graduation-cap', glyph: 'Sc', labelKey: 'poiSchool' },
  fuel: { color: '#64748B', icon: 'gas-pump', glyph: '⛽', labelKey: 'poiFuel' },
  bank: { color: '#1D4ED8', icon: 'university', glyph: 'Bk', labelKey: 'poiBank' },
  police: { color: '#1E3A8A', icon: 'shield-alt', glyph: 'P', labelKey: 'poiPolice' },
  airport: { color: '#0EA5E9', icon: 'plane', glyph: '✈', labelKey: 'poiAirport' },
  hotel: { color: '#DB2777', icon: 'bed', glyph: 'Ht', labelKey: 'poiHotel' },
  bus: { color: '#CA8A04', icon: 'bus', glyph: 'Bus', labelKey: 'poiBus' },
  restaurant: { color: '#EA580C', icon: 'utensils', glyph: 'Fd', labelKey: 'poiRestaurant' },
};

export function poiGlyph(kind, fallback = '•') {
  return POI_KINDS[kind]?.glyph || fallback;
}

export function poiColor(kind, fallback = '#EA580C') {
  return POI_KINDS[kind]?.color || fallback;
}

export function poiIcon(kind, fallback = 'map-marker-alt') {
  return POI_KINDS[kind]?.icon || fallback;
}
