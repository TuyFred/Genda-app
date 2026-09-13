const config = require('../config');
const { isNightTime, haversineKm } = require('../utils/helpers');
const { query } = require('../config/db');
const { getDirections } = require('./googleMapsService');

const INCLUDED_KM = 0;
const MIN_BILLABLE_KM = 0.3;

/** Sanity bounds only — admin values in the database drive the live fare. */
const FARE_LIMITS = {
  baseFare: [0, 50000],
  perKm: [1, 5000],
  minimum: [0, 100000],
  maxFare: [500, 500000],
  night: [0, 50],
  nightHour: [0, 23],
};

function clamp(n, min, max) {
  const v = Number(n);
  if (!Number.isFinite(v)) return min;
  return Math.min(max, Math.max(min, v));
}

function clampFareField(n, range, fallback) {
  const [min, max] = range;
  const v = Number(n);
  if (!Number.isFinite(v)) return fallback;
  return Math.min(max, Math.max(min, v));
}

function roundCash(amount) {
  return Math.round(Number(amount) / 50) * 50;
}

async function getPricing() {
  const rows = await query('SELECT * FROM pricing_config WHERE is_active = 1 ORDER BY id DESC LIMIT 1');
  const base = rows.length
    ? rows[0]
    : {
        base_fare: config.pricing.baseFare,
        per_km: config.pricing.perKm,
        per_minute: 0,
        minimum_fare: config.pricing.minimumFare || config.pricing.baseFare,
        night_fee_percent: config.pricing.nightFeePercent,
        max_fare: config.pricing.maxFare,
      };
  return {
    ...base,
    night_start_hour: Number(base.night_start_hour ?? config.pricing.nightStartHour),
    night_end_hour: Number(base.night_end_hour ?? config.pricing.nightEndHour),
    included_km: INCLUDED_KM,
  };
}

/**
 * Charge the real moto road distance from OSRM (streets a rider can pass).
 */
function fairBillableKm(roadKm, pickupLat, pickupLng, dropLat, dropLng, maxBillableKm) {
  const road = Number(roadKm);
  if (Number.isFinite(road) && road > 0) {
    return Math.min(Math.max(road, MIN_BILLABLE_KM), maxBillableKm);
  }
  const straight = haversineKm(
    Number(pickupLat),
    Number(pickupLng),
    Number(dropLat),
    Number(dropLng)
  );
  return Math.min(Math.max(straight || MIN_BILLABLE_KM, MIN_BILLABLE_KM), maxBillableKm);
}

/**
 * Dynamic fare from admin-saved pricing_config (Kigali-realistic):
 * fare = base_fare + (km × per_km), then raise to minimum, then cap at maximum.
 * Night percent applies only inside the admin night window (Kigali time).
 * Example defaults: 500 + 125×8 km ≈ 1,500 RWF (Kimironko → Downtown).
 */
function computeFairFare(pricing, billableKm) {
  const baseFare = clampFareField(
    pricing.base_fare,
    FARE_LIMITS.baseFare,
    config.pricing.baseFare
  );
  const perKm = clampFareField(pricing.per_km, FARE_LIMITS.perKm, config.pricing.perKm);
  const minimum = clampFareField(
    pricing.minimum_fare,
    FARE_LIMITS.minimum,
    config.pricing.minimumFare
  );
  const maxFare = clampFareField(
    pricing.max_fare || config.pricing.maxFare,
    FARE_LIMITS.maxFare,
    config.pricing.maxFare
  );
  const nightPct = clampFareField(
    pricing.night_fee_percent,
    FARE_LIMITS.night,
    config.pricing.nightFeePercent
  );
  const nightStart = clampFareField(
    pricing.night_start_hour,
    FARE_LIMITS.nightHour,
    config.pricing.nightStartHour
  );
  const nightEnd = clampFareField(
    pricing.night_end_hour,
    FARE_LIMITS.nightHour,
    config.pricing.nightEndHour
  );

  const km = Math.max(Number(billableKm) || 0, MIN_BILLABLE_KM);
  const distanceCharge = km * perKm;
  let price = baseFare + distanceCharge;
  let nightFee = 0;

  if (isNightTime(new Date(), nightStart, nightEnd)) {
    nightFee = price * (nightPct / 100);
    price += nightFee;
  }

  let minApplied = false;
  let capped = false;
  if (price < minimum) {
    price = minimum;
    minApplied = true;
    nightFee = 0;
  }
  if (price > maxFare) {
    price = maxFare;
    capped = true;
    nightFee = Math.min(nightFee, maxFare);
  }

  return {
    baseFare: Math.round(baseFare),
    perKm,
    minimumFare: minimum,
    maxFare,
    extraKm: Math.round(km * 100) / 100,
    distanceCharge: Math.round(distanceCharge),
    nightFee: Math.round(nightFee),
    nightFeePercent: nightPct,
    nightStartHour: nightStart,
    nightEndHour: nightEnd,
    estimatedPrice: roundCash(price),
    capped,
    minApplied,
    includedKm: 0,
  };
}

