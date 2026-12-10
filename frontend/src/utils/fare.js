/**
 * GENDA Rwanda moto fare (cash to rider, GENDA takes 0%).
 *
 * Aligned with RURA published rates effective 6 April 2026:
 * - City of Kigali: 59.28 Frw per passenger per km
 * - Intercity (Mu Ntara): 41.58 Frw per passenger per km
 * - Short place (≤2 km): 500 RWF only
 *
 * Formula: short → 500; else max(500, km × rate), round to nearest 10 RWF.
 * Detailed route tariffs: www.rura.rw
 */

export function roundCash(amount) {
  return Math.round(Number(amount) / 10) * 10;
}

export const FARE_BASE = 0;
export const FARE_RATE_PER_KM = 59.28;
export const FARE_RATE_INTERCITY = 41.58;
export const FARE_MINIMUM = 500;
export const FARE_SHORT_KM = 2;
export const FARE_SHORT_FARE = 500;
export const FARE_MAXIMUM = 8000;
export const FARE_PREVIEW_KMS = [1, 2, 3, 5, 7.4, 8, 10, 15];

/** Package delivery: higher base + weight surcharge (still fair for Kigali). */
export const PKG_BASE = 700;
export const PKG_RATE_PER_KM = 140;
export const PKG_PER_KG = 150;
export const PKG_MINIMUM = 800;

/** City of Kigali envelope for client-side fare zoning. */
const KIGALI = {
  minLat: -2.08,
  maxLat: -1.86,
  minLng: 29.98,
  maxLng: 30.28,
};

export function isInKigaliCity(latOrPoint, lng) {
  let latitude;
  let longitude;
  if (latOrPoint && typeof latOrPoint === 'object') {
    latitude = Number(latOrPoint.latitude ?? latOrPoint.lat);
    longitude = Number(latOrPoint.longitude ?? latOrPoint.lng);
  } else {
    latitude = Number(latOrPoint);
    longitude = Number(lng);
  }
  if (!Number.isFinite(latitude) || !Number.isFinite(longitude)) return false;
  return (
    latitude >= KIGALI.minLat &&
    latitude <= KIGALI.maxLat &&
    longitude >= KIGALI.minLng &&
    longitude <= KIGALI.maxLng
  );
}

export function isIntercityTrip(from, to) {
  if (!from || !to) return false;
  return !(isInKigaliCity(from) && isInKigaliCity(to));
}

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
  baseFare = FARE_BASE,
  { shortKm = FARE_SHORT_KM, shortFare = FARE_SHORT_FARE } = {}
) {
  const distance = Math.max(0, Number(km) || 0);
  const rate = Number(perKm) || FARE_RATE_PER_KM;
  const min = Number(minimum) || FARE_MINIMUM;
  const max = Number(maxFare) || FARE_MAXIMUM;
  const base = Number.isFinite(Number(baseFare)) ? Number(baseFare) : FARE_BASE;

  let price;
  if (distance <= shortKm) {
    price = shortFare;
  } else {
    price = base + distance * rate;
  }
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
  const intercity = isIntercityTrip(from, to);
  const perKm = intercity ? FARE_RATE_INTERCITY : FARE_RATE_PER_KM;
  return {
    km,
    perKm,
    baseFare: FARE_BASE,
    intercity,
    price: previewFare(km, perKm),
  };
}

/** True when server rates are pre–April 2026 GENDA defaults — use RURA 59.28/km instead. */
export function isLegacyPassengerRate(perKm, baseFare = FARE_BASE) {
  const rate = Number(perKm);
  const base = Number(baseFare);
  return (
    [0, 400, 500].includes(base) &&
    [100, 117, 120, 125, 130, 150, 200].includes(rate)
  );
}

/**
 * Passenger moto fare from estimate payload (road km preferred).
 * Short ≤2 km → 500 RWF; else RURA Kigali 59.28/km or intercity 41.58/km.
 */
export function resolvePassengerFare({
  km,
  perKm,
  baseFare,
  minimumFare,
  maxFare,
  serverPrice,
  intercity,
  from,
  to,
} = {}) {
  const distance = Math.max(0, Number(km) || 0);
  const tripIntercity =
    intercity != null ? !!intercity : from && to ? isIntercityTrip(from, to) : false;
  const legacy = isLegacyPassengerRate(perKm, baseFare);
  const defaultRate = tripIntercity ? FARE_RATE_INTERCITY : FARE_RATE_PER_KM;
  const rate = legacy || !Number(perKm) ? defaultRate : Number(perKm);
  const base = legacy || !Number.isFinite(Number(baseFare)) ? FARE_BASE : Number(baseFare);
  const price = previewFare(distance, rate, minimumFare, maxFare, base);
  const server = serverPrice != null ? Number(serverPrice) : null;
  const finalPrice =
    server != null && !legacy && Math.abs(server - price) <= 20 ? roundCash(server) : price;
  return {
    km: Math.round(distance * 100) / 100,
    price: finalPrice,
    perKm: rate,
    baseFare: base,
    intercity: tripIntercity,
  };
}
