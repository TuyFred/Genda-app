const { body } = require('express-validator');
const { query, getConnection } = require('../config/db');
const { ok, fail } = require('../utils/response');
const { calculateRidePrice } = require('../services/pricingService');
const { findNearbyRiders, toPublicNearbyRider } = require('../services/riderMatchingService');
const { notifyUser } = require('../services/notificationService');
const {
  rideRequestedEmail,
  rideAcceptedEmail,
  riderArrivedEmail,
  tripStartedEmail,
  tripCompletedEmail,
  tripCancelledEmail,
} = require('../services/emailTemplates');
const { sqlDateFilter, parseRouteCoordinates, formatPhoneDisplay, haversineKm } = require('../utils/helpers');
const { enforceRiderEligibility } = require('../services/riderEligibilityService');
const { buildReport, sendReport } = require('../services/reportService');
const { GPS_FRESH_MINUTES } = require('../constants/riderPresence');
const { releaseStuckOffers, ensureActiveVehicle } = require('../services/riderOnlineService');

const {
  validateStatusTransition,
  validateTripCompletion,
} = require('../services/rideTripValidation');
const {
  parseExcluded,
  clearAllRideTimers,
  clearOfferTimer,
  loadRideDetail,
  addExcluded,
  expireOffer,
  scheduleOfferTimeout,
  scheduleSearchTimeout,
  offerExpiresAtSql,
  searchExpiresAtSql,
  ensureSearchWindow,
  autoOfferNextRider,
  rematchAfterRiderCancel,
  SEARCH_TIMEOUT_MS,
  RIDER_OFFER_TIMEOUT_MS,
} = require('../services/rideOfferService');

const PAY_NOTE =
  'Pay the rider directly — cash, MTN MoMo, or any method you agree.';

function rideRequestNotifyText(passenger, fare, km) {
  const who = [passenger?.full_name, formatPhoneDisplay(passenger?.phone)].filter(Boolean).join(' · ');
  return `${who ? `${who} asked for a moto. ` : ''}Fare to pay rider: ${fare} RWF · ${km} km`;
}

function motoIdentityLine(rider) {
  if (!rider) return '';
  return [rider.color, rider.brand, rider.model, rider.moto_type, rider.plate_number]
    .filter(Boolean)
    .join(' · ');
}

const RIDE_LIST_SELECT = `SELECT ri.*,
              pu.full_name AS passenger_name, pu.phone AS passenger_phone, pu.email AS passenger_email,
              ru.full_name AS rider_name, ru.phone AS rider_phone,
              rd.rating_avg,
              v.plate_number, v.moto_type, v.brand, v.model, v.color
       FROM rides ri
       JOIN users pu ON pu.id = ri.passenger_id
       LEFT JOIN riders rd ON rd.id = ri.rider_id
       LEFT JOIN users ru ON ru.id = rd.user_id
       LEFT JOIN vehicles v ON v.id = ri.vehicle_id`;

async function rideActor(req, ride) {
  const isStaff = ['admin', 'manager'].includes(req.user.role);
  const isPassenger = Number(ride.passenger_id) === Number(req.user.id);
  let riderRow = null;
  if (req.user.role === 'rider') {
    const [me] = await query('SELECT id FROM riders WHERE user_id = ?', [req.user.id]);
    riderRow = me || null;
  }
  const isAssignedRider = !!(riderRow && Number(ride.rider_id) === Number(riderRow.id));
  const isInboxRider = !!(
    riderRow &&
    ride.status === 'requested' &&
    (!ride.rider_id || Number(ride.rider_id) === Number(riderRow.id))
  );
  return { isStaff, isPassenger, isAssignedRider, isInboxRider, riderRow };
}

function coordsInRwanda(lat, lng) {
  const la = Number(lat);
  const ln = Number(lng);
  return Number.isFinite(la) && Number.isFinite(ln) && la >= -2.95 && la <= -1.0 && ln >= 28.8 && ln <= 30.95;
}

/** Connection-scoped named locks so two taps cannot insert two open trips. */
async function holdNamedLocks(names) {
  const conn = await getConnection();
  const held = [];
  const release = async () => {
    for (const name of held.reverse()) {
      try {
        await conn.execute('SELECT RELEASE_LOCK(?)', [name]);
      } catch {
        /* lock drops when the connection closes */
      }
    }
    conn.release();
  };
  try {
    for (const name of names) {
      const [rows] = await conn.execute('SELECT GET_LOCK(?, 8) AS locked', [name]);
      if (Number(rows?.[0]?.locked) !== 1) {
        const err = new Error('LOCK_BUSY');
        err.code = 'LOCK_BUSY';
        throw err;
      }
      held.push(name);
    }
    return { release };
  } catch (err) {
    await release();
    throw err;
  }
}

const estimateRules = [
  body('pickup_lat').isFloat({ min: -90, max: 90 }),
  body('pickup_lng').isFloat({ min: -180, max: 180 }),
  body('dropoff_lat').isFloat({ min: -90, max: 90 }),
  body('dropoff_lng').isFloat({ min: -180, max: 180 }),
];

const bookRules = [
  ...estimateRules,
  body('pickup_address').optional().isString(),
  body('dropoff_address').optional().isString(),
  body('rider_id').isInt().withMessage('Select a rider to request'),
];

const offerRules = [body('rider_id').isInt()];

async function assertRiderAvailable(riderId, excludeRideId = null) {
  // Free stuck offers/trips so On-duty riders are bookable again.
  try {
    await releaseStuckOffers(riderId);
  } catch {
    /* best-effort */
  }
  // Use MySQL NOW() for GPS freshness — same clock as findNearbyRiders.
  // JS Date parsing of MySQL datetimes caused false "stale GPS" 409s on cPanel.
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
  if (!rider) {
    return { ok: false, reason: 'This rider is not available right now', code: 'rider_missing' };
  }

  const status = String(rider.subscription_status || '').toLowerCase();
  const forceDuty = Number(rider.admin_force_duty) === 1;
  const verifiedOrForced = Number(rider.is_verified) === 1 || forceDuty;

  // Align with nearby: blocked is hard-fail; force-duty bypasses subscription expiry
  if (status === 'blocked' || !Number(rider.sub_ok)) {
    return {
      ok: false,
      reason: 'This rider is not available right now. Choose another nearby rider.',
      code: 'rider_unavailable',
    };
  }
  if (!forceDuty && (status === 'suspended' || status === 'pending_payment' || !status)) {
    const restored = Number(rider.admin_free_access) === 1 ? 'active' : 'trial';
    await query(
      `UPDATE riders SET subscription_status = ? WHERE id = ? AND subscription_expires_at >= NOW()`,
      [restored, riderId]
    );
  }

  if (Number(rider.is_online) !== 1 || !verifiedOrForced) {
    return {
      ok: false,
      reason: 'This rider is offline or not ready. Choose another nearby rider.',
      code: 'rider_offline',
    };
  }
  if (!rider.vehicle_id) {
    try {
      const vehicle = await ensureActiveVehicle(riderId);
      rider.vehicle_id = vehicle?.id || null;
    } catch {
      /* ignore */
    }
  }
  if (!rider.vehicle_id) {
    return {
      ok: false,
      reason: 'This rider is offline or not ready. Choose another nearby rider.',
      code: 'rider_offline',
    };
  }
  if (rider.current_lat == null || rider.current_lng == null) {
    return {
      ok: false,
      reason: 'This rider has no recent GPS location. Choose another nearby rider.',
      code: 'rider_no_gps',
    };
  }
  if (!Number(rider.gps_fresh)) {
    // Force-duty / clearly online riders with a pin: refresh age so book matches nearby.
    if (forceDuty || Number(rider.is_online) === 1) {
      await query('UPDATE riders SET last_location_at = NOW() WHERE id = ?', [riderId]).catch(
        () => {}
      );
    } else {
      return {
        ok: false,
        reason: 'This rider GPS is stale — they may be offline. Choose another nearby rider.',
        code: 'rider_stale_gps',
      };
    }
  }
  const busySql = excludeRideId
    ? `SELECT id, status, passenger_id, offer_expires_at FROM rides
       WHERE rider_id = ? AND id <> ?
         AND (
           status IN ('accepted', 'rider_arrived', 'in_progress')
           OR (
             status = 'requested'
             AND offer_expires_at IS NOT NULL
             AND offer_expires_at > NOW()
           )
         )
       LIMIT 1`
    : `SELECT id, status, passenger_id, offer_expires_at FROM rides
       WHERE rider_id = ?
         AND (
           status IN ('accepted', 'rider_arrived', 'in_progress')
           OR (
             status = 'requested'
             AND offer_expires_at IS NOT NULL
             AND offer_expires_at > NOW()
           )
         )
       LIMIT 1`;
  const busyParams = excludeRideId ? [riderId, excludeRideId] : [riderId];
  const [busy] = await query(busySql, busyParams);
  if (busy) {
    return {
      ok: false,
      reason: 'This rider is busy with another request. Choose another nearby rider.',
      code: 'rider_busy',
      busy_ride_id: busy.id,
      busy_passenger_id: busy.passenger_id,
    };
  }
  return { ok: true, rider };
}

