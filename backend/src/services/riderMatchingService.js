const { query } = require('../config/db');
const { haversineKm } = require('../utils/helpers');
const { durationsToPoint } = require('./googleMapsService');
const { GPS_FRESH_MINUTES } = require('../constants/riderPresence');
const { ensureRiderForceDutyColumn } = require('../utils/ensureRiderForceDutyColumn');

/** Rough Rwanda bbox — catch emulator GPS in USA/Europe. */
function isInRwanda(lat, lng) {
  const la = Number(lat);
  const ln = Number(lng);
  if (!Number.isFinite(la) || !Number.isFinite(ln)) return false;
  return la >= -2.9 && la <= -1.0 && ln >= 28.8 && ln <= 31.0;
}

/** Clear abandoned offers / trips so On-duty riders stop looking "busy" forever. */
async function releaseExpiredOffersGlobal() {
  try {
    await query(
      `UPDATE rides
       SET rider_id = NULL, vehicle_id = NULL, offer_expires_at = NULL, offer_status = 'expired'
       WHERE status = 'requested'
         AND rider_id IS NOT NULL
         AND (
           offer_expires_at IS NULL
           OR offer_expires_at <= NOW()
           OR created_at < DATE_SUB(NOW(), INTERVAL 8 MINUTE)
         )`
    );
    // Abandoned accepted / arrived (never started) — free the rider for new bookings
    await query(
      `UPDATE rides
       SET status = 'cancelled', offer_status = 'abandoned', offer_expires_at = NULL
       WHERE status IN ('accepted', 'rider_arrived')
         AND rider_id IS NOT NULL
         AND COALESCE(updated_at, created_at) < DATE_SUB(NOW(), INTERVAL 30 MINUTE)`
    ).catch(async () => {
      await query(
        `UPDATE rides
         SET status = 'cancelled', offer_status = 'abandoned', offer_expires_at = NULL
         WHERE status IN ('accepted', 'rider_arrived')
           AND rider_id IS NOT NULL
           AND created_at < DATE_SUB(NOW(), INTERVAL 30 MINUTE)`
      );
    });
    // Very stale in_progress (app crash / abandoned trip) — 4 hours
    await query(
      `UPDATE rides
       SET status = 'cancelled', offer_status = 'abandoned', offer_expires_at = NULL
       WHERE status = 'in_progress'
         AND rider_id IS NOT NULL
         AND COALESCE(updated_at, created_at) < DATE_SUB(NOW(), INTERVAL 4 HOUR)`
    ).catch(async () => {
      await query(
        `UPDATE rides
         SET status = 'cancelled', offer_status = 'abandoned', offer_expires_at = NULL
         WHERE status = 'in_progress'
           AND rider_id IS NOT NULL
           AND created_at < DATE_SUB(NOW(), INTERVAL 4 HOUR)`
      );
    });
  } catch (err) {
    console.warn('releaseExpiredOffersGlobal', err?.message || err);
  }
}

/** Keep online pins fresh so nearby + book agree after admin Put On duty. */
async function refreshOnlinePins() {
  await query(
    `UPDATE riders
     SET last_location_at = NOW()
     WHERE is_online = 1
       AND current_lat IS NOT NULL
       AND current_lng IS NOT NULL
       AND (last_location_at IS NULL OR last_location_at < DATE_SUB(NOW(), INTERVAL 2 MINUTE))`
  ).catch(() => {});
}

/** Auto-create/reactivate vehicles + normalize moto_type so filters don't hide On-duty riders. */
async function ensureMatchableVehicles() {
  await query(
    `INSERT INTO vehicles (rider_id, plate_number, moto_type, is_active)
     SELECT r.id, CONCAT('TEMP-', r.id), 'fuel', 1
     FROM riders r
     WHERE r.is_online = 1
       AND NOT EXISTS (
         SELECT 1 FROM vehicles v WHERE v.rider_id = r.id AND v.is_active = 1
       )`
  ).catch(() => {});
  await query(
    `UPDATE vehicles
     SET moto_type = 'fuel'
     WHERE is_active = 1
       AND (moto_type IS NULL OR TRIM(moto_type) = '' OR moto_type = 'standard')`
  ).catch(() => {});
}

