/**
 * GENDA Rwanda moto fare (cash to rider, GENDA takes 0%).
 * Calibrated to market reference: 7.4 km · ~19 min ≈ 1,460 RWF
 * Formula: base + (km × perKm), then min/max, then round to nearest 10 RWF.
 */
export function roundCash(amount) {
  return Math.round(Number(amount) / 10) * 10;
}

export const FARE_BASE = 500;
export const FARE_RATE_PER_KM = 130;
export const FARE_MINIMUM = 500;
export const FARE_MAXIMUM = 8000;
export const FARE_PREVIEW_KMS = [1, 2, 3, 5, 7.4, 8, 10];

/** Package delivery: higher base + weight surcharge (still fair for Kigali). */
export const PKG_BASE = 700;
export const PKG_RATE_PER_KM = 140;
export const PKG_PER_KG = 150;
export const PKG_MINIMUM = 800;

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

export function previewPackageFare(km, weightKg = 1) {
  const w = Math.max(0.5, Number(weightKg) || 1);
  let price = PKG_BASE + Number(km) * PKG_RATE_PER_KM + w * PKG_PER_KG;
  if (price < PKG_MINIMUM) price = PKG_MINIMUM;
  if (price > FARE_MAXIMUM) price = FARE_MAXIMUM;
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

/** True when server rates are old passenger defaults — use calibrated 500 + 130/km instead. */
export function isLegacyPassengerRate(perKm, baseFare = FARE_BASE) {
  const rate = Number(perKm);
  const base = Number(baseFare);
  return [0, 400, 500].includes(base) && [100, 120, 125].includes(rate);
}

/**
 * Passenger moto fare from estimate payload (road km preferred).
 * Always fair Rwanda cash: 500 + 130×km → ~1,460 RWF for 7.4 km.
 */
export function resolvePassengerFare({ km, perKm, baseFare, minimumFare, maxFare, serverPrice } = {}) {
  const distance = Math.max(0, Number(km) || 0);
  const legacy = isLegacyPassengerRate(perKm, baseFare);
  const rate = legacy || !Number(perKm) ? FARE_RATE_PER_KM : Number(perKm);
  const base = legacy || !Number.isFinite(Number(baseFare)) ? FARE_BASE : Number(baseFare);
  const price = previewFare(distance, rate, minimumFare, maxFare, base);
  // If server already matches market formula, keep it; otherwise prefer calibrated price
  const server = serverPrice != null ? Number(serverPrice) : null;
  const finalPrice =
    server != null && !legacy && Math.abs(server - price) <= 20 ? roundCash(server) : price;
  return {
    km: Math.round(distance * 100) / 100,
    price: finalPrice,
    perKm: rate,
    baseFare: base,
  };
}