async function emitTargetedOffer(io, ride, preferredRiderId) {
  if (!io || !ride || !preferredRiderId) return;
  let passengerName = ride.passenger_name;
  let passengerPhone = ride.passenger_phone;
  if ((!passengerName || !passengerPhone) && ride.passenger_id) {
    try {
      const [pu] = await query('SELECT full_name, phone FROM users WHERE id = ?', [
        ride.passenger_id,
      ]);
      passengerName = passengerName || pu?.full_name;
      passengerPhone = passengerPhone || pu?.phone;
    } catch {
      /* ignore */
    }
  }
  const payload = {
    ...ride,
    passenger_name: passengerName || ride.passenger_name || null,
    passenger_phone: passengerPhone || ride.passenger_phone || null,
    offer_expires_at: ride.offer_expires_at,
    targeted: true,
    offer_event: 'offered',
  };
  io.to(`ride:${ride.id}`).emit('ride:updated', payload);
  io.to(`rider:${preferredRiderId}`).emit('ride:new', payload);
  // Backup: rider may not be in rider: room if socket died — user room still works
  try {
    const [row] = await query('SELECT user_id FROM riders WHERE id = ?', [preferredRiderId]);
    if (row?.user_id) {
      io.to(`user:${row.user_id}`).emit('ride:new', payload);
    }
  } catch {
    /* ignore */
  }
  io.to(`user:${ride.passenger_id}`).emit('ride:updated', payload);
}

async function estimate(req, res) {
  try {
    const { pickup_lat, pickup_lng, dropoff_lat, dropoff_lng, moto_type, exclude_rider_ids } =
      req.body;
    const price = await calculateRidePrice(pickup_lat, pickup_lng, dropoff_lat, dropoff_lng);
    const excluded = Array.isArray(exclude_rider_ids)
      ? exclude_rider_ids.map(Number).filter(Boolean)
      : [];
    if (req.user?.id) {
      const [me] = await query('SELECT id FROM riders WHERE user_id = ?', [req.user.id]);
      if (me?.id && !excluded.includes(Number(me.id))) excluded.push(Number(me.id));
    }
    let nearby = await findNearbyRiders(pickup_lat, pickup_lng, 25, moto_type || null, excluded);
    if (!nearby.length) {
      nearby = await findNearbyRiders(pickup_lat, pickup_lng, 80, moto_type || null, excluded);
    }
    if (!nearby.length) {
      nearby = await findNearbyRiders(pickup_lat, pickup_lng, 250, moto_type || null, excluded);
    }
    if (!nearby.length) {
      nearby = await findNearbyRiders(pickup_lat, pickup_lng, 20000, moto_type || null, excluded);
    }

    return ok(res, {
      ...price,
      nearby_riders: nearby.slice(0, 10).map(toPublicNearbyRider),
      nearest_rider: toPublicNearbyRider(nearby[0]),
      amount_to_pay_rider: price.estimatedPrice,
      payment_note: PAY_NOTE,
    });
  } catch (err) {
    console.error('estimate error', err);
    return fail(res, 'Failed to estimate price', 500);
  }
}

