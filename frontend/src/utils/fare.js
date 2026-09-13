/** Same cash rounding the server uses (nearest 50 RWF). */
export function roundCash(amount) {
  return Math.round(Number(amount) / 50) * 50;
}

/** Kigali-realistic defaults: 500 base + 125/km ≈ 1,500 RWF for ~8 km */
export const FARE_BASE = 500;
export const FARE_RATE_PER_KM = 125;
export const FARE_MINIMUM = 500;
export const FARE_MAXIMUM = 5000;
export const FARE_PREVIEW_KMS = [1, 2, 3, 5, 8, 10];

export function haversineKm(a, b) {
  if (!a || !b) return 0;
  const toRad = (d) => (Number(d) * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.latitude - a.latitude);
  const dLng = toRad(b.longitude - a.longitude);
  const x =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.latitude)) * Math.cos(toRad(b.latitude)) * Math.sin(dLng / 2) ** 2;
  return Math.round(R * 2 * Math.atan2(Math.sqrt(x), Math.sqrt(1 - x)) * 100) / 100;
}

/**
 * Live fare preview (matches backend computeFairFare, without night).
 * Fare = base_fare + (km × per_km), then minimum, then maximum.
 */
export function previewFare(
  km,
  perKm = FARE_RATE_PER_KM,
  minimum = FARE_MINIMUM,
  maxFare = FARE_MAXIMUM,
  baseFare = FARE_BASE
) {
  const rate = Number(perKm) || FARE_RATE_PER_KM;
  const base = Number(baseFare);
  const min = Number(minimum) || FARE_MINIMUM;
  const max = Number(maxFare) || FARE_MAXIMUM;
  let price = (Number.isFinite(base) ? base : FARE_BASE) + Number(km) * rate;
  if (price < min) price = min;
  if (max > 0 && price > max) price = max;
  return roundCash(price);
}

export function fareFromCoords(from, to) {
  const km = haversineKm(from, to);
  return {
    km,
    perKm: FARE_RATE_PER_KM,
    baseFare: FARE_BASE,
    price: previewFare(km),
  };
}
