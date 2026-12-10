const { body } = require('express-validator');
const { query } = require('../config/db');
const { ok, fail } = require('../utils/response');
const config = require('../config');
const { notifyUser } = require('../services/notificationService');
const {
  findNearbyRiders,
  updateRiderLocation,
  toPublicNearbyRider,
  countMatchableOnline,
  explainRiderVisibility,
  releaseExpiredOffersGlobal,
  isInRwanda,
} = require('../services/riderMatchingService');
const {
  enforceRiderEligibility,
  docsReady,
} = require('../services/riderEligibilityService');
const { publicUploadUrl } = require('../middlewares/upload');
const { getPaymentInstructions } = require('../services/paymentSettingsService');
const { emitRiderOffline, ensureActiveVehicle, releaseStuckOffers } = require('../services/riderOnlineService');

async function nearby(req, res) {
  try {
    const lat = Number(req.query.lat);
    const lng = Number(req.query.lng);
    let radius = Number(req.query.radius || 80);
    if (!Number.isFinite(radius) || radius <= 0) radius = 80;
    // Keep a useful floor so passengers still find motors across Kigali
    if (radius < 40) radius = 80;
    if (radius > 20000) radius = 20000;
    const motoType = req.query.moto_type || null;

    if (Number.isNaN(lat) || Number.isNaN(lng)) {
      return fail(res, 'lat and lng query params required', 400);
    }

    const excludeIds = [];
    let selfRiderId = null;
    if (req.user?.id) {
      const [me] = await query('SELECT id FROM riders WHERE user_id = ?', [req.user.id]);
      if (me?.id) {
        selfRiderId = me.id;
        excludeIds.push(me.id);
      }
    }

    await releaseExpiredOffersGlobal();

    // includeBusy: passengers see online free motors AND motors already on a trip
    const opts = { includeBusy: true };
    let riders = (await findNearbyRiders(lat, lng, radius, motoType, excludeIds, opts)).map(
      toPublicNearbyRider
    );
    // Widen across Rwanda (~country diameter) so a real On-duty moto always appears
    if (!riders.length) {
      riders = (await findNearbyRiders(lat, lng, 250, motoType, excludeIds, opts)).map(
        toPublicNearbyRider
      );
      if (riders.length) radius = 250;
    }
    // Last resort: any matchable pin worldwide (wrong emulator GPS still shows for booking tests)
    if (!riders.length) {
      riders = (await findNearbyRiders(lat, lng, 20000, motoType, excludeIds, opts)).map(
        toPublicNearbyRider
      );
      if (riders.length) radius = Math.max(radius, Math.ceil(riders[0].distanceKm || 0));
    }

    const available = riders.filter((r) => r.bookable);
    const onTrip = riders.filter((r) => r.on_trip);
    const onlineElsewhere = await countMatchableOnline(excludeIds);
    let emptyHint = null;
    if (!riders.length) {
      if (selfRiderId && onlineElsewhere === 0) {
        emptyHint = 'self_or_none';
      } else if (onlineElsewhere > 0) {
        emptyHint = 'online_but_far';
      } else {
        emptyHint = 'none_online';
      }
    }

    const farGps = riders.some((r) => !isInRwanda(r.current_lat, r.current_lng));

    return ok(res, {
      count: riders.length,
      available_count: available.length,
      on_trip_count: onTrip.length,
      riders,
      available_riders: available,
      on_trip_riders: onTrip,
      radius_km: radius,
      online_matchable: onlineElsewhere,
      empty_hint: emptyHint,
      self_excluded: !!selfRiderId,
      rider_gps_outside_rwanda: farGps,
      message: riders.length
        ? farGps
          ? 'Motors found. Some rider GPS pins look outside Rwanda — ask rider to enable real phone location.'
          : available.length
            ? `${available.length} online and free · ${onTrip.length} on a trip nearby`
            : `${onTrip.length} motor(s) online but currently on a trip — wait or widen search`
        : emptyHint === 'online_but_far'
          ? 'Motors are online but far from this pickup — move the pin or wait.'
          : emptyHint === 'self_or_none'
            ? 'No other motors nearby. If you are On duty, use a passenger account to test booking.'
            : 'No motors nearby right now.',
    });
  } catch (err) {
    console.error('nearby error', err);
    return fail(res, 'Failed to find nearby riders', 500);
  }
}