async function book(req, res) {
  let locks = null;
  try {
    const {
      pickup_lat,
      pickup_lng,
      dropoff_lat,
      dropoff_lng,
      pickup_address,
      dropoff_address,
      rider_id,
      moto_type,
      route_coordinates,
      pickup_place,
      dropoff_place,
    } = req.body;

    if (!rider_id) {
      return fail(res, 'Select a rider to request', 400);
    }

    const preferredRiderId = Number(rider_id);

    if (!coordsInRwanda(pickup_lat, pickup_lng)) {
      return fail(
        res,
        'Pickup must be your live location inside Rwanda. Turn on GPS and try again.',
        400
      );
    }
    if (!coordsInRwanda(dropoff_lat, dropoff_lng)) {
      return fail(res, 'Destination must be inside Rwanda.', 400);
    }

    locks = await holdNamedLocks([
      `genda_book_${req.user.id}`,
      `genda_offer_${preferredRiderId}`,
    ]);

    // Free expired / stuck offers so a rider is not stuck "busy" forever
    try {
      await releaseStuckOffers(preferredRiderId);
    } catch {
      /* ignore */
    }

    // If this passenger already has an open request to the same rider, resume wait screen
    const [existingSame] = await query(
      `SELECT id FROM rides
       WHERE passenger_id = ? AND rider_id = ? AND status = 'requested'
         AND (offer_expires_at IS NULL OR offer_expires_at > NOW())
       ORDER BY id DESC LIMIT 1`,
      [req.user.id, preferredRiderId]
    );
    if (existingSame?.id) {
      const ride = await loadRideDetail(existingSame.id);
      const offerMins = Math.round(RIDER_OFFER_TIMEOUT_MS / 60000);
      const bookedMsg =
        `Request already sent. Waiting for the rider to approve (up to ${offerMins} minutes).`;
      return ok(
        res,
        {
          ride,
          passenger_message: bookedMsg,
          offer_expires_at: ride?.offer_expires_at,
          resumed: true,
        },
        bookedMsg
      );
    }

    // Close this passenger's other open searches so they don't pile up / block riders
    const openMine = await query(
      `SELECT id, rider_id FROM rides
       WHERE passenger_id = ? AND status = 'requested'`,
      [req.user.id]
    );
    for (const row of openMine) {
      clearAllRideTimers(row.id);
      await query(
        `UPDATE rides
         SET status = 'cancelled', rider_id = NULL, vehicle_id = NULL,
             offer_expires_at = NULL, offer_status = 'cancelled'
         WHERE id = ? AND passenger_id = ? AND status = 'requested'`,
        [row.id, req.user.id]
      );
    }

    // Explicit new book: drop this passenger's unfinished pre-trip rides so they
    // are not blocked by an abandoned accepted/arrived state (common 409 cause).
    await query(
      `UPDATE rides
       SET status = 'cancelled', offer_status = 'superseded',
           offer_expires_at = NULL
       WHERE passenger_id = ?
         AND status IN ('accepted', 'rider_arrived')`,
      [req.user.id]
    );

    // Live trip already underway — resume instead of creating a second booking
    const [activeTrip] = await query(
      `SELECT id FROM rides
       WHERE passenger_id = ? AND status = 'in_progress'
       ORDER BY id DESC LIMIT 1`,
      [req.user.id]
    );
    if (activeTrip?.id) {
      const ride = await loadRideDetail(activeTrip.id);
      return ok(
        res,
        {
          ride,
          passenger_message: 'You already have a trip in progress.',
          resumed: true,
        },
        'You already have a trip in progress.'
      );
    }

    const price = await calculateRidePrice(pickup_lat, pickup_lng, dropoff_lat, dropoff_lng);
    const availability = await assertRiderAvailable(preferredRiderId);
    if (!availability.ok) {
      // Same passenger's leftover offer to this rider — resume instead of 409
      if (
        availability.code === 'rider_busy' &&
        Number(availability.busy_passenger_id) === Number(req.user.id)
      ) {
        const ride = await loadRideDetail(availability.busy_ride_id);
        return ok(
          res,
          {
            ride,
            passenger_message: 'Waiting for the rider to approve your request…',
            resumed: true,
          },
          'Waiting for the rider to approve your request…'
        );
      }
      return fail(res, availability.reason, 409, { code: availability.code });
    }
    // Riders may also book as passengers, but not request themselves
    if (Number(availability.rider.user_id) === Number(req.user.id)) {
      return fail(res, 'You cannot request yourself as the rider', 400);
    }
    const vehicleId = availability.rider.vehicle_id;

    const routeJson = route_coordinates
      ? JSON.stringify(route_coordinates)
      : price.route_coordinates
        ? JSON.stringify(price.route_coordinates)
        : null;

    const offerAt = offerExpiresAtSql();
    const searchAt = searchExpiresAtSql();

    const result = await query(
      `INSERT INTO rides
       (passenger_id, rider_id, vehicle_id, pickup_address, pickup_lat, pickup_lng,
        dropoff_address, dropoff_lat, dropoff_lng, distance_km, estimated_price,
        eta_seconds, estimated_duration_seconds, route_coordinates, planned_route_coordinates,
        status, payment_method, payment_status,
        excluded_rider_ids, offer_expires_at, search_expires_at, offer_status)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'requested', 'cash', 'pending', ?, ?, ?, 'pending')`,
      [
        req.user.id,
        preferredRiderId,
        vehicleId,
        pickup_address || null,
        pickup_lat,
        pickup_lng,
        dropoff_address || null,
        dropoff_lat,
        dropoff_lng,
        price.distanceKm,
        price.estimatedPrice,
        price.etaSeconds,
        price.etaSeconds,
        routeJson,
        routeJson,
        JSON.stringify([]),
        offerAt,
        searchAt,
      ]
    );

    const rideId = result.insertId;
    try {
      await query(`UPDATE rides SET pickup_place = ?, dropoff_place = ? WHERE id = ?`, [
        pickup_place ? JSON.stringify(pickup_place) : null,
        dropoff_place ? JSON.stringify(dropoff_place) : null,
        rideId,
      ]);
    } catch {
      /* older databases */
    }

    const [passenger] = await query(
      'SELECT full_name, phone, email FROM users WHERE id = ?',
      [req.user.id]
    );

    const [target] = await query('SELECT user_id FROM riders WHERE id = ?', [preferredRiderId]);
    if (target?.user_id) {
      const distKm = haversineKm(
        pickup_lat,
        pickup_lng,
        Number(availability.rider.current_lat),
        Number(availability.rider.current_lng)
      );
      await notifyUser(
        target.user_id,
        'New ride request',
        rideRequestNotifyText(passenger, price.estimatedPrice, price.distanceKm),
        'ride_request',
        {
          ride_id: rideId,
          estimated_price: price.estimatedPrice,
          passenger_phone: passenger?.phone,
          passenger_name: passenger?.full_name,
          distance_km: price.distanceKm,
          distance_to_pickup_km: Math.round(distKm * 100) / 100,
          offer_expires_at: offerAt.toISOString(),
        }
      );
    }

    const ride = await loadRideDetail(rideId);
    const io = req.app.get('io');
    await emitTargetedOffer(io, ride, preferredRiderId);

    scheduleOfferTimeout(req.app, rideId, preferredRiderId);
    scheduleSearchTimeout(req.app, rideId, SEARCH_TIMEOUT_MS);

    const offerMins = Math.round(RIDER_OFFER_TIMEOUT_MS / 60000);
    const bookedMsg =
      `Request sent to your selected rider. They have ${offerMins} minutes to respond. If they do not answer, you can request another rider.`;
    const bookedMail = rideRequestedEmail({
      name: passenger?.full_name,
      pickup: pickup_address,
      dropoff: dropoff_address,
      fare: price.estimatedPrice,
    });
    await notifyUser(
      req.user.id,
      'Moto requested',
      bookedMsg,
      'ride_requested',
      { ride_id: rideId, estimated_price: price.estimatedPrice, rider_id: preferredRiderId },
      bookedMail.html
    );

    return ok(
      res,
      {
        ride,
        price,
        amount_to_pay_rider: price.estimatedPrice,
        payment_status: 'pending',
        payment_note: PAY_NOTE,
        passenger_message: bookedMsg,
        offer_expires_at: offerAt.toISOString(),
        search_expires_at: searchAt.toISOString(),
        rider_response_timeout_seconds: Math.round(RIDER_OFFER_TIMEOUT_MS / 1000),
        search_timeout_seconds: Math.round(SEARCH_TIMEOUT_MS / 1000),
      },
      bookedMsg,
      201
    );
  } catch (err) {
    if (err?.code === 'LOCK_BUSY') {
      return fail(res, 'A booking is already being sent. Please wait a moment.', 429);
    }
    console.error('book error', err);
    return fail(res, 'Failed to book ride', 500);
  } finally {
    if (locks) await locks.release();
  }
}

/** Passenger sends the same ride to another nearby rider (after decline / no response). */
async function offerToRider(req, res) {
  try {
    const riderId = Number(req.body.rider_id);
    if (!riderId) return fail(res, 'Select a rider', 400);

    const [ride] = await query('SELECT * FROM rides WHERE id = ?', [req.params.id]);
    if (!ride) return fail(res, 'Ride not found', 404);
    if (Number(ride.passenger_id) !== Number(req.user.id)) {
      return fail(res, 'Not your ride', 403);
    }
    if (ride.status !== 'requested') {
      return fail(res, 'This search is no longer active', 400);
    }
    if (ride.search_expires_at && new Date(ride.search_expires_at).getTime() <= Date.now()) {
      return fail(res, 'Overall search time expired. Start a new search.', 400);
    }
    if (ride.rider_id) {
      return fail(res, 'Wait for the current rider to respond, or cancel first', 400);
    }

    const excluded = parseExcluded(ride);
    if (excluded.includes(riderId)) {
      return fail(res, 'This rider already declined or timed out for this search', 400);
    }

    const availability = await assertRiderAvailable(riderId, ride.id);
    if (!availability.ok) return fail(res, availability.reason, 409);

    const offerAt = offerExpiresAtSql();
    const searchAt = await ensureSearchWindow(req.app, ride.id);
    const assigned = await query(
      `UPDATE rides
       SET rider_id = ?, vehicle_id = ?, offer_expires_at = ?, offer_status = 'pending'
       WHERE id = ? AND status = 'requested' AND rider_id IS NULL`,
      [riderId, availability.rider.vehicle_id, offerAt, ride.id]
    );
    if (!assigned.affectedRows) {
      return fail(res, 'This trip was already updated. Refresh and try again.', 409);
    }

    const [passenger] = await query('SELECT full_name, phone FROM users WHERE id = ?', [
      ride.passenger_id,
    ]);
    const [target] = await query('SELECT user_id FROM riders WHERE id = ?', [riderId]);
    if (target?.user_id) {
      const distKm = haversineKm(
        Number(ride.pickup_lat),
        Number(ride.pickup_lng),
        Number(availability.rider.current_lat),
        Number(availability.rider.current_lng)
      );
      await notifyUser(
        target.user_id,
        'New ride request',
        rideRequestNotifyText(passenger, ride.estimated_price, ride.distance_km),
        'ride_request',
        {
          ride_id: ride.id,
          estimated_price: ride.estimated_price,
          passenger_name: passenger?.full_name,
          distance_to_pickup_km: Math.round(distKm * 100) / 100,
          offer_expires_at: offerAt.toISOString(),
        }
      );
    }

    const updated = await loadRideDetail(ride.id);
    const io = req.app.get('io');
    await emitTargetedOffer(io, updated, riderId);
    scheduleOfferTimeout(req.app, ride.id, riderId);

    return ok(res, {
      ride: updated,
      offer_expires_at: offerAt.toISOString(),
      search_expires_at: searchAt ? searchAt.toISOString() : updated?.search_expires_at,
      rider_response_timeout_seconds: Math.round(RIDER_OFFER_TIMEOUT_MS / 1000),
    }, 'Request sent to selected rider');
  } catch (err) {
    console.error('offerToRider', err);
    return fail(res, 'Failed to send request', 500);
  }
}

