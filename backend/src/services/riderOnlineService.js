const { query } = require('../config/db');
const { subscriptionActive } = require('../utils/helpers');
const { enforceRiderEligibility, docsReady } = require('./riderEligibilityService');
const { updateRiderLocation } = require('./riderMatchingService');
const { GPS_FRESH_MS } = require('../constants/riderPresence');
const { ensureRiderForceDutyColumn } = require('../utils/ensureRiderForceDutyColumn');

/**
 * Nearby matching requires an active vehicles row. Reactivate or create one
 * so On duty / Put On duty can actually make the rider bookable.
 */
async function ensureActiveVehicle(riderId) {
  const [active] = await query(
    `SELECT * FROM vehicles WHERE rider_id = ? AND is_active = 1 ORDER BY id DESC LIMIT 1`,
    [riderId]
  );
  if (active && String(active.plate_number || '').trim()) return active;

  const [any] = await query(
    `SELECT * FROM vehicles WHERE rider_id = ? ORDER BY id DESC LIMIT 1`,
    [riderId]
  );
  if (any) {
    await query(
      `UPDATE vehicles SET is_active = 1, plate_number = COALESCE(NULLIF(TRIM(plate_number), ''), ?) WHERE id = ?`,
      [`TEMP-${riderId}`, any.id]
    );
    const [revived] = await query('SELECT * FROM vehicles WHERE id = ?', [any.id]);
    return revived;
  }

  const [rider] = await query('SELECT moto_info FROM riders WHERE id = ?', [riderId]);
  const fromInfo = String(rider?.moto_info || '')
    .trim()
    .split(/[\s|,;/]+/)
    .find((p) => p.length >= 3);
  const plate = (fromInfo || `TEMP-${riderId}`).slice(0, 32).toUpperCase();
  await query(
    `INSERT INTO vehicles (rider_id, plate_number, moto_type, brand, model, color, is_active)
     VALUES (?, ?, 'fuel', NULL, NULL, NULL, 1)`,
    [riderId, plate]
  );
  // Normalize leftover TEMP 'standard' rows so Home fuel filter finds them
  await query(
    `UPDATE vehicles SET moto_type = 'fuel'
     WHERE rider_id = ? AND is_active = 1
       AND (moto_type IS NULL OR TRIM(moto_type) = '' OR moto_type = 'standard')`,
    [riderId]
  ).catch(() => {});
  const [created] = await query(
    `SELECT * FROM vehicles WHERE rider_id = ? AND is_active = 1 ORDER BY id DESC LIMIT 1`,
    [riderId]
  );
  return created;
}

/**
 * Stuck offers / abandoned trips hide riders from nearby and cause book 409.
 * Clear expired requests and very old accepted trips that never completed.
 */
async function releaseStuckOffers(riderId) {
  let released = 0;

  const stuckRequested = await query(
    `SELECT id FROM rides
     WHERE rider_id = ?
       AND status = 'requested'
       AND (
         offer_expires_at IS NULL
         OR offer_expires_at <= NOW()
         OR created_at < DATE_SUB(NOW(), INTERVAL 45 MINUTE)
       )`,
    [riderId]
  );
  if (stuckRequested.length) {
    await query(
      `UPDATE rides
       SET rider_id = NULL, vehicle_id = NULL, offer_expires_at = NULL, offer_status = 'expired'
       WHERE rider_id = ?
         AND status = 'requested'
         AND (
           offer_expires_at IS NULL
           OR offer_expires_at <= NOW()
           OR created_at < DATE_SUB(NOW(), INTERVAL 45 MINUTE)
         )`,
      [riderId]
    );
    released += stuckRequested.length;
  }

  // Abandoned accepted / arrived trips (rider never started / passenger left).
  // 30 min — shorter than before so riders stop looking "busy" forever.
  const stuckActive = await query(
    `SELECT id FROM rides
     WHERE rider_id = ?
       AND status IN ('accepted', 'rider_arrived')
       AND created_at < DATE_SUB(NOW(), INTERVAL 30 MINUTE)`,
    [riderId]
  );
  if (stuckActive.length) {
    await query(
      `UPDATE rides
       SET status = 'cancelled', offer_status = 'abandoned',
           offer_expires_at = NULL
       WHERE rider_id = ?
         AND status IN ('accepted', 'rider_arrived')
         AND created_at < DATE_SUB(NOW(), INTERVAL 30 MINUTE)`,
      [riderId]
    );
    released += stuckActive.length;
  }

  // Stale in_progress (crash / abandoned) after 4 hours
  const stuckTrip = await query(
    `SELECT id FROM rides
     WHERE rider_id = ?
       AND status = 'in_progress'
       AND created_at < DATE_SUB(NOW(), INTERVAL 4 HOUR)`,
    [riderId]
  );
  if (stuckTrip.length) {
    await query(
      `UPDATE rides
       SET status = 'cancelled', offer_status = 'abandoned', offer_expires_at = NULL
       WHERE rider_id = ?
         AND status = 'in_progress'
         AND created_at < DATE_SUB(NOW(), INTERVAL 4 HOUR)`,
      [riderId]
    );
    released += stuckTrip.length;
  }

  return released;
}