/**
 * On-duty verified riders with GPS but expired/missing trial were invisible to passengers
 * (presence showed online=3, matchable=0). Restore a 14-day trial so they stay bookable.
 */
async function healOnlineMatchability() {
  await query(
    `UPDATE riders
     SET subscription_status = 'trial',
         subscription_expires_at = DATE_ADD(NOW(), INTERVAL 14 DAY),
         admin_free_access = 1,
         expiry_notified_at = NULL
     WHERE is_online = 1
       AND (is_verified = 1 OR IFNULL(admin_force_duty, 0) = 1)
       AND current_lat IS NOT NULL
       AND current_lng IS NOT NULL
       AND IFNULL(subscription_status, '') <> 'blocked'
       AND (
         subscription_expires_at IS NULL
         OR subscription_expires_at < NOW()
       )`
  ).catch(() => {});
}

const BUSY_RIDE_SQL = `
  EXISTS (
    SELECT 1 FROM rides ri
    WHERE ri.rider_id = r.id
      AND (
        ri.status IN ('accepted', 'rider_arrived', 'in_progress')
        OR (
          ri.status = 'requested'
          AND ri.offer_expires_at IS NOT NULL
          AND ri.offer_expires_at > NOW()
          AND ri.created_at >= DATE_SUB(NOW(), INTERVAL 8 MINUTE)
        )
      )
  )
`;

/**
 * Find online nearby riders within radiusKm, sorted by distance (nearest first).
 * By default excludes busy (on trip / fresh pending offer).
 * Pass { includeBusy: true } so passengers can see online + on-trip pins.
 */