async function getRide(req, res) {
  try {
    const [ride] = await query(
      `SELECT ri.*,
              pu.full_name AS passenger_name, pu.phone AS passenger_phone, pu.email AS passenger_email,
              ru.full_name AS rider_name, ru.phone AS rider_phone,
              rd.rating_avg, rd.current_lat AS rider_lat, rd.current_lng AS rider_lng,
              ru.avatar_url AS rider_avatar,
              v.plate_number, v.moto_type, v.brand, v.model, v.color
       FROM rides ri
       JOIN users pu ON pu.id = ri.passenger_id
       LEFT JOIN riders rd ON rd.id = ri.rider_id
       LEFT JOIN users ru ON ru.id = rd.user_id
       LEFT JOIN vehicles v ON v.id = ri.vehicle_id
       WHERE ri.id = ?`,
      [req.params.id]
    );

    if (!ride) return fail(res, 'Ride not found', 404);

    const isStaff = ['admin', 'manager'].includes(req.user.role);
    const isPassenger = Number(ride.passenger_id) === Number(req.user.id);
    let isRider = false;
    if (req.user.role === 'rider') {
      const [me] = await query('SELECT id FROM riders WHERE user_id = ?', [req.user.id]);
      isRider = !!(me && Number(ride.rider_id) === Number(me.id));
      // Only the offered rider may view a pending targeted request
      if (
        !isRider &&
        ride.status === 'requested' &&
        me &&
        Number(ride.rider_id) === Number(me.id)
      ) {
        isRider = true;
      }
    }
    if (!isStaff && !isPassenger && !isRider) {
      return fail(res, 'You cannot view this trip', 403);
    }

    const [myRating] = await query(
      'SELECT score, comment FROM ratings WHERE ride_id = ? AND from_user_id = ? LIMIT 1',
      [ride.id, req.user.id]
    );

    let route = null;
    if (ride.route_coordinates) {
      try {
        route =
          typeof ride.route_coordinates === 'string'
            ? JSON.parse(ride.route_coordinates)
            : ride.route_coordinates;
      } catch {
        route = null;
      }
    }

    return ok(res, {
      ride: {
        ...ride,
        route_coordinates: route,
        amount_to_pay_rider: ride.final_price || ride.estimated_price,
        payment_note: PAY_NOTE,
        my_rating: myRating,
        already_rated: !!myRating,
      },
    });
  } catch (err) {
    return fail(res, 'Failed to get ride', 500);
  }
}

function periodClause(period, alias = 'created_at') {
  if (period === 'today') return ` AND DATE(${alias}) = CURDATE()`;
  if (period === 'week') return ` AND ${alias} >= DATE_SUB(NOW(), INTERVAL 7 DAY)`;
  if (period === 'month') return ` AND ${alias} >= DATE_SUB(NOW(), INTERVAL 30 DAY)`;
  if (period === 'year') return ` AND YEAR(${alias}) = YEAR(NOW())`;
  return '';
}

async function myRides(req, res) {
  try {
    const { q, period, status, inbox, from, to, active } = req.query;
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 5));
    const offset = (page - 1) * limit;
    const dates = sqlDateFilter({ from, to, period }, 'ri.created_at');

    const finish = async (whereSql, params, { inboxOrder = false, liveOrder = false } = {}) => {
      const [{ total }] = await query(
        `SELECT COUNT(*) AS total
         FROM rides ri
         JOIN users pu ON pu.id = ri.passenger_id
         LEFT JOIN riders rd ON rd.id = ri.rider_id
         LEFT JOIN users ru ON ru.id = rd.user_id
         LEFT JOIN vehicles v ON v.id = ri.vehicle_id
         WHERE ${whereSql}`,
        params
      );
      const orderBy = liveOrder
        ? `FIELD(ri.status,'in_progress','rider_arrived','accepted','requested'), ri.created_at DESC`
        : inboxOrder
          ? `FIELD(ri.status,'requested','accepted','rider_arrived','in_progress'), ri.created_at DESC`
          : `ri.created_at DESC`;
      const rides = await query(
        `${RIDE_LIST_SELECT} WHERE ${whereSql} ORDER BY ${orderBy} LIMIT ${Number(limit)} OFFSET ${Number(offset)}`,
        params
      );
      const mapped = rides.map((r) => ({
        ...r,
        route_coordinates: parseRouteCoordinates(r.route_coordinates),
      }));
      return ok(res, {
        rides: mapped,
        page,
        limit,
        total: Number(total) || 0,
        pages: Math.max(1, Math.ceil((Number(total) || 0) / limit)),
      });
    };

    if (req.user.role === 'rider') {
      const [rider] = await query('SELECT id FROM riders WHERE user_id = ?', [req.user.id]);
      if (!rider) return ok(res, { rides: [], page: 1, pages: 1, total: 0, limit });
      const wantInbox = String(inbox) === '1' || String(inbox) === 'true';
      let whereSql = '';
      const params = [];
      if (wantInbox) {
        // Only trips offered to / owned by this rider (never unassigned NULL offers)
        whereSql += `(
          (ri.status = 'requested' AND ri.rider_id = ?)
          OR (ri.rider_id = ? AND ri.status IN ('accepted','rider_arrived','in_progress'))
        )`;
        params.push(rider.id, rider.id);
      } else {
        // Duty history + trips this user booked as a passenger
        whereSql += '(ri.rider_id = ? OR ri.passenger_id = ?)';
        params.push(rider.id, req.user.id);
      }
      if (status) {
        whereSql += ' AND ri.status = ?';
        params.push(status);
      } else if (String(active) === '1' || String(active) === 'true') {
        whereSql += ` AND ri.status IN ('requested','accepted','rider_arrived','in_progress')`;
      }
      whereSql += dates.sql;
      params.push(...dates.params);
      if (q) {
        whereSql +=
          ' AND (ri.pickup_address LIKE ? OR ri.dropoff_address LIKE ? OR pu.full_name LIKE ? OR pu.phone LIKE ?)';
        const like = `%${q}%`;
        params.push(like, like, like, like);
      }
      return finish(whereSql, params, {
        inboxOrder: wantInbox,
        liveOrder: !wantInbox && (String(active) === '1' || String(active) === 'true'),
      });
    }

    let whereSql = 'ri.passenger_id = ?';
    const params = [req.user.id];
    if (status) {
      whereSql += ' AND ri.status = ?';
      params.push(status);
    } else if (String(active) === '1' || String(active) === 'true') {
      whereSql += ` AND ri.status IN ('requested','accepted','rider_arrived','in_progress')`;
    }
    whereSql += dates.sql;
    params.push(...dates.params);
    if (q) {
      whereSql +=
        ' AND (ri.pickup_address LIKE ? OR ri.dropoff_address LIKE ? OR ru.full_name LIKE ? OR ru.phone LIKE ?)';
      const like = `%${q}%`;
      params.push(like, like, like, like);
    }
    return finish(whereSql, params, {
      liveOrder: String(active) === '1' || String(active) === 'true',
    });
  } catch (err) {
    console.error('myRides', err);
    return fail(res, 'Failed to load rides', 500);
  }
}

