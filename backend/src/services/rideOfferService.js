/**
 * Targeted rider offers + intelligent rematch:
 * reject / no-response / rider cancel → auto-search next nearby rider.
 * If nobody is left → no_rider so passenger can book again.
 */
const { query } = require('../config/db');
const { notifyUser } = require('./notificationService');
const { findNearbyRiders } = require('./riderMatchingService');
const { GPS_FRESH_MINUTES } = require('../constants/riderPresence');
const { haversineKm, formatPhoneDisplay } = require('../utils/helpers');

/** Minutes a single rider has to accept/decline before we try another. */
const RIDER_OFFER_TIMEOUT_MS = 2 * 60 * 1000;
/** Overall search window from first book (extended on each new offer). */
const SEARCH_TIMEOUT_MS = 20 * 60 * 1000;

const offerTimers = new Map();
const searchTimers = new Map();

function parseExcluded(ride) {
  try {
    const raw = ride?.excluded_rider_ids;
    if (!raw) return [];
    const arr = typeof raw === 'string' ? JSON.parse(raw) : raw;
    return Array.isArray(arr) ? arr.map(Number).filter(Boolean) : [];
  } catch {
    return [];
  }
}

function clearOfferTimer(rideId) {
  const t = offerTimers.get(Number(rideId));
  if (t) clearTimeout(t);
  offerTimers.delete(Number(rideId));
}

function clearSearchTimer(rideId) {
  const t = searchTimers.get(Number(rideId));
  if (t) clearTimeout(t);
  searchTimers.delete(Number(rideId));
}

function clearAllRideTimers(rideId) {
  clearOfferTimer(rideId);
  clearSearchTimer(rideId);
}

async function loadRideDetail(rideId) {
  const [ride] = await query(
    `SELECT ri.*,
            pu.full_name AS passenger_name, pu.phone AS passenger_phone,
            ru.full_name AS rider_name, ru.phone AS rider_phone, ru.avatar_url AS rider_avatar,
            rd.rating_avg,
            v.plate_number, v.moto_type, v.brand, v.model, v.color
     FROM rides ri
     JOIN users pu ON pu.id = ri.passenger_id
     LEFT JOIN riders rd ON rd.id = ri.rider_id
     LEFT JOIN users ru ON ru.id = rd.user_id
     LEFT JOIN vehicles v ON v.id = ri.vehicle_id
     WHERE ri.id = ?`,
    [rideId]
  );
  return ride || null;
}

async function addExcluded(rideId, riderId) {
  const [ride] = await query('SELECT excluded_rider_ids FROM rides WHERE id = ?', [rideId]);
  const list = parseExcluded(ride);
  if (!list.includes(Number(riderId))) list.push(Number(riderId));
  await query('UPDATE rides SET excluded_rider_ids = ? WHERE id = ?', [
    JSON.stringify(list),
    rideId,
  ]);
  return list;
}

async function emitTargetedOffer(io, ride, preferredRiderId) {
  if (!io || !ride || !preferredRiderId) return;
  const payload = {
    ...ride,
    offer_expires_at: ride.offer_expires_at,
    targeted: true,
    offer_event: 'offered',
  };
  io.to(`ride:${ride.id}`).emit('ride:updated', payload);
  io.to(`rider:${preferredRiderId}`).emit('ride:new', payload);
  try {
    const [row] = await query('SELECT user_id FROM riders WHERE id = ?', [preferredRiderId]);
    if (row?.user_id) io.to(`user:${row.user_id}`).emit('ride:new', payload);
  } catch {
    /* ignore */
  }
  io.to(`user:${ride.passenger_id}`).emit('ride:updated', payload);
}