async function findNearbyRiders(
  lat,
  lng,
  radiusKm = 5,
  motoType = null,
  excludeIds = [],
  { includeBusy = false } = {}
) {
  await ensureRiderForceDutyColumn().catch(() => {});
  await releaseExpiredOffersGlobal();
  await refreshOnlinePins();
  await ensureMatchableVehicles();
  await healOnlineMatchability();

  // Must match book / assertRiderAvailable (GPS_FRESH_MINUTES) or nearby shows riders that book rejects.
  const freshMinutes = Number(GPS_FRESH_MINUTES) || 360;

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
      r.last_location_at,
      u.full_name,
      u.phone,
      u.avatar_url,
      v.id AS vehicle_id,
      v.plate_number,
      v.moto_type,
      v.brand,
      v.model,
      v.color,
      (SELECT COUNT(*) FROM ratings rt WHERE rt.to_user_id = r.user_id) AS rating_count,
      CASE WHEN ${BUSY_RIDE_SQL} THEN 1 ELSE 0 END AS on_trip
    FROM riders r
    JOIN users u ON u.id = r.user_id
    LEFT JOIN vehicles v ON v.id = (
      SELECT vv.id FROM vehicles vv
      WHERE vv.rider_id = r.id AND vv.is_active = 1
      ORDER BY vv.id DESC LIMIT 1
    )
    WHERE r.is_online = 1
      AND (r.is_verified = 1 OR IFNULL(r.admin_force_duty, 0) = 1)
      AND r.current_lat IS NOT NULL
      AND r.current_lng IS NOT NULL
      AND u.is_active = 1
      AND (
        IFNULL(r.admin_force_duty, 0) = 1
        OR IFNULL(r.admin_free_access, 0) = 1
        OR (
          r.subscription_expires_at IS NOT NULL
          AND r.subscription_expires_at >= NOW()
        )
      )
      AND IFNULL(r.subscription_status, '') <> 'blocked'
      AND v.id IS NOT NULL
      AND (
        IFNULL(r.admin_force_duty, 0) = 1
        OR r.last_location_at IS NULL
        OR r.last_location_at >= DATE_SUB(NOW(), INTERVAL ${freshMinutes} MINUTE)
      )
  `;
  const params = [];

  if (!includeBusy) {
    sql += ` AND NOT (${BUSY_RIDE_SQL})`;
  }

  if (motoType) {
    const mt = String(motoType).toLowerCase();
    // TEMP / auto vehicles used 'standard' — treat as fuel so Home filter doesn't hide them
    if (mt === 'fuel') {
      sql += ` AND (v.moto_type = 'fuel' OR v.moto_type = 'standard' OR v.moto_type IS NULL OR TRIM(v.moto_type) = '')`;
    } else {
      sql += ' AND v.moto_type = ?';
      params.push(mt);
    }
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
      const onTrip = Number(row.on_trip) === 1;
      return {
        ...row,
        on_trip: onTrip,
        bookable: !onTrip,
        duty_status: onTrip ? 'on_trip' : 'available',
        distanceKm: Math.round(distanceKm * 100) / 100,
        etaSeconds,
        etaMinutes: Math.max(1, Math.round(etaSeconds / 60)),
        etaRemainderSeconds: etaSeconds % 60,
      };
    })
    .filter((r) => Number.isFinite(r.distanceKm) && r.distanceKm <= radiusKm)
    // Available motors first, then nearest
    .sort((a, b) => {
      if (a.bookable !== b.bookable) return a.bookable ? -1 : 1;
      return a.distanceKm - b.distanceKm;
    });

  const nearest = withDistance.slice(0, 12);
  try {
    const roadTimes = await Promise.race([
      durationsToPoint(lat, lng, nearest),
      new Promise((resolve) => setTimeout(() => resolve([]), 2200)),
    ]);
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
  } catch (err) {
    console.warn('nearby road ETA', err?.message || err);
  }

  const priorityScore = (r) => {
    const etaMin = Math.max(1, Number(r.etaMinutes) || 99);
    const rating = Number(r.rating_avg) || 0;
    const reviews = Number(r.rating_count) || 0;
    const trips = Math.min(Number(r.total_rides) || 0, 200);
    return etaMin - rating * 1.8 - Math.min(reviews, 80) * 0.04 - trips * 0.01;
  };
  nearest.sort((a, b) => priorityScore(a) - priorityScore(b));

  return [...nearest, ...withDistance.slice(20)];
}

/** Count On-duty riders that pass match gates (ignore distance) — for empty-state hints. */
async function countMatchableOnline(excludeIds = []) {
  await ensureMatchableVehicles();
  await healOnlineMatchability();
  const excluded = (excludeIds || []).map(Number).filter(Boolean);
  let sql = `
    SELECT COUNT(*) AS n
    FROM riders r
    JOIN users u ON u.id = r.user_id
    LEFT JOIN vehicles v ON v.id = (
      SELECT vv.id FROM vehicles vv
      WHERE vv.rider_id = r.id AND vv.is_active = 1
      ORDER BY vv.id DESC LIMIT 1
    )
    WHERE r.is_online = 1
      AND (r.is_verified = 1 OR IFNULL(r.admin_force_duty, 0) = 1)
      AND r.current_lat IS NOT NULL
      AND r.current_lng IS NOT NULL
      AND u.is_active = 1
      AND (
        IFNULL(r.admin_force_duty, 0) = 1
        OR IFNULL(r.admin_free_access, 0) = 1
        OR (r.subscription_expires_at IS NOT NULL AND r.subscription_expires_at >= NOW())
      )
      AND IFNULL(r.subscription_status, '') <> 'blocked'
      AND v.id IS NOT NULL
  `;
  const params = [];
  if (excluded.length) {
    sql += ` AND r.id NOT IN (${excluded.map(() => '?').join(',')})`;
    params.push(...excluded);
  }
  const [row] = await query(sql, params);
  return Number(row?.n || 0);
}

/** Why this rider is / isn't visible to passengers (for On-duty screen). */
async function explainRiderVisibility(riderId) {
  await ensureRiderForceDutyColumn().catch(() => {});
  let row;
  try {
    [row] = await query(
      `SELECT
         r.id AS rider_id,
         r.is_online,
         r.is_verified,
         r.admin_force_duty,
         r.current_lat,
         r.current_lng,
         r.last_location_at,
         r.subscription_status,
         r.subscription_expires_at,
         r.admin_free_access,
         u.is_active AS user_active,
         v.id AS vehicle_id,
         v.plate_number,
         (
           SELECT ri.id FROM rides ri
           WHERE ri.rider_id = r.id
             AND (
               ri.status IN ('accepted', 'rider_arrived', 'in_progress')
               OR (
                 ri.status = 'requested'
                 AND ri.offer_expires_at IS NOT NULL
                 AND ri.offer_expires_at > NOW()
                 AND ri.created_at >= DATE_SUB(NOW(), INTERVAL 8 MINUTE)
               )
             )
           LIMIT 1
         ) AS busy_ride_id
       FROM riders r
       JOIN users u ON u.id = r.user_id
       LEFT JOIN vehicles v ON v.id = (
         SELECT vv.id FROM vehicles vv
         WHERE vv.rider_id = r.id AND vv.is_active = 1
         ORDER BY vv.id DESC LIMIT 1
       )
       WHERE r.id = ?`,
      [riderId]
    );
  } catch {
    [row] = await query(
      `SELECT
         r.id AS rider_id,
         r.is_online,
         r.is_verified,
         0 AS admin_force_duty,
         r.current_lat,
         r.current_lng,
         r.last_location_at,
         r.subscription_status,
         r.subscription_expires_at,
         r.admin_free_access,
         u.is_active AS user_active,
         v.id AS vehicle_id,
         v.plate_number,
         NULL AS busy_ride_id
       FROM riders r
       JOIN users u ON u.id = r.user_id
       LEFT JOIN vehicles v ON v.id = (
         SELECT vv.id FROM vehicles vv
         WHERE vv.rider_id = r.id AND vv.is_active = 1
         ORDER BY vv.id DESC LIMIT 1
       )
       WHERE r.id = ?`,
      [riderId]
    );
  }
  if (!row) return { visible: false, reason: 'Rider not found' };

  const reasons = [];
  if (Number(row.is_online) !== 1) reasons.push('off_duty');
  if (Number(row.is_verified) !== 1 && Number(row.admin_force_duty) !== 1) {
    reasons.push('not_verified');
  }
  if (!row.user_active) reasons.push('user_inactive');
  if (row.current_lat == null || row.current_lng == null) reasons.push('no_gps');
  if (!row.vehicle_id) reasons.push('no_vehicle');
  if (String(row.subscription_status || '').toLowerCase() === 'blocked') reasons.push('blocked');
  const forceDuty = Number(row.admin_force_duty) === 1;
  const free = Number(row.admin_free_access) === 1;
  const expOk = row.subscription_expires_at && new Date(row.subscription_expires_at) >= new Date();
  // Admin force-duty riders stay visible without subscription
  if (!forceDuty && !free && !expOk) reasons.push('subscription_expired');
  if (row.busy_ride_id) reasons.push('busy_on_trip');
  if (!forceDuty && row.last_location_at) {
    const ageMs = Date.now() - new Date(row.last_location_at).getTime();
    const maxMs = (Number(GPS_FRESH_MINUTES) || 360) * 60 * 1000;
    if (Number.isFinite(ageMs) && ageMs > maxMs) reasons.push('stale_gps');
  }

  const visible = reasons.length === 0;
  return {
    visible,
    reasons,
    rider_id: row.rider_id,
    is_online: Number(row.is_online) === 1,
    has_gps: row.current_lat != null && row.current_lng != null,
    lat: row.current_lat,
    lng: row.current_lng,
    last_location_at: row.last_location_at,
    vehicle_id: row.vehicle_id,
    plate_number: row.plate_number,
    busy_ride_id: row.busy_ride_id,
    admin_force_duty: forceDuty,
    message: visible
      ? 'Passengers nearby can see you and request you.'
      : `Not visible to passengers: ${reasons.join(', ')}`,
  };
}

async function updateRiderLocation(riderId, lat, lng) {
  await query(
    `UPDATE riders
     SET current_lat = ?, current_lng = ?, last_location_at = NOW()
     WHERE id = ?`,
    [lat, lng, riderId]
  );
}

function toPublicNearbyRider(r) {
  if (!r) return null;
  const onTrip = !!r.on_trip || r.duty_status === 'on_trip';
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
    is_online: true,
    on_trip: onTrip,
    bookable: r.bookable != null ? !!r.bookable : !onTrip,
    duty_status: onTrip ? 'on_trip' : 'available',
  };
}

module.exports = {
  findNearbyRiders,
  updateRiderLocation,
  toPublicNearbyRider,
  countMatchableOnline,
  explainRiderVisibility,
  releaseExpiredOffersGlobal,
  isInRwanda,
};