async function myStats(req, res) {
  try {
    const userId = req.user.id;

    if (req.user.role === 'rider') {
      const [rider] = await query(
        `SELECT id, total_rides, total_earnings, rating_avg FROM riders WHERE user_id = ?`,
        [userId]
      );
      if (!rider) return ok(res, { stats: {} });
      const [totals] = await query(
        `SELECT
           COUNT(*) AS total_trips,
           SUM(status = 'completed') AS completed_trips,
           SUM(status = 'cancelled') AS cancelled_trips,
           COALESCE(SUM(CASE WHEN status = 'completed' THEN distance_km ELSE 0 END), 0) AS total_distance_km,
           COALESCE(SUM(CASE WHEN status = 'completed' THEN COALESCE(final_price, estimated_price) ELSE 0 END), 0) AS total_fare_rwf
         FROM rides WHERE rider_id = ?`,
        [rider.id]
      );
      const [favDest] = await query(
        `SELECT dropoff_address AS place, COUNT(*) AS trips
         FROM rides WHERE rider_id = ? AND status = 'completed' AND dropoff_address IS NOT NULL
         GROUP BY dropoff_address ORDER BY trips DESC LIMIT 1`,
        [rider.id]
      );
      const places = await query(
        `SELECT dropoff_address AS place, COUNT(*) AS trips
         FROM rides
         WHERE rider_id = ? AND status = 'completed' AND dropoff_address IS NOT NULL
         GROUP BY dropoff_address
         ORDER BY trips DESC
         LIMIT 20`,
        [rider.id]
      );
      const passengers = await query(
        `SELECT pu.id, pu.full_name, pu.phone, COUNT(*) AS trips
         FROM rides ri
         JOIN users pu ON pu.id = ri.passenger_id
         WHERE ri.rider_id = ? AND ri.status = 'completed'
         GROUP BY pu.id, pu.full_name, pu.phone
         ORDER BY trips DESC
         LIMIT 20`,
        [rider.id]
      );
      return ok(res, {
        stats: {
          total_trips: Number(totals.total_trips || 0),
          completed_trips: Number(totals.completed_trips || 0),
          cancelled_trips: Number(totals.cancelled_trips || 0),
          total_distance_km: Number(totals.total_distance_km || 0),
          total_fare_rwf: Number(totals.total_fare_rwf || 0),
          // Cash collected outside GENDA (recorded when each trip ends)
          total_earnings: Number(rider.total_earnings || 0),
          cash_outside_rwf: Number(totals.total_fare_rwf || 0),
          payment_note:
            'Fares are paid to you outside GENDA (cash / MoMo). Each completed trip adds the fare to your earnings record.',
          rating_avg: Number(rider.rating_avg || 0),
          places_visited: places.length,
          favorite_destination: favDest?.place || null,
        },
        places,
        passengers,
      });
    }

    const [totals] = await query(
      `SELECT
         COUNT(*) AS total_trips,
         SUM(status = 'completed') AS completed_trips,
         SUM(status = 'cancelled') AS cancelled_trips,
         COALESCE(SUM(CASE WHEN status = 'completed' THEN distance_km ELSE 0 END), 0) AS total_distance_km,
         COALESCE(SUM(CASE WHEN status = 'completed' THEN COALESCE(final_price, estimated_price) ELSE 0 END), 0) AS total_fare_rwf
       FROM rides WHERE passenger_id = ?`,
      [userId]
    );
    const [week] = await query(
      `SELECT COUNT(*) AS trips_this_week FROM rides
       WHERE passenger_id = ? AND created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)`,
      [userId]
    );
    const [month] = await query(
      `SELECT COUNT(*) AS trips_this_month FROM rides
       WHERE passenger_id = ? AND created_at >= DATE_SUB(NOW(), INTERVAL 30 DAY)`,
      [userId]
    );
    const [year] = await query(
      `SELECT COUNT(*) AS trips_this_year FROM rides
       WHERE passenger_id = ? AND YEAR(created_at) = YEAR(NOW())`,
      [userId]
    );
    const [favDest] = await query(
      `SELECT dropoff_address AS place, COUNT(*) AS trips
       FROM rides WHERE passenger_id = ? AND status = 'completed' AND dropoff_address IS NOT NULL
       GROUP BY dropoff_address ORDER BY trips DESC LIMIT 1`,
      [userId]
    );
    const places = await query(
      `SELECT dropoff_address AS place, COUNT(*) AS trips,
              AVG(dropoff_lat) AS lat, AVG(dropoff_lng) AS lng
       FROM rides
       WHERE passenger_id = ? AND status = 'completed' AND dropoff_address IS NOT NULL
       GROUP BY dropoff_address
       ORDER BY trips DESC
       LIMIT 30`,
      [userId]
    );

    return ok(res, {
      stats: {
        total_trips: Number(totals.total_trips || 0),
        completed_trips: Number(totals.completed_trips || 0),
        cancelled_trips: Number(totals.cancelled_trips || 0),
        total_distance_km: Number(totals.total_distance_km || 0),
        total_fare_rwf: Number(totals.total_fare_rwf || 0),
        places_visited: places.length,
        favorite_destination: favDest?.place || null,
        trips_this_week: Number(week.trips_this_week || 0),
        trips_this_month: Number(month.trips_this_month || 0),
        trips_this_year: Number(year.trips_this_year || 0),
      },
      places,
    });
  } catch (err) {
    console.error('myStats', err);
    return fail(res, 'Failed to load stats', 500);
  }
}

async function respond(req, res) {
  try {
    const action = req.body.action;
    if (!['accept', 'reject'].includes(action)) {
      return fail(res, 'action must be accept or reject', 400);
    }
    if (req.user.role !== 'rider') return fail(res, 'Riders only', 403);

    const [rider] = await query('SELECT * FROM riders WHERE user_id = ?', [req.user.id]);
    if (!rider) return fail(res, 'Rider profile not found', 404);

    // Assigned pending offers: allow Accept/Decline even if duty toggle flipped off briefly
    const gate = await enforceRiderEligibility(rider, { requireOnline: false });
    if (!gate.ok) return fail(res, gate.reason, gate.code || 403);

    const [ride] = await query('SELECT * FROM rides WHERE id = ?', [req.params.id]);
    if (!ride) return fail(res, 'Ride not found', 404);
    if (ride.status !== 'requested') return fail(res, 'Ride is no longer available', 400);
    if (ride.rider_id && Number(ride.rider_id) !== Number(rider.id)) {
      return fail(res, 'This request was sent to another rider', 400);
    }
    if (!ride.rider_id) {
      return fail(res, 'This request is no longer offered to you', 400);
    }
    if (ride.offer_expires_at && new Date(ride.offer_expires_at).getTime() <= Date.now()) {
      return fail(res, 'This request expired', 400);
    }

    // Bring rider back on duty when they accept (GPS may already be fresh from tracking)
    if (action === 'accept' && Number(rider.is_online) !== 1) {
      await query(`UPDATE riders SET is_online = 1 WHERE id = ?`, [rider.id]);
      rider.is_online = 1;
    }

    if (action === 'reject') {
      clearOfferTimer(ride.id);
      const [riderUser] = await query(
        `SELECT u.full_name FROM riders r JOIN users u ON u.id = r.user_id WHERE r.id = ?`,
        [rider.id]
      );
      const name = riderUser?.full_name || 'Rider';
      await addExcluded(ride.id, rider.id);
      await query(
        `UPDATE rides
         SET rider_id = NULL, vehicle_id = NULL, offer_expires_at = NULL, offer_status = 'declined'
         WHERE id = ? AND status = 'requested' AND rider_id = ?`,
        [ride.id, rider.id]
      );

      const io = req.app.get('io');
      if (io) {
        io.to(`rider:${rider.id}`).emit('ride:offer_cancelled', { ride_id: ride.id });
        io.to(`user:${req.user.id}`).emit('ride:offer_cancelled', { ride_id: ride.id });
      }

      // Intelligent rematch — automatically find another nearby rider
      const rematch = await autoOfferNextRider(req.app, ride.id, {
        reason: 'rejected',
        previousRiderName: name,
      });

      const updated = await loadRideDetail(ride.id);
      if (!rematch.offered && !rematch.no_rider) {
        await notifyUser(
          ride.passenger_id,
          'Rider declined',
          `${name} declined. Looking for another nearby rider…`,
          'ride_rejected',
          { ride_id: ride.id, rider_id: rider.id, rider_name: name }
        );
        if (io && updated) {
          io.to(`ride:${ride.id}`).emit('ride:updated', {
            ...updated,
            offer_event: 'declined',
            offer_rider_name: name,
            excluded_rider_ids: parseExcluded(updated),
          });
          io.to(`user:${ride.passenger_id}`).emit('ride:offer_declined', {
            ride_id: ride.id,
            rider_id: rider.id,
            rider_name: name,
            ride: updated,
          });
        }
      }

      return ok(
        res,
        {
          ride: updated,
          rematch: {
            offered: !!rematch.offered,
            no_rider: !!rematch.no_rider,
          },
        },
        rematch.offered
          ? 'Declined — next nearby rider notified'
          : rematch.no_rider
            ? 'Declined — no replacement rider nearby'
            : 'Ride declined'
      );
    }

    const [vehicle] = await query(
      'SELECT id FROM vehicles WHERE rider_id = ? AND is_active = 1 LIMIT 1',
      [rider.id]
    );

    // Atomic accept: only one rider can claim; block double-booking if already on another trip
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
      [rider.id, ride.id]
    );
    if (busy) {
      return fail(res, 'You already have an active trip', 409);
    }

    const acceptResult = await query(
      `UPDATE rides
       SET rider_id = ?, vehicle_id = ?, status = 'accepted',
           offer_expires_at = NULL, offer_status = 'accepted',
           accepted_at = COALESCE(accepted_at, NOW())
       WHERE id = ? AND status = 'requested' AND rider_id = ?`,
      [rider.id, vehicle?.id || null, ride.id, rider.id]
    );
    if (!acceptResult.affectedRows) {
      return fail(res, 'Ride is no longer available', 409);
    }

    clearAllRideTimers(ride.id);

    const [riderUser] = await query(
      `SELECT u.full_name, u.phone, v.plate_number, v.moto_type, v.brand, v.model, v.color
       FROM users u
       JOIN riders r ON r.user_id = u.id
       LEFT JOIN vehicles v ON v.rider_id = r.id AND v.is_active = 1
       WHERE r.id = ?`,
      [rider.id]
    );
    const [passenger] = await query('SELECT full_name, phone FROM users WHERE id = ?', [
      ride.passenger_id,
    ]);
    const motoLine = motoIdentityLine(riderUser);
    const acceptMsg = riderUser
      ? `${riderUser.full_name} confirmed and is coming to pick you up. Call ${
          formatPhoneDisplay(riderUser.phone) || riderUser.phone || ''
        }${motoLine ? ` · ${motoLine}` : ''}. Fare to pay directly: ${ride.estimated_price} RWF (cash, MoMo, or other).`
      : 'Your rider confirmed and is on the way. Pay the fare directly (cash, MoMo, or other).';
    const acceptMail = rideAcceptedEmail({
      name: passenger?.full_name,
      riderName: riderUser?.full_name,
      riderPhone: riderUser?.phone,
      plate: riderUser?.plate_number,
      motoType: riderUser?.moto_type,
      brand: riderUser?.brand,
      model: riderUser?.model,
      color: riderUser?.color,
      fare: ride.estimated_price,
      pickup: ride.pickup_address,
    });
    await notifyUser(
      ride.passenger_id,
      'Ride accepted',
      acceptMsg,
      'ride_accepted',
      { ride_id: ride.id },
      acceptMail.html
    );

    const updated = await loadRideDetail(ride.id);
    const io = req.app.get('io');
    if (io) {
      io.to(`ride:${ride.id}`).emit('ride:updated', updated);
      io.to(`user:${ride.passenger_id}`).emit('ride:updated', updated);
      io.to(`rider:${rider.id}`).emit('ride:assigned', updated);
    }

    return ok(res, { ride: updated }, 'Ride accepted');
  } catch (err) {
    console.error('respond', err);
    return fail(res, 'Failed to respond', 500);
  }
}