async function isRiderOfferable(riderId, excludeRideId) {
  // Must match assertRiderAvailable / findNearbyRiders (force-duty + GPS refresh).
  const [rider] = await query(
    `SELECT r.id, r.user_id, r.is_online, r.is_verified, r.admin_force_duty,
            r.subscription_expires_at, r.admin_free_access,
            r.subscription_status, r.current_lat, r.current_lng, r.last_location_at,
            v.id AS vehicle_id,
            (
              r.last_location_at IS NOT NULL
              AND r.last_location_at >= DATE_SUB(NOW(), INTERVAL ? MINUTE)
            ) AS gps_fresh,
            (
              IFNULL(r.admin_force_duty, 0) = 1
              OR IFNULL(r.admin_free_access, 0) = 1
              OR (
                r.subscription_expires_at IS NOT NULL
                AND r.subscription_expires_at >= NOW()
              )
            ) AS sub_ok
     FROM riders r
     LEFT JOIN vehicles v ON v.id = (
       SELECT vv.id FROM vehicles vv
       WHERE vv.rider_id = r.id AND vv.is_active = 1
       ORDER BY vv.id DESC LIMIT 1
     )
     WHERE r.id = ?`,
    [GPS_FRESH_MINUTES, riderId]
  );
  if (!rider) return { ok: false };
  const status = String(rider.subscription_status || '').toLowerCase();
  if (status === 'blocked' || !Number(rider.sub_ok)) return { ok: false };
  const forceDuty = Number(rider.admin_force_duty) === 1;
  const verifiedOrForced = Number(rider.is_verified) === 1 || forceDuty;
  if (
    Number(rider.is_online) !== 1 ||
    !verifiedOrForced ||
    !rider.vehicle_id ||
    rider.current_lat == null ||
    rider.current_lng == null
  ) {
    return { ok: false };
  }
  if (!Number(rider.gps_fresh)) {
    if (forceDuty || Number(rider.is_online) === 1) {
      await query('UPDATE riders SET last_location_at = NOW() WHERE id = ?', [riderId]).catch(
        () => {}
      );
    } else {
      return { ok: false };
    }
  }
  const [busy] = await query(
    `SELECT id FROM rides
     WHERE rider_id = ? AND id <> ?
       AND (
         status IN ('accepted', 'rider_arrived', 'in_progress')
         OR (
           status = 'requested'
           AND offer_expires_at IS NOT NULL
           AND offer_expires_at > NOW()
         )
       )
     LIMIT 1`,
    [riderId, excludeRideId]
  );
  if (busy) return { ok: false };
  return { ok: true, rider };
}

/**
 * Auto-assign the next nearby available rider for an open search.
 * Returns { offered: true, riderId } | { offered: false, no_rider: true }.
 */
