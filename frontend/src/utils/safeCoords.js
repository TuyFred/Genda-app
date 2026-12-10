/**
 * Permanent guards against MapLibre "Expected number, found null".
 * Number(null) === 0 — always reject null/undefined before Number().
 */

export function isFiniteCoord(lat, lng) {
  if (lat == null || lng == null) return false;
  const la = Number(lat);
  const ln = Number(lng);
  return Number.isFinite(la) && Number.isFinite(ln) && Math.abs(la) <= 90 && Math.abs(ln) <= 180;
}

export function toLatLng(input, altLat, altLng) {
  if (input == null && altLat == null) return null;
  if (typeof input === 'object') {
    const lat = input.latitude ?? input.lat ?? altLat;
    const lng = input.longitude ?? input.lng ?? altLng;
    if (!isFiniteCoord(lat, lng)) return null;
    return { latitude: Number(lat), longitude: Number(lng) };
  }
  if (!isFiniteCoord(input, altLat)) return null;
  return { latitude: Number(input), longitude: Number(altLat) };
}

export function filterLatLngList(list, getLat, getLng) {
  return (list || []).filter((item) => {
    const lat = getLat ? getLat(item) : item?.latitude ?? item?.lat;
    const lng = getLng ? getLng(item) : item?.longitude ?? item?.lng;
    return isFiniteCoord(lat, lng);
  });
}