async function updateStatus(req, res) {
  try {
    const { status } = req.body;
    const allowed = ['accepted', 'rider_arrived', 'in_progress', 'completed', 'cancelled'];
    if (!allowed.includes(status)) {
      return fail(res, 'Invalid status', 400);
    }

    const [ride] = await query('SELECT * FROM rides WHERE id = ?', [req.params.id]);
    if (!ride) return fail(res, 'Ride not found', 404);

    const actor = await rideActor(req, ride);

    const transition = validateStatusTransition(ride.status, status);
    if (!transition.ok && !actor.isStaff) {
      return fail(res, transition.reason, 400);
    }

    if (status === 'cancelled') {
      clearAllRideTimers(ride.id);
      if (!actor.isStaff && !actor.isPassenger && !actor.isAssignedRider && !actor.isInboxRider) {
        return fail(res, 'You cannot cancel this trip', 403);
      }
    } else if (status === 'completed') {
      if (!actor.isStaff && !actor.isPassenger && !actor.isAssignedRider) {
        return fail(res, 'You cannot complete this trip', 403);
      }
    } else if (['accepted', 'rider_arrived', 'in_progress'].includes(status)) {
      if (!actor.isStaff && !actor.isAssignedRider && !actor.isInboxRider) {
        return fail(res, 'Only the assigned rider can update this trip', 403);
      }
    } else if (!actor.isStaff) {
      return fail(res, 'Not allowed', 403);
    }

    if (status === 'completed') {
      const completion = await validateTripCompletion(ride, { skipMovementCheck: actor.isStaff });
      if (!completion.ok) {
        return fail(res, completion.reason, 400, completion);
      }
    }

    const updates = ['status = ?'];
    const params = [status];

    if (status === 'accepted') {
      updates.push('accepted_at = COALESCE(accepted_at, NOW())');
    }
    if (status === 'in_progress') {
      updates.push('started_at = COALESCE(started_at, NOW())');
      updates.push('accepted_at = COALESCE(accepted_at, NOW())');
    }
    if (status === 'completed') {
      updates.push('completed_at = NOW()');
      updates.push('final_price = estimated_price');
      // Fare is cash / MoMo outside GENDA — record for rider earnings only
      updates.push("payment_method = 'cash'");
      updates.push("payment_status = 'cash_outside'");
      updates.push(
        'actual_duration_seconds = TIMESTAMPDIFF(SECOND, COALESCE(started_at, accepted_at, created_at), NOW())'
      );
    }
    let cancelledBy = null;
    if (status === 'cancelled') {
      cancelledBy = actor.isStaff
        ? 'admin'
        : actor.isAssignedRider && !actor.isPassenger
          ? 'rider'
          : 'passenger';

      // Rider cancels after accepting → rematch instead of hard cancel
      if (
        cancelledBy === 'rider' &&
        ['accepted', 'rider_arrived'].includes(ride.status) &&
        ride.rider_id
      ) {
        const [riderUser] = await query(
          `SELECT u.full_name FROM riders r JOIN users u ON u.id = r.user_id WHERE r.id = ?`,
          [ride.rider_id]
        );
        const rematch = await rematchAfterRiderCancel(
          req.app,
          ride.id,
          ride.rider_id,
          riderUser?.full_name
        );
        const updated = await loadRideDetail(ride.id);
        return ok(
          res,
          {
            ride: updated,
            rematch: {
              offered: !!rematch.offered,
              no_rider: !!rematch.no_rider,
            },
            amount_to_pay_rider: updated?.estimated_price,
            payment_note: PAY_NOTE,
          },
          rematch.offered
            ? 'Cancelled — another nearby rider was notified'
            : rematch.no_rider
              ? 'Cancelled — no replacement rider nearby. Passenger can book again.'
              : 'Trip cancelled — searching for another rider'
        );
      }

      updates.push('cancelled_by = ?');
      updates.push("offer_status = 'cancelled'");
      updates.push('offer_expires_at = NULL');
      params.push(cancelledBy);
    }

    params.push(req.params.id, ride.status);
    const statusWrite = await query(
      `UPDATE rides SET ${updates.join(', ')} WHERE id = ? AND status = ?`,
      params
    );
    if (!statusWrite.affectedRows) {
      const [fresh] = await query('SELECT * FROM rides WHERE id = ?', [req.params.id]);
      if (fresh && fresh.status === status) {
        return ok(
          res,
          {
            ride: {
              ...fresh,
              amount_to_pay_rider: fresh.final_price || fresh.estimated_price,
              payment_status: fresh.payment_status,
              payment_note: PAY_NOTE,
            },
          },
          'Ride status updated'
        );
      }
      return fail(res, 'This trip was already updated. Refresh and try again.', 409);
    }

    const [passengerUser] = await query(
      'SELECT full_name, email FROM users WHERE id = ?',
      [ride.passenger_id]
    );
    let riderProfile = null;
    if (ride.rider_id) {
      const [row] = await query(
        `SELECT r.user_id, u.full_name, u.email
         FROM riders r JOIN users u ON u.id = r.user_id WHERE r.id = ?`,
        [ride.rider_id]
      );
      riderProfile = row || null;
    }

    if (status === 'completed' && ride.rider_id) {
      const cashFare = Number(ride.estimated_price) || 0;
      // Rider money record: cash paid away (not collected in-app)
      await query(
        `UPDATE riders SET total_rides = total_rides + 1, total_earnings = total_earnings + ?
         WHERE id = ?`,
        [cashFare, ride.rider_id]
      );
      try {
        // Keep original planned route for admin history, then store actual GPS trail
        await query(
          `UPDATE rides
           SET planned_route_coordinates = COALESCE(planned_route_coordinates, route_coordinates)
           WHERE id = ?`,
          [ride.id]
        );
        const trail = await query(
          `SELECT lat, lng FROM ride_locations WHERE ride_id = ? ORDER BY recorded_at ASC LIMIT 400`,
          [ride.id]
        );
        if (trail.length > 2) {
          const poly = trail.map((p) => ({ latitude: Number(p.lat), longitude: Number(p.lng) }));
          await query(`UPDATE rides SET route_coordinates = ? WHERE id = ?`, [
            JSON.stringify(poly),
            ride.id,
          ]);
        } else {
          const gpsTrail = await query(
            `SELECT lat, lng FROM trip_gps WHERE ride_id = ? ORDER BY recorded_at ASC LIMIT 400`,
            [ride.id]
          );
          if (gpsTrail.length > 2) {
            const poly = gpsTrail.map((p) => ({ latitude: Number(p.lat), longitude: Number(p.lng) }));
            await query(`UPDATE rides SET route_coordinates = ? WHERE id = ?`, [
              JSON.stringify(poly),
              ride.id,
            ]);
          }
        }
      } catch {
        /* trail optional */
      }
      const doneMail = tripCompletedEmail({
        name: passengerUser?.full_name,
        fare: ride.estimated_price,
      });
      await notifyUser(
        ride.passenger_id,
        doneMail.subject,
        `Fare to pay rider: ${ride.estimated_price} RWF (pay directly — cash, MoMo, or other). GENDA does not take payment.`,
        'trip_completed',
        {
          ride_id: ride.id,
          fare_to_pay_rider: ride.estimated_price,
          payment_method: 'cash',
          payment_status: 'cash_outside',
        },
        doneMail.html
      );
      if (riderProfile) {
        const riderMail = tripCompletedEmail({
          name: riderProfile.full_name,
          fare: ride.estimated_price,
          forRider: true,
        });
        await notifyUser(
          riderProfile.user_id,
          riderMail.subject,
          `Cash fare recorded: ${ride.estimated_price} RWF — passenger pays you outside GENDA (cash/MoMo). Added to your earnings.`,
          'trip_completed',
          {
            ride_id: ride.id,
            cash_fare_rwf: ride.estimated_price,
            payment_method: 'cash',
            payment_status: 'cash_outside',
          },
          riderMail.html
        );
      }
    }

    if (status === 'rider_arrived') {
      const arrivedMail = riderArrivedEmail({
        name: passengerUser?.full_name,
        riderName: riderProfile?.full_name,
        pickup: ride.pickup_address,
      });
      await notifyUser(
        ride.passenger_id,
        arrivedMail.subject,
        'Your rider is at the pickup point',
        'rider_arrived',
        { ride_id: ride.id },
        arrivedMail.html
      );
    }
    if (status === 'in_progress') {
      const startedMail = tripStartedEmail({ name: passengerUser?.full_name });
      await notifyUser(
        ride.passenger_id,
        startedMail.subject,
        'Enjoy your ride. Follow the moto live on the map.',
        'trip_started',
        { ride_id: ride.id },
        startedMail.html
      );
    }
    if (status === 'cancelled') {
      const whoLabel =
        cancelledBy === 'rider' ? 'The rider' : cancelledBy === 'admin' ? 'GENDA support' : 'The passenger';
      const recipients = new Set();
      if (cancelledBy !== 'passenger' && ride.passenger_id) recipients.add(Number(ride.passenger_id));
      if (cancelledBy !== 'rider' && riderProfile?.user_id) recipients.add(Number(riderProfile.user_id));
      if (cancelledBy === 'admin') {
        if (ride.passenger_id) recipients.add(Number(ride.passenger_id));
        if (riderProfile?.user_id) recipients.add(Number(riderProfile.user_id));
      }
      // Passenger cancel must notify the offered/assigned rider immediately
      if (cancelledBy === 'passenger' && riderProfile?.user_id) {
        recipients.add(Number(riderProfile.user_id));
      }
      for (const userId of recipients) {
        if (!userId || Number(userId) === Number(req.user.id)) continue;
        const [person] = await query('SELECT full_name FROM users WHERE id = ?', [userId]);
        const cancelMail = tripCancelledEmail({ name: person?.full_name });
        await notifyUser(
          userId,
          cancelMail.subject,
          `${whoLabel} cancelled the trip.`,
          'trip_cancelled',
          { ride_id: ride.id, cancelled_by: cancelledBy },
          cancelMail.html
        );
      }
    }

    const [updated] = await query('SELECT * FROM rides WHERE id = ?', [req.params.id]);
    const io = req.app.get('io');
    if (io && updated) {
      const payload = {
        ...updated,
        cancelled_by: cancelledBy || updated.cancelled_by || null,
      };
      io.to(`ride:${ride.id}`).emit('ride:updated', payload);
      if (ride.passenger_id) io.to(`user:${ride.passenger_id}`).emit('ride:updated', payload);
      if (ride.rider_id) {
        io.to(`rider:${ride.rider_id}`).emit('ride:updated', payload);
        if (status === 'cancelled') {
          io.to(`rider:${ride.rider_id}`).emit('ride:offer_cancelled', {
            ride_id: ride.id,
            reason: 'passenger_cancelled',
            cancelled_by: cancelledBy,
          });
        }
      }
      if (riderProfile?.user_id) {
        io.to(`user:${riderProfile.user_id}`).emit('ride:updated', payload);
        if (status === 'cancelled' && cancelledBy === 'passenger') {
          io.to(`user:${riderProfile.user_id}`).emit('ride:cancelled', {
            ride_id: ride.id,
            cancelled_by: 'passenger',
            ride: payload,
          });
        }
      }
    }

    return ok(
      res,
      {
        ride: {
          ...updated,
          amount_to_pay_rider: updated.final_price || updated.estimated_price,
          payment_note: PAY_NOTE,
        },
      },
      status === 'completed'
        ? 'Trip completed — cash fare recorded for the rider (pay outside GENDA)'
        : 'Ride status updated'
    );
  } catch (err) {
    console.error('updateStatus error', err);
    return fail(res, 'Failed to update status', 500);
  }
}