async function autoOfferNextRider(app, rideId, { reason = 'rematch', previousRiderName } = {}) {
  try {
    const [ride] = await query('SELECT * FROM rides WHERE id = ?', [rideId]);
    if (!ride || ride.status !== 'requested') return { offered: false };
    if (ride.rider_id) return { offered: false, waiting: true };

    if (ride.search_expires_at && new Date(ride.search_expires_at).getTime() <= Date.now()) {
      await expireSearch(app, rideId);
      return { offered: false, no_rider: true };
    }

    const excluded = parseExcluded(ride);
    // Never offer the trip back to the passenger if they are also a rider
    try {
      const [meRider] = await query('SELECT id FROM riders WHERE user_id = ?', [ride.passenger_id]);
      if (meRider?.id && !excluded.includes(Number(meRider.id))) excluded.push(Number(meRider.id));
    } catch {
      /* ignore */
    }

    const radii = [25, 80, 250, 20000];
    let candidates = [];
    for (const radius of radii) {
      candidates = await findNearbyRiders(
        Number(ride.pickup_lat),
        Number(ride.pickup_lng),
        radius,
        ride.moto_type || null,
        excluded
      );
      if (candidates.length) break;
    }

    let chosen = null;
    for (const c of candidates) {
      const riderId = Number(c.rider_id || c.id);
      if (!riderId || excluded.includes(riderId)) continue;
      const avail = await isRiderOfferable(riderId, rideId);
      if (avail.ok) {
        chosen = { ...c, ...avail.rider, rider_id: riderId };
        break;
      }
    }

    const io = app.get('io');

    if (!chosen) {
      await expireSearch(app, rideId);
      return { offered: false, no_rider: true };
    }

    const offerAt = offerExpiresAtSql();
    await ensureSearchWindow(app, rideId);
    const assigned = await query(
      `UPDATE rides
       SET rider_id = ?, vehicle_id = ?, offer_expires_at = ?, offer_status = 'pending'
       WHERE id = ? AND status = 'requested' AND rider_id IS NULL`,
      [chosen.rider_id, chosen.vehicle_id || null, offerAt, rideId]
    );
    if (!assigned.affectedRows) {
      return { offered: false };
    }

    const [passenger] = await query('SELECT full_name, phone FROM users WHERE id = ?', [
      ride.passenger_id,
    ]);
    const who = [passenger?.full_name, formatPhoneDisplay(passenger?.phone)]
      .filter(Boolean)
      .join(' · ');
    const distKm = haversineKm(
      Number(ride.pickup_lat),
      Number(ride.pickup_lng),
      Number(chosen.current_lat),
      Number(chosen.current_lng)
    );

    if (chosen.user_id) {
      await notifyUser(
        chosen.user_id,
        'New ride request',
        `${who ? `${who} asked for a moto. ` : ''}Fare: ${ride.estimated_price} RWF · ${ride.distance_km} km`,
        'ride_request',
        {
          ride_id: rideId,
          estimated_price: ride.estimated_price,
          passenger_name: passenger?.full_name,
          distance_to_pickup_km: Math.round(distKm * 100) / 100,
          offer_expires_at: offerAt.toISOString(),
        }
      );
    }

    const rematchMsg = previousRiderName
      ? `${previousRiderName} is unavailable. Searching… we found another nearby rider.`
      : 'Searching for another nearby rider…';

    await notifyUser(
      ride.passenger_id,
      'Finding another rider',
      rematchMsg,
      'ride_rematching',
      {
        ride_id: rideId,
        reason,
        next_rider_id: chosen.rider_id,
      }
    );

    const updated = await loadRideDetail(rideId);
    if (io && updated) {
      io.to(`ride:${rideId}`).emit('ride:updated', {
        ...updated,
        offer_event: 'rematching',
        rematch_reason: reason,
        previous_rider_name: previousRiderName || null,
      });
      io.to(`user:${ride.passenger_id}`).emit('ride:rematching', {
        ride_id: rideId,
        reason,
        previous_rider_name: previousRiderName || null,
        ride: updated,
      });
      await emitTargetedOffer(io, updated, chosen.rider_id);
    }

    scheduleOfferTimeout(app, rideId, chosen.rider_id);
    return { offered: true, riderId: chosen.rider_id, ride: updated };
  } catch (err) {
    console.error('autoOfferNextRider', err.message);
    return { offered: false, error: err.message };
  }
}

