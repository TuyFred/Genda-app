const { query } = require('../config/db');
const { haversineKm } = require('../utils/helpers');

const DROP_ARRIVE_METERS = 180;
const MIN_MOVEMENT_METERS = 120;
const MIN_MOVEMENT_RATIO = 0.1;

const STATUS_TRANSITIONS = {
  accepted: ['requested'],
  rider_arrived: ['accepted'],
  in_progress: ['rider_arrived'],
  completed: ['in_progress'],
  cancelled: ['requested', 'accepted', 'rider_arrived', 'in_progress'],
};

function validateStatusTransition(current, next) {
  const allowed = STATUS_TRANSITIONS[next];
  if (!allowed) return { ok: false, reason: 'Invalid status' };
  if (allowed.includes(current)) return { ok: true };
  return {
    ok: false,
    reason: `Cannot change trip from "${current}" to "${next}". Follow the trip steps in order.`,
  };
}

function trailMaxDistanceM(trail, fromLat, fromLng) {
  let maxM = 0;
  for (const p of trail) {
    const d = haversineKm(fromLat, fromLng, Number(p.lat), Number(p.lng)) * 1000;
    if (d > maxM) maxM = d;
  }
  return maxM;
}

async function validateTripCompletion(ride, { skipMovementCheck = false } = {}) {
  if (ride.status !== 'in_progress') {
    return {
      ok: false,
      reason: 'Start the trip first, then follow the map route before ending it.',
      code: 'must_start_first',
    };
  }

  const [rider] = await query(
    'SELECT current_lat, current_lng, last_location_at FROM riders WHERE id = ?',
    [ride.rider_id]
  );
  if (!rider?.current_lat || !rider?.current_lng) {
    return {
      ok: false,
      reason: 'Rider GPS is missing. Keep location on and try again.',
      code: 'no_gps',
    };
  }

  const dropLat = Number(ride.dropoff_lat);
  const dropLng = Number(ride.dropoff_lng);
  const pickupLat = Number(ride.pickup_lat);
  const pickupLng = Number(ride.pickup_lng);

  if (!Number.isFinite(dropLat) || !Number.isFinite(dropLng)) {
    return { ok: false, reason: 'Destination coordinates missing', code: 'bad_dropoff' };
  }

  const distToDropM =
    haversineKm(Number(rider.current_lat), Number(rider.current_lng), dropLat, dropLng) * 1000;

  if (distToDropM > DROP_ARRIVE_METERS) {
    return {
      ok: false,
      reason: `You are about ${Math.round(distToDropM)} m from the destination. Navigate closer on the map before ending the trip.`,
      code: 'too_far_from_dropoff',
      meters_from_dropoff: Math.round(distToDropM),
    };
  }

  if (skipMovementCheck) return { ok: true };

  const tripKm =
    Number(ride.distance_km) ||
    haversineKm(pickupLat, pickupLng, dropLat, dropLng);
  const minMoveM = Math.max(MIN_MOVEMENT_METERS, tripKm * 1000 * MIN_MOVEMENT_RATIO);

  const trail = await query(
    `SELECT lat, lng FROM ride_locations WHERE ride_id = ? ORDER BY recorded_at ASC LIMIT 500`,
    [ride.id]
  );

  let maxMoveM = trailMaxDistanceM(trail, pickupLat, pickupLng);
  const riderMoveM =
    haversineKm(pickupLat, pickupLng, Number(rider.current_lat), Number(rider.current_lng)) * 1000;
  maxMoveM = Math.max(maxMoveM, riderMoveM);

  if (tripKm >= 0.35 && maxMoveM < minMoveM) {
    return {
      ok: false,
      reason:
        'GPS shows the moto has not moved enough on this trip. Follow the route on the map before ending.',
      code: 'not_enough_movement',
      moved_meters: Math.round(maxMoveM),
      required_meters: Math.round(minMoveM),
    };
  }

  if (tripKm >= 0.5 && trail.length < 2) {
    return {
      ok: false,
      reason: 'Not enough live GPS tracking on this trip. Keep the app open with location on.',
      code: 'insufficient_trail',
    };
  }

  return { ok: true, meters_from_dropoff: Math.round(distToDropM) };
}

module.exports = {
  validateStatusTransition,
  validateTripCompletion,
  DROP_ARRIVE_METERS,
};