async function rateRide(req, res) {
  try {
    const score = Number(req.body.score);
    const comment = req.body.comment || null;
    if (!score || score < 1 || score > 5) return fail(res, 'Score must be 1-5', 400);

    const [ride] = await query('SELECT * FROM rides WHERE id = ?', [req.params.id]);
    if (!ride) return fail(res, 'Ride not found', 404);
    if (ride.status !== 'completed') return fail(res, 'Rate only after trip completion', 400);

    let toUserId = null;
    if (req.user.id === ride.passenger_id && ride.rider_id) {
      const [r] = await query('SELECT user_id FROM riders WHERE id = ?', [ride.rider_id]);
      toUserId = r?.user_id;
    } else if (req.user.role === 'rider') {
      toUserId = ride.passenger_id;
    } else {
      return fail(res, 'Not allowed to rate this trip', 403);
    }
    if (!toUserId) return fail(res, 'Missing rate target', 400);

    const [existing] = await query(
      'SELECT id FROM ratings WHERE ride_id = ? AND from_user_id = ?',
      [ride.id, req.user.id]
    );
    if (existing) return fail(res, 'Already rated', 409);

    await query(
      `INSERT INTO ratings (ride_id, from_user_id, to_user_id, score, comment)
       VALUES (?, ?, ?, ?, ?)`,
      [ride.id, req.user.id, toUserId, score, comment]
    );

    if (ride.rider_id && req.user.id === ride.passenger_id) {
      const [avg] = await query(
        `SELECT AVG(score) AS a FROM ratings r
         JOIN riders rd ON rd.user_id = r.to_user_id
         WHERE rd.id = ?`,
        [ride.rider_id]
      );
      if (avg?.a) {
        await query('UPDATE riders SET rating_avg = ? WHERE id = ?', [
          Math.round(Number(avg.a) * 100) / 100,
          ride.rider_id,
        ]);
      }
      await notifyUser(toUserId, 'New rating', `You received ${score}/5`, 'new_rating', {
        ride_id: ride.id,
        score,
      });
    }

    return ok(res, {}, 'Rating saved');
  } catch (err) {
    console.error('rateRide', err);
    return fail(res, 'Failed to save rating', 500);
  }
}