async function expireOffer(app, rideId, riderId) {
  try {
    const [ride] = await query('SELECT * FROM rides WHERE id = ?', [rideId]);
    if (!ride || ride.status !== 'requested') return;
    if (Number(ride.rider_id) !== Number(riderId)) return;

    await addExcluded(rideId, riderId);
    await query(
      `UPDATE rides
       SET rider_id = NULL, vehicle_id = NULL, offer_expires_at = NULL, offer_status = 'expired'
       WHERE id = ? AND status = 'requested' AND rider_id = ?`,
      [rideId, riderId]
    );

    const [riderUser] = await query(
      `SELECT u.full_name FROM riders r JOIN users u ON u.id = r.user_id WHERE r.id = ?`,
      [riderId]
    );
    const name = riderUser?.full_name || 'Rider';

    const io = app.get('io');
    if (io) {
      io.to(`rider:${riderId}`).emit('ride:offer_cancelled', { ride_id: rideId });
      try {
        const [ru] = await query('SELECT user_id FROM riders WHERE id = ?', [riderId]);
        if (ru?.user_id) {
          io.to(`user:${ru.user_id}`).emit('ride:offer_cancelled', { ride_id: rideId });
        }
      } catch {
        /* ignore */
      }
    }

    const rematch = await autoOfferNextRider(app, rideId, {
      reason: 'no_response',
      previousRiderName: name,
    });

    if (!rematch.offered && rematch.no_rider) {
      // expireSearch already notified passenger
      return;
    }

    if (!rematch.offered) {
      await notifyUser(
        ride.passenger_id,
        'Rider did not respond',
        `${name} did not respond. Looking for another nearby rider…`,
        'ride_offer_expired',
        { ride_id: rideId, rider_id: riderId, rider_name: name }
      );
      const updated = await loadRideDetail(rideId);
      if (io && updated) {
        io.to(`ride:${rideId}`).emit('ride:updated', {
          ...updated,
          offer_event: 'expired',
          offer_rider_name: name,
          excluded_rider_ids: parseExcluded(updated),
        });
        io.to(`user:${ride.passenger_id}`).emit('ride:offer_expired', {
          ride_id: rideId,
          rider_id: riderId,
          rider_name: name,
          ride: updated,
        });
      }
    }
  } catch (err) {
    console.error('expireOffer', err.message);
  }
}

async function expireSearch(app, rideId) {
  try {
    clearAllRideTimers(rideId);
    const [ride] = await query('SELECT * FROM rides WHERE id = ?', [rideId]);
    if (!ride || ride.status !== 'requested') return;

    await query(
      `UPDATE rides
       SET status = 'no_rider', rider_id = NULL, vehicle_id = NULL,
           offer_expires_at = NULL, offer_status = 'search_expired'
       WHERE id = ? AND status = 'requested'`,
      [rideId]
    );

    await notifyUser(
      ride.passenger_id,
      'No rider accepted',
      "We couldn't find a replacement rider nearby. Please book again.",
      'no_rider',
      { ride_id: rideId }
    );

    const updated = await loadRideDetail(rideId);
    const io = app.get('io');
    if (io && updated) {
      const payload = { ...updated, offer_event: 'no_rider' };
      io.to(`ride:${rideId}`).emit('ride:updated', payload);
      io.to(`user:${ride.passenger_id}`).emit('ride:updated', payload);
      io.to(`user:${ride.passenger_id}`).emit('ride:no_rider', {
        ride_id: rideId,
        ride: updated,
      });
    }
  } catch (err) {
    console.error('expireSearch', err.message);
  }
}

/**
 * After a rider cancels an accepted trip — reopen search and find another rider.
 */
async function rematchAfterRiderCancel(app, rideId, cancelledRiderId, riderName) {
  try {
    clearAllRideTimers(rideId);
    if (cancelledRiderId) await addExcluded(rideId, cancelledRiderId);

    await query(
      `UPDATE rides
       SET status = 'requested', rider_id = NULL, vehicle_id = NULL,
           offer_expires_at = NULL, offer_status = 'rematching',
           cancelled_by = NULL
       WHERE id = ? AND status IN ('accepted', 'rider_arrived', 'requested')`,
      [rideId]
    );

    await ensureSearchWindow(app, rideId);

    const io = app.get('io');
    if (io && cancelledRiderId) {
      io.to(`rider:${cancelledRiderId}`).emit('ride:offer_cancelled', {
        ride_id: rideId,
        reason: 'rider_cancelled',
      });
    }

    const [fresh] = await query('SELECT passenger_id FROM rides WHERE id = ?', [rideId]);
    if (fresh?.passenger_id) {
      await notifyUser(
        fresh.passenger_id,
        'Rider cancelled — searching again',
        `${riderName || 'Your rider'} cancelled. GENDA is finding another nearby rider…`,
        'ride_rematching',
        { ride_id: rideId, reason: 'rider_cancelled' }
      );
      if (io) {
        io.to(`user:${fresh.passenger_id}`).emit('ride:rematching', {
          ride_id: rideId,
          reason: 'rider_cancelled',
          previous_rider_name: riderName || null,
        });
      }
    }

    const rematch = await autoOfferNextRider(app, rideId, {
      reason: 'rider_cancelled',
      previousRiderName: riderName || 'Rider',
    });
    return rematch;
  } catch (err) {
    console.error('rematchAfterRiderCancel', err.message);
    return { offered: false, error: err.message };
  }
}

