const { query } = require('../config/db');
const { haversineKm } = require('../utils/helpers');
const { durationsToPoint } = require('./googleMapsService');
const { GPS_FRESH_MINUTES } = require('../constants/riderPresence');

/**
 * Find online nearby riders within radiusKm, sorted by distance (nearest first).
 * Excludes blocked, busy (on trip / pending offer), and optional excludeIds.
 * Suspended with a still-valid expiry is allowed (same as booking).
 */
async function findNearbyRiders(lat, lng, radiusKm = 5, motoType = null, excludeIds = []) {
  let sql = `
    SELECT
      r.id AS rider_id,
      r.user_id,
      r.current_lat,
      r.current_lng,
      r.rating_avg,
      r.total_rides,
      r.is_online,
      r.subscription_status,
      u.full_name,
      u.phone,
      u.avatar_url,
      v.id AS vehicle_id,
      v.plate_number,
      v.moto_type,
      v.brand,
      v.model,
      v.color,
      (SELECT COUNT(*) FROM ratings rt WHERE rt.to_user_id = r.user_id) AS rating_count
    FROM riders r
    JOIN users u ON u.id = r.user_id
    LEFT JOIN vehicles v ON v.id = (
      SELECT vv.id FROM vehicles vv
      WHERE vv.rider_id = r.id AND vv.is_active = 1
      ORDER BY vv.id DESC LIMIT 1
    )
    WHERE r.is_online = 1
      AND r.is_verified = 1
      AND r.current_lat IS NOT NULL
      AND r.current_lng IS NOT NULL
      AND u.is_active = 1
      AND (
        IFNULL(r.admin_free_access, 0) = 1
        OR (
          r.subscription_expires_at IS NOT NULL
          AND r.subscription_expires_at >= NOW()
        )
      )
      AND IFNULL(r.subscription_status, '') <> 'blocked'
      AND v.id IS NOT NULL
      AND r.last_location_at IS NOT NULL
      AND r.last_location_at >= DATE_SUB(NOW(), INTERVAL ${Number(GPS_FRESH_MINUTES)} MINUTE)
      AND r.id NOT IN (
        SELECT ri.rider_id FROM rides ri
        WHERE ri.rider_id IS NOT NULL
          AND (
            ri.status IN ('accepted', 'rider_arrived', 'in_progress')
            OR (
              ri.status = 'requested'
              AND ri.offer_expires_at IS NOT NULL
              AND ri.offer_expires_at > NOW()
            )
          )
      )
  `;
  const params = [];

  if (motoType) {
    sql += ' AND v.moto_type = ?';
    params.push(motoType);
  }

  const excluded = (excludeIds || []).map(Number).filter(Boolean);
  if (excluded.length) {
    sql += ` AND r.id NOT IN (${excluded.map(() => '?').join(',')})`;
    params.push(...excluded);
  }

  const rows = await query(sql, params);

  const withDistance = rows
    .map((row) => {
      const distanceKm = haversineKm(
        Number(lat),
        Number(lng),
        Number(row.current_lat),
        Number(row.current_lng)
      );
      const etaSeconds = Math.max(30, Math.round((distanceKm / 20) * 3600));
      return {
        ...row,
        distanceKm: Math.round(distanceKm * 100) / 100,
        etaSeconds,
        etaMinutes: Math.max(1, Math.round(etaSeconds / 60)),
        etaRemainderSeconds: etaSeconds % 60,
      };
    })
    .filter((r) => r.distanceKm <= radiusKm)
    .sort((a, b) => a.distanceKm - b.distanceKm);

  const nearest = withDistance.slice(0, 10);
  const roadTimes = await durationsToPoint(lat, lng, nearest);
  nearest.forEach((rider, i) => {
    const road = roadTimes[i];
    if (road?.durationSeconds) {
      rider.etaSeconds = road.durationSeconds;
      rider.etaMinutes = Math.max(1, Math.round(road.durationSeconds / 60));
      rider.etaRemainderSeconds = road.durationSeconds % 60;
      if (road.distanceKm != null) rider.distanceKm = road.distanceKm;
      rider.etaSource = 'osrm';
    }
  });

  // Nearby first, then higher ratings / more reviews get passenger priority
  const priorityScore = (r) => {
    const etaMin = Math.max(1, Number(r.etaMinutes) || 99);
    const rating = Number(r.rating_avg) || 0;
    const reviews = Number(r.rating_count) || 0;
    const trips = Math.min(Number(r.total_rides) || 0, 200);
    // Lower ETA wins; strong rating/review boost for passenger priority
    return etaMin - rating * 1.8 - Math.min(reviews, 80) * 0.04 - trips * 0.01;
  };
  nearest.sort((a, b) => priorityScore(a) - priorityScore(b));

  return [...nearest, ...withDistance.slice(10)];
}

async function updateRiderLocation(riderId, lat, lng) {
  await query(
    `UPDATE riders
     SET current_lat = ?, current_lng = ?, last_location_at = NOW()
     WHERE id = ?`,
    [lat, lng, riderId]
  );
}

/** Nearby list for passengers: plate and moto, not the rider phone until they accept. */
function toPublicNearbyRider(r) {
  if (!r) return null;
  return {
    rider_id: r.rider_id,
    full_name: r.full_name,
    avatar_url: r.avatar_url,
    rating_avg: r.rating_avg,
    total_rides: r.total_rides,
    current_lat: r.current_lat,
    current_lng: r.current_lng,
    vehicle_id: r.vehicle_id,
    plate_number: r.plate_number,
    moto_type: r.moto_type,
    brand: r.brand,
    model: r.model,
    color: r.color,
    distanceKm: r.distanceKm,
    etaSeconds: r.etaSeconds,
    etaMinutes: r.etaMinutes,
    etaRemainderSeconds: r.etaRemainderSeconds,
    etaSource: r.etaSource,
    rating_count: Number(r.rating_count) || 0,
  };
}

module.exports = { findNearbyRiders, updateRiderLocation, toPublicNearbyRider };