async function visibility(req, res) {
  try {
    const [rider] = await query('SELECT id FROM riders WHERE user_id = ?', [req.user.id]);
    if (!rider) return fail(res, 'Rider profile not found', 404);
    await releaseExpiredOffersGlobal();
    const info = await explainRiderVisibility(rider.id);
    return ok(res, info, info.message);
  } catch (err) {
    console.error('visibility', err);
    return fail(res, 'Failed to check visibility', 500);
  }
}

/** Public counts — no names/phones. Use to verify On-duty riders are matchable. */
async function presenceStats(req, res) {
  try {
    await releaseExpiredOffersGlobal();
    const [online] = await query(`SELECT COUNT(*) AS n FROM riders WHERE is_online = 1`);
    const [withGps] = await query(
      `SELECT COUNT(*) AS n FROM riders
       WHERE is_online = 1 AND current_lat IS NOT NULL AND current_lng IS NOT NULL`
    );
    const matchable = await countMatchableOnline([]);
    const nearby80 = await findNearbyRiders(-1.9441, 30.0619, 80, null, []);
    const nearestAll = await findNearbyRiders(-1.9441, 30.0619, 20000, null, []);
    const nearest = nearestAll[0] || null;
    const nearestKm = nearest?.distanceKm ?? null;
    const nearestInRwanda = nearest
      ? isInRwanda(nearest.current_lat, nearest.current_lng)
      : null;
    return ok(res, {
      api_fix: 'nearby-visibility-1.5.4',
      online: Number(online?.n || 0),
      with_gps: Number(withGps?.n || 0),
      matchable,
      nearby_kigali_sample: nearby80.length,
      nearest_km_from_kigali: nearestKm,
      nearest_in_rwanda: nearestInRwanda,
      tip:
        matchable === 0
          ? 'No matchable On-duty riders. Check verified + subscription + vehicle + GPS.'
          : !nearestInRwanda
            ? `Matchable rider GPS is outside Rwanda (~${nearestKm} km from Kigali). Rider must use real phone GPS in Rwanda.`
            : nearestKm != null && nearestKm > 80
              ? `Matchable rider is ~${nearestKm} km from central Kigali — still bookable; open Book with your live pickup.`
              : 'Matchable riders exist near Kigali — passengers should see them.',
    });
  } catch (err) {
    console.error('presenceStats', err);
    return fail(res, 'Failed to read presence', 500);
  }
}

