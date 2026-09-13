/**
 * Targeted rider offers: 10 min per rider to answer,
 * then passenger can request another. Overall search stays open long enough
 * for several attempts (and extends on each new offer).
 */
const { query } = require('../config/db');
const { notifyUser } = require('./notificationService');

/** Minutes a single rider has to accept/decline before passenger can pick another. */
const RIDER_OFFER_TIMEOUT_MS = 10 * 60 * 1000;
/** Overall search window from first book (extended when offering another rider). */
const SEARCH_TIMEOUT_MS = 40 * 60 * 1000;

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

    await notifyUser(
      ride.passenger_id,
      'Rider did not respond',
      `${name} did not respond within 10 minutes. You can request another rider.`,
      'ride_offer_expired',
      { ride_id: rideId, rider_id: riderId, rider_name: name }
    );

    const updated = await loadRideDetail(rideId);
    const io = app.get('io');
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
      io.to(`rider:${riderId}`).emit('ride:offer_cancelled', { ride_id: rideId });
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
      "We couldn't find a rider who accepted your request. Please search again.",
      'no_rider',
      { ride_id: rideId }
    );

    const updated = await loadRideDetail(rideId);
    const io = app.get('io');
    if (io && updated) {
      io.to(`ride:${rideId}`).emit('ride:updated', updated);
      io.to(`user:${ride.passenger_id}`).emit('ride:updated', updated);
    }
  } catch (err) {
    console.error('expireSearch', err.message);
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

/**
 * Ensure the passenger still has at least one full offer window left
 * after picking another rider (extends search_expires_at if needed).
 */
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

/**
 * DB sweep for offers/searches that expired while the server was down
 * (in-memory timers alone are not enough after restart).
 */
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
};