/**
 * Put a rider On duty when eligible (verified + subscription + documents),
 * or when admin uses Put On duty (`forced`) — works even before verification.
 * Forced also restores a short trial if the sub expired so duty sticks.
 */
async function tryAutoOnlineRider(riderId, { lat, lng, io, requireGps = false, forced = false } = {}) {
  await ensureRiderForceDutyColumn();
  const [rider] = await query('SELECT * FROM riders WHERE id = ?', [riderId]);
  if (!rider) return { ok: false, reason: 'Rider not found' };

  const forceDuty = Number(rider.admin_force_duty) === 1;

  if (!forced && !rider.is_verified && !forceDuty) {
    return {
      ok: false,
      reason: 'Rider must be verified before going On duty (or admin Put On duty)',
      rider,
    };
  }

  if (forced) {
    // Admin force-duty: allowed before verify; skip doc completeness.
    try {
      await query(
        `UPDATE riders
         SET admin_force_duty = 1,
             verification_note = COALESCE(
               NULLIF(TRIM(verification_note), ''),
               'Admin Put On duty before full verification'
             )
         WHERE id = ?`,
        [riderId]
      );
      rider.admin_force_duty = 1;
    } catch {
      /* column missing — nearby may still need verified; best-effort */
    }

    if (!subscriptionActive(rider.subscription_expires_at)) {
      const trialEnd = new Date();
      trialEnd.setDate(trialEnd.getDate() + 14);
      await query(
        `UPDATE riders
         SET subscription_status = 'trial',
             subscription_expires_at = ?,
             admin_free_access = 1,
             expiry_notified_at = NULL
         WHERE id = ?`,
        [trialEnd, riderId]
      );
      try {
        await query(
          `UPDATE users SET admin_free_access = 1, free_until = ?, expiry_notified_at = NULL WHERE id = ?`,
          [trialEnd, rider.user_id]
        );
      } catch {
        await query(`UPDATE users SET admin_free_access = 1, free_until = ? WHERE id = ?`, [
          trialEnd,
          rider.user_id,
        ]).catch(() => {});
      }
      rider.subscription_status = 'trial';
      rider.subscription_expires_at = trialEnd;
      rider.admin_free_access = 1;
    } else {
      const status = String(rider.subscription_status || '').toLowerCase();
      if (status === 'suspended' || status === 'pending_payment' || !status) {
        const restored = Number(rider.admin_free_access) === 1 ? 'active' : 'trial';
        await query(`UPDATE riders SET subscription_status = ? WHERE id = ?`, [restored, riderId]);
        rider.subscription_status = restored;
      }
    }
  } else {
    const gate = await enforceRiderEligibility(rider);
    if (!gate.ok) return { ok: false, reason: gate.reason, rider: gate.rider };

    let vehicle = await ensureActiveVehicle(riderId);
    if (!vehicle || !String(vehicle.plate_number || '').trim()) {
      return { ok: false, reason: 'Plate number required', rider };
    }
    // Force-duty riders may still be incomplete; verified riders need full docs
    if (!forceDuty && !docsReady(rider, vehicle)) {
      return { ok: false, reason: 'Documents incomplete', rider };
    }

    const status = String(rider.subscription_status || '').toLowerCase();
    if (status === 'suspended' || status === 'pending_payment' || !status) {
      const restored = Number(rider.admin_free_access) === 1 ? 'active' : 'trial';
      await query(
        `UPDATE riders SET subscription_status = ? WHERE id = ? AND subscription_expires_at >= NOW()`,
        [restored, riderId]
      );
      rider.subscription_status = restored;
    }
  }

  // Always ensure a vehicles row — nearby SQL requires it
  await ensureActiveVehicle(riderId);
  const released = await releaseStuckOffers(riderId);

  const hasIncomingGps =
    lat != null && lng != null && Number.isFinite(Number(lat)) && Number.isFinite(Number(lng));
  const hasStoredGps = rider.current_lat != null && rider.current_lng != null;
  if (requireGps && !hasIncomingGps && !hasStoredGps) {
    return {
      ok: false,
      reason: 'GPS required so passengers can see you on the map',
      rider,
      needsGps: true,
    };
  }

  const wasOnline = Number(rider.is_online) === 1;
  await query('UPDATE riders SET is_online = 1 WHERE id = ?', [riderId]);
  rider.is_online = 1;

  let locLat = rider.current_lat != null ? Number(rider.current_lat) : null;
  let locLng = rider.current_lng != null ? Number(rider.current_lng) : null;
  if (hasIncomingGps) {
    await updateRiderLocation(riderId, Number(lat), Number(lng));
    locLat = Number(lat);
    locLng = Number(lng);
  } else if (hasStoredGps) {
    // Refresh pin age so nearby + book both accept this rider right away
    await query('UPDATE riders SET last_location_at = NOW() WHERE id = ?', [riderId]);
  } else if (forced) {
    // Admin Put On duty with no pin yet — seed Kigali center so passenger nearby/book work
    // until the rider app pushes real GPS. Rider should open GENDA with location on.
    const seedLat = -1.9441;
    const seedLng = 30.0619;
    await updateRiderLocation(riderId, seedLat, seedLng);
    locLat = seedLat;
    locLng = seedLng;
  }

  const needsGps = !hasIncomingGps && !hasStoredGps;
  const visibleToPassengers = !!(locLat != null && locLng != null);

  if (io) {
    const payload = {
      rider_id: riderId,
      is_online: true,
      lat: locLat,
      lng: locLng,
      needs_gps: needsGps,
      visible_to_passengers: visibleToPassengers,
      forced: !!forced,
      admin_force_duty: forced ? 1 : Number(rider.admin_force_duty) || 0,
      released_offers: released,
    };
    io.emit('rider:status', payload);
    io.to(`rider:${riderId}`).emit('rider:duty', payload);
    const room = io.sockets.adapter.rooms.get(`rider:${riderId}`);
    if (room) {
      for (const socketId of room) {
        const s = io.sockets.sockets.get(socketId);
        if (s) s.join('riders:online');
      }
    }
  }

  return {
    ok: true,
    rider,
    wasOnline,
    wentOnline: !wasOnline,
    needsGps,
    visibleToPassengers,
    matchable: visibleToPassengers,
    releasedOffers: released,
    gpsFreshMs: GPS_FRESH_MS,
  };
}

function emitRiderOffline(io, riderId) {
  if (!io) return;
  const payload = { rider_id: riderId, is_online: false };
  io.emit('rider:status', payload);
  io.to(`rider:${riderId}`).emit('rider:duty', payload);
  const room = io.sockets.adapter.rooms.get(`rider:${riderId}`);
  if (room) {
    for (const socketId of room) {
      const s = io.sockets.sockets.get(socketId);
      if (s) s.leave('riders:online');
    }
  }
}

module.exports = {
  tryAutoOnlineRider,
  emitRiderOffline,
  ensureActiveVehicle,
  releaseStuckOffers,
};