async function setOnline(req, res) {
  try {
    const { is_online, lat, lng } = req.body;
    const [rider] = await query('SELECT * FROM riders WHERE user_id = ?', [req.user.id]);
    if (!rider) return fail(res, 'Rider profile not found', 404);

    if (is_online) {
      const gate = await enforceRiderEligibility(rider);
      if (!gate.ok) return fail(res, gate.reason, gate.code || 403);

      const forceDuty = Number(rider.admin_force_duty) === 1;
      const vehicle = await ensureActiveVehicle(rider.id);
      if (!vehicle || !String(vehicle.plate_number || '').trim()) {
        return fail(
          res,
          'Add your moto plate number in Documents before going on duty.',
          403
        );
      }
      // Admin force-duty may skip docs; verified riders need full required set
      if (!forceDuty && !docsReady(rider, vehicle)) {
        return fail(
          res,
          'Upload national ID, driving licence and insurance, then wait for admin approval before going on duty.',
          403
        );
      }
      if (lat == null || lng == null) {
        if (rider.current_lat != null && rider.current_lng != null) {
          // Allow On duty with last known pin when phone GPS is briefly unavailable
        } else {
          return fail(res, 'Allow phone GPS so passengers can find you while you are on duty.', 400);
        }
      }

      // Restore usable status if expiry is still valid (so passengers can see the rider)
      const status = String(rider.subscription_status || '').toLowerCase();
      if (status === 'suspended' || !status) {
        const restored = Number(rider.admin_free_access) === 1 ? 'active' : 'trial';
        await query(
          `UPDATE riders SET subscription_status = ? WHERE id = ? AND subscription_expires_at >= NOW()`,
          [restored, rider.id]
        );
        rider.subscription_status = restored;
      }

      await releaseStuckOffers(rider.id);
    }

    await query('UPDATE riders SET is_online = ? WHERE id = ?', [is_online ? 1 : 0, rider.id]);

    const useLat = lat != null ? Number(lat) : rider.current_lat != null ? Number(rider.current_lat) : null;
    const useLng = lng != null ? Number(lng) : rider.current_lng != null ? Number(rider.current_lng) : null;
    const hasGps = Number.isFinite(useLat) && Number.isFinite(useLng);
    if (hasGps && (is_online || (lat != null && lng != null))) {
      await updateRiderLocation(rider.id, useLat, useLng);
    } else if (is_online && rider.current_lat != null && rider.current_lng != null) {
      await query('UPDATE riders SET last_location_at = NOW() WHERE id = ?', [rider.id]);
    }

    const visibilityInfo = is_online
      ? await explainRiderVisibility(rider.id)
      : { visible: false, reasons: ['off_duty'], message: 'You are Off duty.' };
    const visible = !!visibilityInfo.visible;
    const gpsInRwanda = hasGps ? isInRwanda(useLat, useLng) : false;
    if (is_online && hasGps && !gpsInRwanda) {
      visibilityInfo.reasons = [...(visibilityInfo.reasons || []), 'gps_outside_rwanda'];
    }

    const io = req.app.get('io');
    if (io) {
      const room = io.sockets.adapter.rooms.get(`rider:${rider.id}`);
      if (room) {
        for (const socketId of room) {
          const s = io.sockets.sockets.get(socketId);
          if (!s) continue;
          if (is_online) s.join('riders:online');
          else s.leave('riders:online');
        }
      }
      const dutyPayload = {
        rider_id: rider.id,
        is_online: !!is_online,
        lat: hasGps ? useLat : null,
        lng: hasGps ? useLng : null,
        needs_gps: !!(is_online && !hasGps),
        visible_to_passengers: visible,
        hide_reasons: visibilityInfo.reasons || [],
      };
      io.emit('rider:status', dutyPayload);
      io.to(`rider:${rider.id}`).emit('rider:duty', dutyPayload);
    }

    const [fresh] = await query(
      `SELECT r.*, v.plate_number, v.moto_type, v.brand, v.model, v.color, v.id AS vehicle_id
       FROM riders r
       LEFT JOIN vehicles v ON v.id = (
         SELECT vv.id FROM vehicles vv WHERE vv.rider_id = r.id AND vv.is_active = 1
         ORDER BY vv.id DESC LIMIT 1
       )
       WHERE r.id = ?`,
      [rider.id]
    );

    const msg = !is_online
      ? 'You are Off duty.'
      : hasGps && !gpsInRwanda
        ? 'You are On duty, but GPS is outside Rwanda. Turn on real phone location in Rwanda so passengers can find you.'
        : visible
          ? 'You are On duty. Passengers nearby can see you.'
          : visibilityInfo.message ||
            'You are On duty, but passengers cannot see you yet — check GPS and try again.';

    return ok(
      res,
      {
        rider_id: rider.id,
        is_online: !!is_online,
        rider: fresh || { ...rider, is_online: is_online ? 1 : 0 },
        needs_gps: !!(is_online && !hasGps),
        gps_in_rwanda: gpsInRwanda,
        visible_to_passengers: visible && (!hasGps || gpsInRwanda),
        matchable: visible && (!hasGps || gpsInRwanda),
        hide_reasons: visibilityInfo.reasons || [],
      },
      msg
    );
  } catch (err) {
    console.error('setOnline', err);
    return fail(res, 'Failed to update rider status', 500);
  }
}