async function pingLocation(req, res) {
  try {
    const lat = Number(req.body.lat);
    const lng = Number(req.body.lng);
    if (!coordsInRwanda(lat, lng)) {
      return fail(res, 'GPS is not accurate enough. Move outdoors and try again.', 400);
    }
    const [ride] = await query('SELECT * FROM rides WHERE id = ?', [req.params.id]);
    if (!ride) return fail(res, 'Ride not found', 404);
    if (Number(ride.passenger_id) !== Number(req.user.id)) {
      return fail(res, 'Only the passenger can share this location', 403);
    }
    if (!['requested', 'accepted', 'rider_arrived', 'in_progress'].includes(ride.status)) {
      return ok(res, { updated: false });
    }
    try {
      await query(
        `UPDATE rides SET passenger_lat = ?, passenger_lng = ?, passenger_location_at = NOW() WHERE id = ?`,
        [lat, lng, ride.id]
      );
    } catch {
      /* older databases */
    }
    try {
      const [last] = await query(
        `SELECT recorded_at FROM trip_gps WHERE ride_id = ? ORDER BY recorded_at DESC LIMIT 1`,
        [ride.id]
      );
      const lastAt = last?.recorded_at ? new Date(last.recorded_at).getTime() : 0;
      if (!lastAt || Date.now() - lastAt > 8000) {
        await query(`INSERT INTO trip_gps (ride_id, role, lat, lng) VALUES (?, 'passenger', ?, ?)`, [
          ride.id,
          lat,
          lng,
        ]);
      }
    } catch {
      /* trail optional until schema is applied */
    }
    const payload = {
      ride_id: ride.id,
      lat,
      lng,
      role: 'passenger',
      at: new Date().toISOString(),
    };
    const io = req.app.get('io');
    if (io) {
      io.to(`ride:${ride.id}`).emit('passenger:location', payload);
      // Admin live map — same ping as rider GPS on staff room
      io.to('staff').emit('passenger:location', payload);
    }
    return ok(res, { updated: true });
  } catch (err) {
    return fail(res, 'Failed to share location', 500);
  }
}

async function confirmArrival(req, res) {
  try {
    const [ride] = await query('SELECT * FROM rides WHERE id = ?', [req.params.id]);
    if (!ride) return fail(res, 'Ride not found', 404);
    const actor = await rideActor(req, ride);
    if (!actor.isStaff && !actor.isPassenger && !actor.isAssignedRider) {
      return fail(res, 'You cannot confirm this trip', 403);
    }
    const lived = req.body.lived_there === true || req.body.lived_there === 1 || req.body.lived_there === '1';
    const lat = Number(req.body.lat);
    const lng = Number(req.body.lng);
    try {
      await query(
        `UPDATE rides
         SET arrived_confirmed = ?, arrived_at = NOW(), arrived_lat = ?, arrived_lng = ?
         WHERE id = ?`,
        [lived ? 1 : 0, Number.isFinite(lat) ? lat : null, Number.isFinite(lng) ? lng : null, ride.id]
      );
    } catch (err) {
      return fail(res, 'Arrival save is not on the server yet. Upload the latest API.', 503);
    }
    const [updated] = await query(`${RIDE_LIST_SELECT} WHERE ri.id = ?`, [ride.id]);
    const io = req.app.get('io');
    if (io) io.to(`ride:${ride.id}`).emit('ride:updated', updated);
    return ok(res, { ride: updated }, lived ? 'Arrival saved' : 'Arrival not confirmed');
  } catch (err) {
    console.error('confirmArrival', err);
    return fail(res, 'Failed to save arrival', 500);
  }
}

async function sos(req, res) {
  try {
    const [ride] = await query('SELECT * FROM rides WHERE id = ?', [req.params.id]);
    if (!ride) return fail(res, 'Ride not found', 404);
    const actor = await rideActor(req, ride);
    if (!actor.isStaff && !actor.isPassenger && !actor.isAssignedRider) {
      return fail(res, 'You cannot send SOS for this trip', 403);
    }

    const role = req.user.role === 'rider' ? 'rider' : 'passenger';
    const lat = req.body.lat ?? null;
    const lng = req.body.lng ?? null;
    const note = req.body.note || 'SOS emergency';

    const result = await query(
      `INSERT INTO emergency_alerts (ride_id, user_id, role, lat, lng, note)
       VALUES (?, ?, ?, ?, ?, ?)`,
      [ride.id, req.user.id, role, lat, lng, note]
    );

    await notifyUser(
      ride.passenger_id,
      'SOS alert',
      `Emergency recorded for trip #${ride.id}`,
      'sos',
      { ride_id: ride.id, alert_id: result.insertId }
    );
    if (ride.rider_id) {
      const [ru] = await query('SELECT user_id FROM riders WHERE id = ?', [ride.rider_id]);
      if (ru) {
        await notifyUser(ru.user_id, 'SOS alert', `Emergency on trip #${ride.id}`, 'sos', {
          ride_id: ride.id,
        });
      }
    }

    const admins = await query(
      `SELECT id FROM users WHERE role IN ('admin', 'manager') AND is_active = 1`
    );
    for (const a of admins) {
      await notifyUser(a.id, 'SOS', `Trip #${ride.id} · ${role}`, 'sos', {
        ride_id: ride.id,
        alert_id: result.insertId,
        lat,
        lng,
      });
    }

    return ok(
      res,
      {
        alert: {
          id: result.insertId,
          ride_id: ride.id,
          pickup: { lat: ride.pickup_lat, lng: ride.pickup_lng, address: ride.pickup_address },
          destination: {
            lat: ride.dropoff_lat,
            lng: ride.dropoff_lng,
            address: ride.dropoff_address,
          },
          location: { lat, lng },
        },
      },
      'Emergency recorded'
    );
  } catch (err) {
    console.error('sos', err);
    return fail(res, 'Failed to record SOS', 500);
  }
}

async function exportMine(req, res) {
  try {
    const scope = {};
    if (req.user.role === 'rider') {
      const [rider] = await query('SELECT id FROM riders WHERE user_id = ?', [req.user.id]);
      if (!rider) return fail(res, 'Rider profile not found', 404);
      scope.riderId = rider.id;
    } else if (!['admin', 'manager'].includes(req.user.role)) {
      scope.passengerId = req.user.id;
    }
    const report = await buildReport('trips', req.query, scope);
    report.title = 'GENDA my trip history';
    return sendReport(res, report, req.query.format, `genda-my-trips-${Date.now()}`);
  } catch (err) {
    console.error('exportMine', err);
    return fail(res, 'Failed to generate trip report', 500);
  }
}

async function checkOfferTimeout(req, res) {
  try {
    const rideId = Number(req.params.id);
    const [ride] = await query(
      `SELECT id, passenger_id, rider_id, status, offer_expires_at, offer_status
       FROM rides WHERE id = ?`,
      [rideId]
    );
    if (!ride) return fail(res, 'Ride not found', 404);

    const isPassenger = Number(ride.passenger_id) === Number(req.user.id);
    const isStaff = ['admin', 'manager'].includes(req.user.role);
    if (!isPassenger && !isStaff) return fail(res, 'Not allowed', 403);

    if (
      ride.status === 'requested' &&
      ride.rider_id &&
      ride.offer_expires_at &&
      new Date(ride.offer_expires_at).getTime() <= Date.now()
    ) {
      await expireOffer(req.app, rideId, ride.rider_id);
    }

    const updated = await loadRideDetail(rideId);
    return ok(res, {
      ride: updated,
      timed_out: updated?.offer_status === 'expired' || (!updated?.rider_id && ride.rider_id),
    });
  } catch (err) {
    console.error('checkOfferTimeout', err);
    return fail(res, 'Failed to check offer timeout', 500);
  }
}

module.exports = {
  estimate,
  book,
  offerToRider,
  getRide,
  myRides,
  myStats,
  respond,
  updateStatus,
  rateRide,
  sos,
  pingLocation,
  confirmArrival,
  exportMine,
  checkOfferTimeout,
  estimateRules,
  bookRules,
  offerRules,
};