/**
 * Fare to pay rider (estimate only — GENDA does not process payment).
 * Same formula for every passenger and rider.
 */
async function calculateRidePrice(pickupLat, pickupLng, dropLat, dropLng) {
  const pricing = await getPricing();
  const route = await getDirections(pickupLat, pickupLng, dropLat, dropLng);
  const maxBillableKm = Number(config.pricing.maxBillableKm) || 18;
  const billableKm = fairBillableKm(
    route.distanceKm,
    pickupLat,
    pickupLng,
    dropLat,
    dropLng,
    maxBillableKm
  );
  const etaSeconds = Math.max(60, Number(route.durationSeconds) || 60);
  const etaMinutes = Math.max(1, Math.round(etaSeconds / 60));
  const fare = computeFairFare(pricing, billableKm);

  return {
    distanceKm: Math.round(billableKm * 100) / 100,
    roadDistanceKm: route.distanceKm,
    baseFare: fare.baseFare,
    perKm: fare.perKm,
    perMinute: 0,
    minimumFare: fare.minimumFare,
    maxFare: fare.maxFare,
    extraKm: fare.extraKm,
    distanceCharge: fare.distanceCharge,
    includedKm: 0,
    nightFee: fare.nightFee,
    estimatedPrice: fare.estimatedPrice,
    fareCapped: fare.capped,
    minApplied: fare.minApplied,
    etaSeconds,
    etaMinutes,
    nightStartHour: fare.nightStartHour,
    nightEndHour: fare.nightEndHour,
    nightFeePercent: fare.nightFeePercent,
    isNight: isNightTime(new Date(), fare.nightStartHour, fare.nightEndHour),
    currency: 'RWF',
    fare_to_pay_rider: fare.estimatedPrice,
    payment_note: 'Pay this amount directly to the rider. The rider receives 100%. GENDA does not take a cut.',
    fair_fare: true,
    rider_receives: fare.estimatedPrice,
    passenger_pays: fare.estimatedPrice,
    genda_commission: 0,
    route_coordinates: route.polyline,
    route_source: route.source,
  };
}

async function calculateDeliveryPrice(pickupLat, pickupLng, dropLat, dropLng, weightKg = 1) {
  const pricing = await getPricing();
  const route = await getDirections(pickupLat, pickupLng, dropLat, dropLng);
  const maxBillableKm = Number(config.pricing.maxBillableKm) || 18;
  const billableKm = fairBillableKm(
    route.distanceKm,
    pickupLat,
    pickupLng,
    dropLat,
    dropLng,
    maxBillableKm
  );
  const extraKm = billableKm;
  const maxFare = clampFareField(
    pricing.max_fare || config.pricing.maxFare,
    FARE_LIMITS.maxFare,
    config.pricing.maxFare
  );
  const minimum = clampFareField(
    pricing.minimum_fare,
    FARE_LIMITS.minimum,
    config.pricing.minimumFare
  );
  let price =
    clampFareField(pricing.base_fare, FARE_LIMITS.baseFare, config.pricing.baseFare) +
    extraKm * clampFareField(pricing.per_km, FARE_LIMITS.perKm, config.pricing.perKm) +
    Number(weightKg) * Number(pricing.delivery_per_kg || config.pricing.deliveryPerKg);

  if (isNightTime(new Date(), pricing.night_start_hour, pricing.night_end_hour)) {
    price += price * (clampFareField(pricing.night_fee_percent, FARE_LIMITS.night, 5) / 100);
  }
  if (price < minimum) price = minimum;
  if (price > maxFare) price = maxFare;

  return {
    distanceKm: Math.round(billableKm * 100) / 100,
    estimatedPrice: roundCash(price),
    currency: 'RWF',
    route_coordinates: route.polyline,
  };
}

module.exports = {
  getPricing,
  calculateRidePrice,
  calculateDeliveryPrice,
  computeFairFare,
  fairBillableKm,
  clamp,
  clampFareField,
  FARE_LIMITS,
};