const locationRules = [
  body('lat').isFloat({ min: -90, max: 90 }),
  body('lng').isFloat({ min: -180, max: 180 }),
  body('ride_id').optional().isInt(),
  body('delivery_id').optional().isInt(),
];

async function updateLocation(req, res) {
  // Always soft-ack GPS — never 500 the browser console (rider stays usable)
  const soft = (extra = {}) => ok(res, { updated: false, soft: true, ...extra }, 'Location soft-acked');
  try {
    if (req.user?.role && req.user.role !== 'rider') {
      return soft({ reason: 'not_rider' });
    }

    const lat = Number(req.body?.lat);
    const lng = Number(req.body?.lng);
    if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
      return soft({ reason: 'bad_coords' });
    }

    const speedRaw = Number(req.body?.speed_kmh);
    const headingRaw = Number(req.body?.heading);
    const speed_kmh = Number.isFinite(speedRaw) ? speedRaw : null;
    const heading = Number.isFinite(headingRaw) ? headingRaw : null;
    const ride_id = req.body?.ride_id != null ? Number(req.body.ride_id) : null;
    const delivery_id = req.body?.delivery_id != null ? Number(req.body.delivery_id) : null;

    let rider;
    try {
      [rider] = await query('SELECT * FROM riders WHERE user_id = ?', [req.user.id]);
    } catch (dbErr) {
      console.warn('updateLocation rider lookup', dbErr?.message || dbErr);
      return soft({ reason: 'db' });
    }
    if (!rider) return soft({ reason: 'no_rider' });

    // Keep expired riders off the map automatically (never throw to client)
    if (Number(rider.is_online) === 1) {
      try {
        const gate = await enforceRiderEligibility(rider);
        if (!gate.ok) {
          await query('UPDATE riders SET is_online = 0 WHERE id = ?', [rider.id]).catch(() => {});
          try {
            emitRiderOffline(req.app.get('io'), rider.id);
          } catch {
            /* ignore */
          }
          // Still accept this GPS ping so the pin is fresh when they go On duty again
        }
      } catch (eligErr) {
        console.warn('updateLocation eligibility', eligErr?.message || eligErr);
      }
    }

    try {
      await updateRiderLocation(rider.id, lat, lng);
    } catch (locErr) {
      console.warn('updateLocation save', locErr?.message || locErr);
      return soft({ reason: 'save_failed' });
    }

    let activeRideId = Number.isFinite(ride_id) && ride_id > 0 ? ride_id : null;
    if (activeRideId) {
      try {
        const [assigned] = await query(
          `SELECT id FROM rides
           WHERE id = ? AND rider_id = ?
             AND status IN ('accepted', 'rider_arrived', 'in_progress')`,
          [activeRideId, rider.id]
        );
        activeRideId = assigned?.id || null;
      } catch {
        activeRideId = null;
      }
    }
    if (!activeRideId) {
      try {
        const [active] = await query(
          `SELECT id FROM rides
           WHERE rider_id = ?
             AND status IN ('accepted', 'rider_arrived', 'in_progress')
           ORDER BY id DESC LIMIT 1`,
          [rider.id]
        );
        activeRideId = active?.id || null;
      } catch {
        activeRideId = null;
      }
    }

    const deliveryIdSafe =
      Number.isFinite(delivery_id) && delivery_id > 0 ? delivery_id : null;

    if (activeRideId || deliveryIdSafe) {
      await query(
        `INSERT INTO ride_locations (ride_id, delivery_id, rider_id, lat, lng, speed_kmh, heading)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [activeRideId || null, deliveryIdSafe, rider.id, lat, lng, speed_kmh, heading]
      ).catch((insErr) => {
        console.warn('ride_locations insert', insErr?.message || insErr);
      });
    }

    try {
      const io = req.app.get('io');
      if (io) {
        const online = Number(rider.is_online) === 1;
        const payload = {
          rider_id: rider.id,
          lat,
          lng,
          ride_id: activeRideId || null,
          delivery_id: deliveryIdSafe,
          is_online: online,
          at: new Date().toISOString(),
        };
        if (activeRideId) {
          io.to(`ride:${activeRideId}`).emit('ride:location', payload);
          io.to(`ride:${activeRideId}`).emit('rider:location', payload);
        }
        if (online) {
          io.to('map:nearby').emit('rider:location', payload);
        }
        io.to('staff').emit('rider:location', payload);
      }
    } catch (ioErr) {
      console.warn('updateLocation emit', ioErr?.message || ioErr);
    }

    return ok(res, { updated: true, ride_id: activeRideId || null });
  } catch (err) {
    console.error(
      'updateLocation error',
      err?.message || err,
      err?.sqlMessage || '',
      err?.code || ''
    );
    try {
      return soft({ reason: 'exception' });
    } catch {
      if (!res.headersSent) {
        res.status(200).json({ success: true, message: 'Location soft-acked', data: { soft: true } });
      }
    }
  }
}

async function subscribe(req, res) {
  try {
    const [rider] = await query('SELECT * FROM riders WHERE user_id = ?', [req.user.id]);
    if (!rider) return fail(res, 'Rider profile not found', 404);
    if (!req.file) return fail(res, 'Upload payment proof (screenshot or PDF)', 400);

    const amount = config.pricing.riderMonthlyFee || 2000;
    const note = req.body?.note ? String(req.body.note).trim().slice(0, 255) : null;
    const proofUrl = publicUploadUrl(req.file.filename);

    // Cancel older pending subscription payments for this rider
    await query(
      `UPDATE payments
       SET status = 'failed', admin_note = 'Replaced by a newer proof upload'
       WHERE user_id = ? AND purpose = 'rider_subscription' AND status = 'pending'`,
      [req.user.id]
    );

    const result = await query(
      `INSERT INTO payments
       (user_id, amount, method, provider, purpose, status, proof_url, note)
       VALUES (?, ?, 'subscription', 'mtn', 'rider_subscription', 'pending', ?, ?)`,
      [req.user.id, amount, proofUrl, note]
    );

    await query(
      `UPDATE riders SET subscription_status = 'pending_payment' WHERE id = ?`,
      [rider.id]
    );

    const admins = await query(
      `SELECT id FROM users WHERE role IN ('admin','manager') AND is_active = 1`
    );
    for (const a of admins) {
      await notifyUser(
        a.id,
        'Subscription payment proof',
        `Rider #${rider.id} uploaded payment proof (${amount} RWF). Please confirm.`,
        'subscription_proof',
        { payment_id: result.insertId, rider_id: rider.id, user_id: req.user.id }
      );
    }

    await notifyUser(
      req.user.id,
      'Payment proof submitted',
      'Wait for admin to confirm your payment. You will go online automatically after confirmation (if verified).',
      'subscription',
      { payment_id: result.insertId }
    );

    return ok(
      res,
      {
        payment_id: result.insertId,
        amount,
        currency: 'RWF',
        status: 'pending',
        proof_url: proofUrl,
        payment_instructions: await getPaymentInstructions(),
      },
      'Payment proof uploaded. Waiting for admin confirmation.'
    );
  } catch (err) {
    console.error('subscribe error', err);
    return fail(res, err.message || 'Subscription proof upload failed', 500);
  }
}