function scheduleOfferTimeout(app, rideId, riderId) {
  clearOfferTimer(rideId);
  const handle = setTimeout(() => expireOffer(app, rideId, riderId), RIDER_OFFER_TIMEOUT_MS);
  offerTimers.set(Number(rideId), handle);
}

function scheduleSearchTimeout(app, rideId, remainingMs = SEARCH_TIMEOUT_MS) {
  clearSearchTimer(rideId);
  const ms = Math.max(1000, remainingMs);
  const handle = setTimeout(() => expireSearch(app, rideId), ms);
  searchTimers.set(Number(rideId), handle);
}

function offerExpiresAtSql() {
  return new Date(Date.now() + RIDER_OFFER_TIMEOUT_MS);
}

function searchExpiresAtSql(fromDate = new Date()) {
  return new Date(fromDate.getTime() + SEARCH_TIMEOUT_MS);
}

async function ensureSearchWindow(app, rideId) {
  const minLeft = RIDER_OFFER_TIMEOUT_MS + 60 * 1000;
  const [ride] = await query('SELECT search_expires_at FROM rides WHERE id = ?', [rideId]);
  if (!ride) return null;
  const now = Date.now();
  let expires = ride.search_expires_at ? new Date(ride.search_expires_at).getTime() : 0;
  if (!expires || expires - now < minLeft) {
    const next = new Date(now + Math.max(SEARCH_TIMEOUT_MS / 2, minLeft));
    await query('UPDATE rides SET search_expires_at = ? WHERE id = ?', [next, rideId]);
    expires = next.getTime();
  }
  scheduleSearchTimeout(app, rideId, Math.max(1000, expires - now));
  return new Date(expires);
}

async function sweepExpiredOffers(app) {
  let offers = 0;
  let searches = 0;
  try {
    const staleOffers = await query(
      `SELECT id, rider_id FROM rides
       WHERE status = 'requested'
         AND rider_id IS NOT NULL
         AND offer_expires_at IS NOT NULL
         AND offer_expires_at <= NOW()
       LIMIT 50`
    );
    for (const row of staleOffers) {
      await expireOffer(app, row.id, row.rider_id);
      offers += 1;
    }

    const staleSearches = await query(
      `SELECT id FROM rides
       WHERE status = 'requested'
         AND (rider_id IS NULL OR offer_expires_at IS NULL)
         AND search_expires_at IS NOT NULL
         AND search_expires_at <= NOW()
       LIMIT 50`
    );
    for (const row of staleSearches) {
      await expireSearch(app, row.id);
      searches += 1;
    }
  } catch (err) {
    console.error('sweepExpiredOffers', err.message);
  }
  return { offers, searches };
}

module.exports = {
  RIDER_OFFER_TIMEOUT_MS,
  SEARCH_TIMEOUT_MS,
  parseExcluded,
  clearOfferTimer,
  clearSearchTimer,
  clearAllRideTimers,
  loadRideDetail,
  addExcluded,
  expireOffer,
  expireSearch,
  scheduleOfferTimeout,
  scheduleSearchTimeout,
  offerExpiresAtSql,
  searchExpiresAtSql,
  ensureSearchWindow,
  sweepExpiredOffers,
  autoOfferNextRider,
  rematchAfterRiderCancel,
  emitTargetedOffer,
};