async function subscriptionStatus(req, res) {
  try {
    const [rider] = await query('SELECT * FROM riders WHERE user_id = ?', [req.user.id]);
    if (!rider) return fail(res, 'Rider profile not found', 404);

    const [pending] = await query(
      `SELECT id, amount, status, proof_url, note, created_at, admin_note
       FROM payments
       WHERE user_id = ? AND purpose = 'rider_subscription'
       ORDER BY id DESC LIMIT 1`,
      [req.user.id]
    );

    return ok(res, {
      rider: {
        subscription_status: rider.subscription_status,
        subscription_expires_at: rider.subscription_expires_at,
        is_verified: rider.is_verified,
        is_online: rider.is_online,
      },
      latest_payment: pending || null,
      payment_instructions: await getPaymentInstructions(),
      amount: config.pricing.riderMonthlyFee || 2000,
    });
  } catch (err) {
    return fail(res, 'Failed to load subscription status', 500);
  }
}

const profileRules = [
  body('national_id').optional().isString(),
  body('license_number').optional().isString(),
  body('plate_number').optional().isString(),
  body('moto_info').optional().isString(),
  body('moto_type').optional().isIn(['fuel', 'electric', 'new']),
];

async function updateProfile(req, res) {
  try {
    const [rider] = await query('SELECT * FROM riders WHERE user_id = ?', [req.user.id]);
    if (!rider) return fail(res, 'Rider profile not found', 404);

    const [existingVehicle] = await query(
      'SELECT id, plate_number, moto_type FROM vehicles WHERE rider_id = ? AND is_active = 1 LIMIT 1',
      [rider.id]
    );

    const national_id =
      req.body.national_id != null ? String(req.body.national_id).trim() : rider.national_id;
    if (req.body.national_id != null && String(req.body.national_id).trim().length < 5) {
      return fail(res, 'National ID number is required and must be unique.', 400);
    }
    if (national_id) {
      const { findDuplicateAccount } = require('../utils/identity');
      const dup = await findDuplicateAccount({
        national_id,
        excludeUserId: req.user.id,
      });
      if (dup) return fail(res, dup.message, 409);
    }
    const license_number =
      req.body.license_number != null
        ? String(req.body.license_number).trim()
        : rider.license_number;
    const moto_info =
      req.body.moto_info != null ? String(req.body.moto_info).trim() : rider.moto_info;
    const plate =
      req.body.plate_number != null ? String(req.body.plate_number).trim().toUpperCase() : null;
    const moto_type = req.body.moto_type || existingVehicle?.moto_type || 'fuel';
    const canEditLocked = !rider.is_verified || Number(rider.profile_edit_access) === 1;
    const tryingLocked =
      req.body.national_id != null ||
      req.body.license_number != null ||
      req.body.plate_number != null ||
      req.body.moto_info != null ||
      req.body.moto_type != null;

    if (tryingLocked && !canEditLocked) {
      return fail(
        res,
        'Ask admin for access to change licence, plate, national ID or moto details.',
        403
      );
    }

    // Editing docs after approval requires re-review
    const wasVerified = !!rider.is_verified;
    const infoChanged =
      String(national_id || '') !== String(rider.national_id || '') ||
      String(license_number || '') !== String(rider.license_number || '') ||
      String(moto_info || '') !== String(rider.moto_info || '') ||
      (plate && plate !== String(existingVehicle?.plate_number || '').toUpperCase());

    if (wasVerified && infoChanged) {
      await query(
        `UPDATE riders
         SET national_id = ?, license_number = ?, moto_info = ?,
             is_verified = 0, is_online = 0, profile_edit_access = 0,
             profile_edit_requested_at = NULL,
             verification_note = 'Documents updated — awaiting admin re-approval'
         WHERE id = ?`,
        [national_id || null, license_number || null, moto_info || null, rider.id]
      );
    } else {
      await query(
        `UPDATE riders SET national_id = ?, license_number = ?, moto_info = ? WHERE id = ?`,
        [national_id || null, license_number || null, moto_info || null, rider.id]
      );
    }

    if (plate) {
      if (existingVehicle) {
        await query(
          'UPDATE vehicles SET plate_number = ?, moto_type = ? WHERE id = ?',
          [plate, moto_type, existingVehicle.id]
        );
      } else {
        await query(
          `INSERT INTO vehicles (rider_id, plate_number, moto_type, brand, model, color)
           VALUES (?, ?, ?, NULL, NULL, NULL)`,
          [rider.id, plate, moto_type]
        );
      }
    }

    const [updated] = await query(
      `SELECT r.*, v.plate_number, v.moto_type, v.brand, v.model, v.color, v.id AS vehicle_id
       FROM riders r
       LEFT JOIN vehicles v ON v.rider_id = r.id AND v.is_active = 1
       WHERE r.id = ?`,
      [rider.id]
    );

    return ok(res, { rider: updated }, 'Rider profile saved');
  } catch (err) {
    console.error('updateProfile', err);
    if (String(err.message || '').includes('Duplicate')) {
      return fail(res, 'This plate number is already registered', 409);
    }
    return fail(res, 'Failed to update rider profile', 500);
  }
}

async function requestEditAccess(req, res) {
  try {
    const [rider] = await query('SELECT * FROM riders WHERE user_id = ?', [req.user.id]);
    if (!rider) return fail(res, 'Rider profile not found', 404);

    if (Number(rider.profile_edit_access) === 1) {
      return ok(res, { rider, status: 'granted' }, 'Admin already allowed you to edit.');
    }
    if (rider.profile_edit_requested_at) {
      return ok(res, { rider, status: 'pending' }, 'Waiting for admin to allow edits.');
    }

    await query(
      `UPDATE riders
       SET profile_edit_requested_at = NOW(),
           profile_edit_note = 'Requested profile edit'
       WHERE id = ?`,
      [rider.id]
    );

    const [user] = await query('SELECT full_name, phone FROM users WHERE id = ?', [req.user.id]);
    const admins = await query(
      `SELECT id FROM users WHERE role IN ('admin','manager') AND is_active = 1`
    );
    for (const a of admins) {
      await notifyUser(
        a.id,
        'Rider asked to edit profile',
        `${user?.full_name || 'A rider'} (${user?.phone || ''}) asked to change locked profile details.`,
        'profile_edit',
        { rider_id: rider.id, user_id: req.user.id }
      );
    }

    const [updated] = await query('SELECT * FROM riders WHERE id = ?', [rider.id]);
    return ok(res, { rider: updated, status: 'pending' }, 'Request sent. Wait for admin approval.');
  } catch (err) {
    console.error('requestEditAccess', err);
    return fail(res, 'Failed to request edit access', 500);
  }
}

async function submitForApproval(req, res) {
  try {
    const [rider] = await query('SELECT * FROM riders WHERE user_id = ?', [req.user.id]);
    if (!rider) return fail(res, 'Rider profile not found', 404);

    const [vehicle] = await query(
      'SELECT * FROM vehicles WHERE rider_id = ? AND is_active = 1 LIMIT 1',
      [rider.id]
    );

    if (!docsReady(rider, vehicle)) {
      return fail(
        res,
        'Complete National ID, license, plate, and upload National ID + license photos before submitting.',
        400
      );
    }

    await query(
      `UPDATE riders
       SET is_verified = 0,
           verification_note = 'Submitted — waiting for admin approval'
       WHERE id = ?`,
      [rider.id]
    );

    const admins = await query(
      `SELECT id FROM users WHERE role IN ('admin','manager') AND is_active = 1`
    );
    for (const a of admins) {
      await notifyUser(
        a.id,
        'Rider documents ready',
        `Rider #${rider.id} submitted documents for approval.`,
        'verification',
        { rider_id: rider.id, user_id: req.user.id }
      );
    }

    await notifyUser(
      req.user.id,
      'Documents submitted',
      'Your documents are waiting for admin approval. You cannot go online until approved.',
      'verification',
      { rider_id: rider.id }
    );

    const [updated] = await query(
      `SELECT r.*, v.plate_number, v.moto_type, v.id AS vehicle_id
       FROM riders r
       LEFT JOIN vehicles v ON v.rider_id = r.id AND v.is_active = 1
       WHERE r.id = ?`,
      [rider.id]
    );

    return ok(
      res,
      { rider: updated, status: 'PENDING' },
      'Documents submitted. Waiting for admin approval.'
    );
  } catch (err) {
    console.error('submitForApproval', err);
    return fail(res, 'Failed to submit for approval', 500);
  }
}

module.exports = {
  nearby,
  visibility,
  presenceStats,
  setOnline,
  updateLocation,
  subscribe,
  subscriptionStatus,
  updateProfile,
  requestEditAccess,
  submitForApproval,
  locationRules,
  profileRules,
};
