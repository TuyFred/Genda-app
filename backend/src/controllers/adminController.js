const { query } = require('../config/db');
const { ok, fail } = require('../utils/response');
const { docsReady } = require('../services/riderEligibilityService');
const { tryAutoOnlineRider, emitRiderOffline } = require('../services/riderOnlineService');
const { createNotification, notifyUser } = require('../services/notificationService');
const { sendEmail } = require('../services/emailService');
const { riderVerifiedEmail } = require('../services/emailTemplates');
const { subscriptionActive, sqlDateFilter, parseRouteCoordinates } = require('../utils/helpers');
const { getPricing: loadPricingConfig, clampFareField, FARE_LIMITS, computeFairFare } = require('../services/pricingService');
const {
  getPaymentInstructions,
  updatePaymentSettings: savePaymentSettings,
} = require('../services/paymentSettingsService');
const { buildReport, sendReport } = require('../services/reportService');

async function dashboard(req, res) {
  try {
    const [[users]] = await Promise.all([
      query(`SELECT
        SUM(role = 'passenger') AS passengers,
        SUM(role = 'rider') AS riders,
        SUM(role = 'manager') AS managers,
        SUM(role = 'admin') AS admins,
        COUNT(*) AS total_users
        FROM users`),
    ]);

    const [[rides]] = await Promise.all([
      query(`SELECT
        COUNT(*) AS total_rides,
        SUM(status = 'completed') AS completed,
        SUM(status = 'cancelled') AS cancelled,
        SUM(status = 'in_progress') AS in_progress,
        SUM(status = 'requested') AS searching,
        SUM(status = 'accepted') AS accepted,
        SUM(status = 'rider_arrived') AS arrived,
        COALESCE(SUM(CASE WHEN status = 'completed' THEN final_price ELSE 0 END), 0) AS total_fares,
        COALESCE(SUM(CASE WHEN status = 'completed' THEN final_price ELSE 0 END), 0) AS revenue
        FROM rides`),
    ]);

    const [[earnings]] = await Promise.all([
      query(`SELECT COALESCE(SUM(total_earnings), 0) AS driver_earnings FROM riders`),
    ]);

    const [[deliveries]] = await Promise.all([
      query(`SELECT COUNT(*) AS total, SUM(status = 'delivered') AS delivered FROM deliveries`),
    ]);

    const [[online]] = await Promise.all([
      query(`SELECT COUNT(*) AS online_riders FROM riders WHERE is_online = 1`),
    ]);

    const [[pendingVerify]] = await Promise.all([
      query(`SELECT COUNT(*) AS pending FROM riders WHERE is_verified = 0`),
    ]);

    const [[sosCount]] = await Promise.all([
      query(`SELECT COUNT(*) AS open_sos FROM emergency_alerts WHERE created_at >= DATE_SUB(NOW(), INTERVAL 7 DAY)`),
    ]);

    const topRatedRiders = await query(
      `SELECT r.id, r.user_id, u.full_name, u.phone, r.rating_avg, r.total_rides, r.total_earnings
       FROM riders r
       JOIN users u ON u.id = r.user_id
       WHERE u.is_active = 1
       ORDER BY r.rating_avg DESC, r.total_rides DESC
       LIMIT 10`
    ).catch(() => []);
    const busiestRiders = await query(
      `SELECT r.id, r.user_id, u.full_name, u.phone, r.rating_avg, r.total_rides, r.total_earnings
       FROM riders r
       JOIN users u ON u.id = r.user_id
       WHERE u.is_active = 1
       ORDER BY r.total_rides DESC, r.rating_avg DESC
       LIMIT 10`
    ).catch(() => []);
    const frequentDestinations = await query(
      `SELECT dropoff_address AS place, COUNT(*) AS trips
       FROM rides
       WHERE status = 'completed' AND dropoff_address IS NOT NULL AND dropoff_address <> ''
       GROUP BY dropoff_address
       ORDER BY trips DESC
       LIMIT 15`
    ).catch(() => []);
    const frequentPassengers = await query(
      `SELECT pu.id, pu.full_name, pu.phone, COUNT(*) AS trips
       FROM rides ri
       JOIN users pu ON pu.id = ri.passenger_id
       WHERE ri.status = 'completed'
       GROUP BY pu.id, pu.full_name, pu.phone
       ORDER BY trips DESC
       LIMIT 15`
    ).catch(() => []);

    const totalFares = Number(rides?.total_fares || 0);
    const driverEarnings = Number(earnings?.driver_earnings || 0);

    return ok(res, {
      users: users || {},
      rides: rides || {},
      deliveries: deliveries || {},
      online_riders: online?.online_riders || 0,
      pending_verifications: pendingVerify?.pending || 0,
      open_sos: sosCount?.open_sos || 0,
      finances: {
        total_rides: Number(rides?.completed || 0),
        total_fares: totalFares,
        driver_earnings: driverEarnings,
        platform_revenue: 0,
        note: 'Cash to rider — platform does not take a cut from fares in this model',
      },
      insights: {
        top_rated_riders: topRatedRiders,
        busiest_riders: busiestRiders,
        frequent_destinations: frequentDestinations,
        frequent_passengers: frequentPassengers,
      },
      role: req.user.role,
      powers:
        req.user.role === 'admin'
          ? 'Admin has full control over users, pricing, riders, and managers.'
          : 'Manager can monitor operations; admin has superior powers.',
    });
  } catch (err) {
    console.error('admin dashboard error', err);
    return fail(res, 'Failed to load dashboard', 500);
  }
}

async function listUsers(req, res) {
  try {
    const users = await query(
      `SELECT id, full_name, phone, email, role, is_active, referral_count,
              subscription_plan, created_at
       FROM users ORDER BY created_at DESC LIMIT 200`
    );
    return ok(res, { users });
  } catch (err) {
    return fail(res, 'Failed to list users', 500);
  }
}

async function setUserActive(req, res) {
  try {
    if (req.user.role !== 'admin') {
      return fail(res, 'Only admin can activate/deactivate users', 403);
    }
    const { is_active } = req.body;
    await query('UPDATE users SET is_active = ? WHERE id = ?', [is_active ? 1 : 0, req.params.id]);
    return ok(res, {}, is_active ? 'User activated' : 'User suspended');
  } catch (err) {
    return fail(res, 'Failed to update user', 500);
  }
}

async function updatePricing(req, res) {
  try {
    if (!['admin', 'manager'].includes(req.user.role)) {
      return fail(res, 'Only admin or manager can update pricing', 403);
    }
    const {
      base_fare = 0,
      per_km = 59.28,
      per_km_intercity = 41.58,
      minimum_fare = 500,
      short_trip_km = 2,
      short_trip_fare = 500,
      night_fee_percent = 5,
      max_fare = 8000,
      night_start_hour = 1,
      night_end_hour = 5,
    } = req.body;

    const fair = {
      base_fare: clampFareField(base_fare, FARE_LIMITS.baseFare, 0),
      per_km: clampFareField(per_km, FARE_LIMITS.perKm, 59.28),
      per_km_intercity: clampFareField(per_km_intercity, FARE_LIMITS.perKm, 41.58),
      minimum_fare: clampFareField(minimum_fare, FARE_LIMITS.minimum, 500),
      short_trip_km: clampFareField(short_trip_km, [0.5, 20], 2),
      short_trip_fare: clampFareField(short_trip_fare, FARE_LIMITS.minimum, 500),
      night_fee_percent: clampFareField(night_fee_percent, FARE_LIMITS.night, 5),
      max_fare: clampFareField(max_fare, FARE_LIMITS.maxFare, 8000),
      night_start_hour: clampFareField(night_start_hour, FARE_LIMITS.nightHour, 1),
      night_end_hour: clampFareField(night_end_hour, FARE_LIMITS.nightHour, 5),
    };

    await query(`UPDATE pricing_config SET is_active = 0 WHERE is_active = 1`);
    try {
      await query(
        `INSERT INTO pricing_config
         (name, base_fare, per_km, per_minute, minimum_fare, max_fare, night_fee_percent,
          night_start_hour, night_end_hour, per_km_intercity, short_trip_km, short_trip_fare, is_active)
         VALUES ('custom', ?, ?, 0, ?, ?, ?, ?, ?, ?, ?, ?, 1)`,
        [
          fair.base_fare,
          fair.per_km,
          fair.minimum_fare,
          fair.max_fare,
          fair.night_fee_percent,
          fair.night_start_hour,
          fair.night_end_hour,
          fair.per_km_intercity,
          fair.short_trip_km,
          fair.short_trip_fare,
        ]
      );
    } catch {
      try {
        await query(
          `INSERT INTO pricing_config
           (name, base_fare, per_km, per_minute, minimum_fare, max_fare, night_fee_percent,
            night_start_hour, night_end_hour, is_active)
           VALUES ('custom', ?, ?, 0, ?, ?, ?, ?, ?, 1)`,
          [
            fair.base_fare,
            fair.per_km,
            fair.minimum_fare,
            fair.max_fare,
            fair.night_fee_percent,
            fair.night_start_hour,
            fair.night_end_hour,
          ]
        );
      } catch {
        await query(
          `INSERT INTO pricing_config
           (name, base_fare, per_km, per_minute, minimum_fare, max_fare, night_fee_percent, is_active)
           VALUES ('custom', ?, ?, 0, ?, ?, ?, 1)`,
          [fair.base_fare, fair.per_km, fair.minimum_fare, fair.max_fare, fair.night_fee_percent]
        );
      }
    }

    const pricing = await loadPricingConfig();
    const examples = [1, 2, 3, 5, 8, 10, 15].map((km) => ({
      km,
      fare: computeFairFare(pricing, km, { intercity: false }).estimatedPrice,
      fare_intercity: computeFairFare(pricing, km, { intercity: true }).estimatedPrice,
    }));

    return ok(
      res,
      { pricing, examples },
      'Pricing saved — passenger fares use these rates immediately'
    );
  } catch (err) {
    console.error('updatePricing', err?.message || err);
    return fail(res, 'Failed to update pricing', 500);
  }
}

async function verifyRider(req, res) {
  try {
    const isVerified = req.body.is_verified ? 1 : 0;
    const note = req.body.note || null;
    const [rider] = await query('SELECT * FROM riders WHERE id = ?', [req.params.id]);
    if (!rider) return fail(res, 'Rider not found', 404);

    if (isVerified) {
      const [vehicle] = await query(
        'SELECT * FROM vehicles WHERE rider_id = ? AND is_active = 1 LIMIT 1',
        [rider.id]
      );
      if (!docsReady(rider, vehicle)) {
        return fail(
          res,
          'Cannot approve: rider must submit National ID, driving licence, insurance document, plate, and photos first. Moto papers are optional.',
          400
        );
      }
    } else {
      await query('UPDATE riders SET is_online = 0 WHERE id = ?', [rider.id]);
    }

    const verificationNote = note || (isVerified ? 'Approved by admin' : 'Rejected / revoked by admin');
    let trialEnd = rider.subscription_expires_at || null;

    if (isVerified) {
      const alreadyPaid =
        rider.subscription_status === 'active' && subscriptionActive(rider.subscription_expires_at);
      if (!rider.is_verified && !alreadyPaid) {
        trialEnd = new Date();
        trialEnd.setDate(trialEnd.getDate() + 14);
        await query(
          `UPDATE riders
           SET is_verified = 1,
               verification_note = ?,
               subscription_status = 'trial',
               subscription_expires_at = ?,
               expiry_notified_at = NULL
           WHERE id = ?`,
          [verificationNote, trialEnd, req.params.id]
        );
        try {
          await query(
            `UPDATE users SET free_until = ?, expiry_notified_at = NULL WHERE id = ?`,
            [trialEnd, rider.user_id]
          );
        } catch {
          await query(`UPDATE users SET free_until = ? WHERE id = ?`, [trialEnd, rider.user_id]).catch(
            () => {}
          );
        }
      } else {
        await query('UPDATE riders SET is_verified = 1, verification_note = ? WHERE id = ?', [
          verificationNote,
          req.params.id,
        ]);
      }
    } else {
      try {
        await query(
          `UPDATE riders
           SET is_verified = 0, is_online = 0, admin_force_duty = 0, verification_note = ?
           WHERE id = ?`,
          [verificationNote, req.params.id]
        );
      } catch {
        await query('UPDATE riders SET is_verified = 0, verification_note = ? WHERE id = ?', [
          verificationNote,
          req.params.id,
        ]);
      }
    }

    if (rider.user_id) {
      const [user] = await query(
        'SELECT id, full_name, email FROM users WHERE id = ?',
        [rider.user_id]
      );
      const title = isVerified ? 'Account verified' : 'Verification not approved';
      const body = isVerified
        ? 'Your documents were approved. You are On duty when eligible — open GENDA with GPS so passengers can see you. Your free trial is active.'
        : note || 'Your rider account is not approved. Update documents in your portal.';
      await createNotification(rider.user_id, title, body, 'verification', {
        is_verified: isVerified,
      });

      if (isVerified && user?.email) {
        try {
          const mail = riderVerifiedEmail({
            name: user.full_name,
            trialEnd,
            fee: config.pricing.riderMonthlyFee,
          });
          await sendEmail({
            to: user.email,
            subject: mail.subject,
            html: mail.html,
            text: mail.text,
          });
        } catch (err) {
          console.warn('Rider verification email failed', err.message || err);
        }
      }
    }

    if (isVerified) {
      // Full verify replaces temporary admin force-duty
      try {
        await query(`UPDATE riders SET admin_force_duty = 0 WHERE id = ?`, [req.params.id]);
      } catch {
        /* column may not exist yet */
      }
      const io = req.app.get('io');
      // Auto On duty when docs complete + approved — passengers nearby can see them with GPS
      await tryAutoOnlineRider(Number(req.params.id), { io, requireGps: false });
    }

    return ok(res, {}, 'Rider verification updated');
  } catch (err) {
    return fail(res, 'Failed to verify rider', 500);
  }
}

async function setRiderEditAccess(req, res) {
  try {
    const granted = req.body.granted === true || req.body.granted === 1 || req.body.granted === '1';
    const note = req.body.note || (granted ? 'Edit access granted' : 'Edit access denied');
    const [rider] = await query('SELECT * FROM riders WHERE id = ?', [req.params.id]);
    if (!rider) return fail(res, 'Rider not found', 404);

    await query(
      `UPDATE riders
       SET profile_edit_access = ?,
           profile_edit_requested_at = NULL,
           profile_edit_note = ?
       WHERE id = ?`,
      [granted ? 1 : 0, note, rider.id]
    );

    if (rider.user_id) {
      await notifyUser(
        rider.user_id,
        granted ? 'You can edit your profile' : 'Edit request denied',
        granted
          ? 'An administrator allowed you to update name, licence, plate or documents. Save your changes, then wait for approval.'
          : note || 'An administrator did not allow this profile change.',
        'profile_edit',
        { rider_id: rider.id, granted: granted ? 1 : 0 }
      );
    }

    return ok(res, { granted: granted ? 1 : 0 }, granted ? 'Edit access granted' : 'Edit access denied');
  } catch (err) {
    console.error('setRiderEditAccess', err);
    return fail(res, 'Failed to update edit access', 500);
  }
}

async function listRides(req, res) {
  try {
    const { live } = req.query;
    let sql = `SELECT ri.*, pu.full_name AS passenger_name, pu.phone AS passenger_phone,
              ru.full_name AS rider_name, ru.phone AS rider_phone
       FROM rides ri
       JOIN users pu ON pu.id = ri.passenger_id
       LEFT JOIN riders rd ON rd.id = ri.rider_id
       LEFT JOIN users ru ON ru.id = rd.user_id`;
    if (live === '1') {
      sql += ` WHERE ri.status IN ('requested','accepted','rider_arrived','in_progress')`;
    }
    sql += ` ORDER BY ri.created_at DESC LIMIT 100`;
    const rides = await query(sql);
    return ok(res, { rides });
  } catch (err) {
    return fail(res, 'Failed to list rides', 500);
  }
}

async function listRiders(req, res) {
  try {
    const riders = await query(
      `SELECT r.*, u.full_name, u.phone, u.is_active, u.avatar_url,
              v.plate_number, v.moto_type, v.brand, v.model, v.color
       FROM riders r
       JOIN users u ON u.id = r.user_id
       LEFT JOIN vehicles v ON v.rider_id = r.id AND v.is_active = 1
       ORDER BY r.is_verified ASC, r.updated_at DESC LIMIT 200`
    );
    return ok(res, { riders });
  } catch (err) {
    return fail(res, 'Failed to list riders', 500);
  }
}

async function liveMap(req, res) {
  try {
    const riders = await query(
      `SELECT r.id AS rider_id, r.is_online, r.is_verified, r.current_lat, r.current_lng,
              r.last_location_at, r.rating_avg, r.subscription_status, r.subscription_expires_at,
              u.full_name, u.phone, u.avatar_url,
              v.plate_number, v.moto_type, v.brand, v.model, v.color,
              (SELECT status FROM rides ri
               WHERE ri.rider_id = r.id
                 AND (
                   ri.status IN ('accepted','rider_arrived','in_progress')
                   OR (
                     ri.status = 'requested'
                     AND ri.offer_expires_at IS NOT NULL
                     AND ri.offer_expires_at > NOW()
                   )
                 )
               ORDER BY FIELD(ri.status,'in_progress','rider_arrived','accepted','requested'), ri.created_at DESC
               LIMIT 1) AS active_status,
              (SELECT ri.id FROM rides ri
               WHERE ri.rider_id = r.id
                 AND (
                   ri.status IN ('accepted','rider_arrived','in_progress')
                   OR (
                     ri.status = 'requested'
                     AND ri.offer_expires_at IS NOT NULL
                     AND ri.offer_expires_at > NOW()
                   )
                 )
               ORDER BY FIELD(ri.status,'in_progress','rider_arrived','accepted','requested'), ri.created_at DESC
               LIMIT 1) AS active_ride_id,
              (SELECT ri.offer_status FROM rides ri
               WHERE ri.rider_id = r.id
                 AND ri.status = 'requested'
                 AND ri.offer_expires_at IS NOT NULL
                 AND ri.offer_expires_at > NOW()
               ORDER BY ri.created_at DESC LIMIT 1) AS active_offer_status,
              TIMESTAMPDIFF(SECOND, r.last_location_at, NOW()) AS location_age_seconds
       FROM riders r
       JOIN users u ON u.id = r.user_id AND IFNULL(u.is_active, 1) = 1
       LEFT JOIN vehicles v ON v.id = (
         SELECT vv.id FROM vehicles vv
         WHERE vv.rider_id = r.id AND vv.is_active = 1
         ORDER BY vv.id DESC LIMIT 1
       )
       WHERE r.is_verified = 1
          OR r.is_online = 1
          OR (r.current_lat IS NOT NULL AND r.current_lng IS NOT NULL)
       ORDER BY r.is_online DESC, r.last_location_at DESC`
    );

    const mapped = riders.map((r) => {
      let map_status = 'offline';
      let busy = false;
      if (!r.is_online) {
        map_status = 'offline';
      } else if (r.active_status === 'in_progress') {
        map_status = 'on_trip';
        busy = true;
      } else if (r.active_status === 'accepted' || r.active_status === 'rider_arrived') {
        map_status = 'approaching';
        busy = true;
      } else if (r.active_status === 'requested') {
        map_status = 'offer_pending';
        busy = true;
      } else if (r.is_online) {
        map_status = 'available';
      }

      const ageSec = r.location_age_seconds != null ? Number(r.location_age_seconds) : null;
      let location_freshness = 'unknown';
      if (ageSec == null || Number.isNaN(ageSec)) location_freshness = 'never';
      else if (ageSec <= 60) location_freshness = 'live';
      else if (ageSec <= 300) location_freshness = 'recent';
      else if (ageSec <= 1800) location_freshness = 'stale';
      else location_freshness = 'old';

      const color =
        map_status === 'available'
          ? 'green'
          : map_status === 'on_trip'
            ? 'blue'
            : map_status === 'approaching'
              ? 'yellow'
              : map_status === 'offer_pending'
                ? 'orange'
                : 'gray';

      const hasGps =
        r.current_lat != null &&
        r.current_lng != null &&
        Number.isFinite(Number(r.current_lat)) &&
        Number.isFinite(Number(r.current_lng));

      return {
        ...r,
        map_status,
        busy,
        free: Number(r.is_online) === 1 && !busy,
        has_gps: hasGps,
        needs_gps: Number(r.is_online) === 1 && !hasGps,
        on_duty: Number(r.is_online) === 1,
        location_freshness,
        location_age_seconds: ageSec,
        color,
      };
    });

    const onlineCount = mapped.filter((r) => Number(r.is_online) === 1).length;
    const freeCount = mapped.filter((r) => r.free).length;
    const busyCount = mapped.filter((r) => r.busy && Number(r.is_online) === 1).length;
    const withGps = mapped.filter((r) => r.has_gps).length;
    const onDutyWithGps = mapped.filter((r) => r.on_duty && r.has_gps).length;
    const needsGps = mapped.filter((r) => r.needs_gps).length;

    let liveTrips = [];
    try {
      liveTrips = await query(
        `SELECT ri.id, ri.status, ri.offer_status, ri.offer_expires_at, ri.search_expires_at,
                ri.created_at, ri.accepted_at, ri.started_at, ri.completed_at,
                ri.pickup_lat, ri.pickup_lng, ri.dropoff_lat, ri.dropoff_lng,
                ri.pickup_address, ri.dropoff_address, ri.estimated_price, ri.route_coordinates,
                ri.planned_route_coordinates, ri.passenger_lat, ri.passenger_lng,
                ri.passenger_location_at, ri.actual_duration_seconds,
                pu.full_name AS passenger_name, pu.phone AS passenger_phone,
                ru.full_name AS rider_name, ru.phone AS rider_phone,
                rd.current_lat AS rider_lat, rd.current_lng AS rider_lng, rd.id AS rider_id,
                TIMESTAMPDIFF(SECOND, NOW(), ri.offer_expires_at) AS offer_seconds_left
         FROM rides ri
         JOIN users pu ON pu.id = ri.passenger_id
         LEFT JOIN riders rd ON rd.id = ri.rider_id
         LEFT JOIN users ru ON ru.id = rd.user_id
         WHERE ri.status IN ('requested','accepted','rider_arrived','in_progress')
         ORDER BY
           FIELD(ri.status,'requested','accepted','rider_arrived','in_progress'),
           ri.created_at DESC
         LIMIT 80`
      );
    } catch {
      liveTrips = await query(
        `SELECT ri.id, ri.status, ri.pickup_lat, ri.pickup_lng, ri.dropoff_lat, ri.dropoff_lng,
                ri.pickup_address, ri.dropoff_address, ri.estimated_price, ri.created_at,
                pu.full_name AS passenger_name, ru.full_name AS rider_name
         FROM rides ri
         JOIN users pu ON pu.id = ri.passenger_id
         LEFT JOIN riders rd ON rd.id = ri.rider_id
         LEFT JOIN users ru ON ru.id = rd.user_id
         WHERE ri.status IN ('requested','accepted','rider_arrived','in_progress')
         ORDER BY ri.created_at DESC LIMIT 80`
      );
    }

    liveTrips = liveTrips.map((tr) => {
      const offerStatus = String(tr.offer_status || '').toLowerCase();
      let request_label = 'active';
      if (tr.status === 'requested' && tr.rider_id && (offerStatus === 'pending' || !offerStatus)) {
        request_label = 'waiting_reply';
      } else if (tr.status === 'requested' && !tr.rider_id) {
        request_label = 'needs_another_rider';
      } else if (tr.status === 'accepted' || tr.status === 'rider_arrived') {
        request_label = 'rider_coming';
      } else if (tr.status === 'in_progress') {
        request_label = 'carrying_passenger';
      }
      return {
        ...tr,
        route_coordinates: parseRouteCoordinates(tr.route_coordinates),
        planned_route_coordinates: parseRouteCoordinates(tr.planned_route_coordinates),
        request_label,
        unanswered: tr.status === 'requested' && !!tr.rider_id,
      };
    });

    const pendingOffers = liveTrips.filter((t) => t.unanswered).length;
    const awaitingRiderPick = liveTrips.filter((t) => t.request_label === 'needs_another_rider').length;
    const offlineCount = mapped.filter((r) => Number(r.is_online) !== 1).length;
    const bookedCount = liveTrips.filter((t) => t.status === 'requested').length;
    const onTripCount = liveTrips.filter((t) =>
      ['accepted', 'rider_arrived', 'in_progress'].includes(t.status)
    ).length;

    // Recently ended — careful history for ops board (last 2 hours)
    let recentEnded = [];
    try {
      recentEnded = await query(
        `SELECT ri.id, ri.status, ri.created_at, ri.accepted_at, ri.started_at, ri.completed_at,
                ri.pickup_lat, ri.pickup_lng, ri.dropoff_lat, ri.dropoff_lng,
                ri.pickup_address, ri.dropoff_address, ri.estimated_price, ri.final_price,
                ri.route_coordinates, ri.planned_route_coordinates, ri.actual_duration_seconds,
                pu.full_name AS passenger_name, pu.phone AS passenger_phone,
                ru.full_name AS rider_name, ru.phone AS rider_phone, rd.id AS rider_id
         FROM rides ri
         JOIN users pu ON pu.id = ri.passenger_id
         LEFT JOIN riders rd ON rd.id = ri.rider_id
         LEFT JOIN users ru ON ru.id = rd.user_id
         WHERE ri.status IN ('completed', 'cancelled', 'no_rider')
           AND COALESCE(ri.completed_at, ri.updated_at, ri.created_at) >= (NOW() - INTERVAL 2 HOUR)
         ORDER BY COALESCE(ri.completed_at, ri.updated_at, ri.created_at) DESC
         LIMIT 40`
      );
      recentEnded = recentEnded.map((tr) => ({
        ...tr,
        route_coordinates: parseRouteCoordinates(tr.route_coordinates),
        planned_route_coordinates: parseRouteCoordinates(tr.planned_route_coordinates),
        request_label: tr.status === 'completed' ? 'ended' : tr.status,
        unanswered: false,
        ended: true,
      }));
    } catch {
      recentEnded = [];
    }

    return ok(res, {
      riders: mapped,
      live_trips: liveTrips,
      recent_ended: recentEnded,
      online_count: onlineCount,
      offline_count: offlineCount,
      free_count: freeCount,
      busy_count: busyCount,
      booked_count: bookedCount,
      on_trip_count: onTripCount,
      ended_count: recentEnded.filter((t) => t.status === 'completed').length,
      pending_offers: pendingOffers,
      awaiting_another_rider: awaitingRiderPick,
      with_gps_count: withGps,
      on_duty_with_gps: onDutyWithGps,
      needs_gps_count: needsGps,
      total_tracked: mapped.length,
    });
  } catch (err) {
    console.error('liveMap', err);
    return fail(res, 'Failed to load live map', 500);
  }
}

/** Admin/manager: force a rider Off duty (still keeps account; passengers stop seeing them). */
async function forceRiderOffline(req, res) {
  try {
    const riderId = Number(req.params.id);
    if (!riderId) return fail(res, 'Rider id required', 400);
    const [rider] = await query(
      `SELECT r.id, r.is_online, u.full_name
       FROM riders r JOIN users u ON u.id = r.user_id WHERE r.id = ?`,
      [riderId]
    );
    if (!rider) return fail(res, 'Rider not found', 404);

    // Stop this motor: Off duty + clear temporary force-duty so they stay off until admin Put On duty again
    await query(
      `UPDATE riders SET is_online = 0, admin_force_duty = 0 WHERE id = ?`,
      [riderId]
    );
    emitRiderOffline(req.app.get('io'), riderId);

    return ok(
      res,
      { rider_id: riderId, is_online: false, admin_force_duty: 0, full_name: rider.full_name },
      `${rider.full_name || 'Rider'} is now Off duty (stopped by admin)`
    );
  } catch (err) {
    console.error('forceRiderOffline', err);
    return fail(res, 'Failed to force rider offline', 500);
  }
}

/**
 * Admin/manager: Put rider On duty — works before document verification (force duty).
 * Uses last GPS if available so passengers can see them; otherwise marks online
 * and waits for the rider app to send GPS.
 */
async function forceRiderOnline(req, res) {
  try {
    const riderId = Number(req.params.id);
    if (!riderId) return fail(res, 'Rider id required', 400);

    const lat = req.body?.lat != null ? Number(req.body.lat) : null;
    const lng = req.body?.lng != null ? Number(req.body.lng) : null;
    const result = await tryAutoOnlineRider(riderId, {
      lat: Number.isFinite(lat) ? lat : null,
      lng: Number.isFinite(lng) ? lng : null,
      io: req.app.get('io'),
      requireGps: false,
      forced: true,
    });

    if (!result.ok) {
      return fail(res, result.reason || 'Cannot put rider On duty', 403);
    }

    const [fresh] = await query(
      `SELECT r.id AS rider_id, r.is_online, r.is_verified, r.current_lat, r.current_lng,
              r.last_location_at, r.subscription_status, r.subscription_expires_at,
              u.full_name, u.phone,
              v.plate_number
       FROM riders r
       JOIN users u ON u.id = r.user_id
       LEFT JOIN vehicles v ON v.id = (
         SELECT vv.id FROM vehicles vv WHERE vv.rider_id = r.id AND vv.is_active = 1
         ORDER BY vv.id DESC LIMIT 1
       )
       WHERE r.id = ?`,
      [riderId]
    );

    const msg = result.visibleToPassengers
      ? `${fresh?.full_name || 'Rider'} is On duty — passengers can see them`
      : `${fresh?.full_name || 'Rider'} is On duty — ask them to open the app with GPS so passengers can see them`;

    return ok(
      res,
      {
        rider: fresh,
        is_online: true,
        needs_gps: !!result.needsGps,
        visible_to_passengers: !!result.visibleToPassengers,
        matchable: !!result.matchable,
        released_offers: result.releasedOffers || 0,
      },
      msg
    );
  } catch (err) {
    console.error('forceRiderOnline', err);
    return fail(res, 'Failed to put rider On duty', 500);
  }
}

async function listSos(req, res) {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 10));
    const offset = (page - 1) * limit;
    const q = String(req.query.q || '').trim();
    const params = [];
    let where = '1=1';
    if (q) {
      where += ' AND (u.full_name LIKE ? OR u.phone LIKE ? OR IFNULL(e.note,"") LIKE ?)';
      const like = `%${q}%`;
      params.push(like, like, like);
    }
    const dates = sqlDateFilter(req.query, 'e.created_at');
    where += dates.sql;
    params.push(...dates.params);
    const [{ total }] = await query(
      `SELECT COUNT(*) AS total FROM emergency_alerts e JOIN users u ON u.id = e.user_id WHERE ${where}`,
      params
    );
    const alerts = await query(
      `SELECT e.*, u.full_name, u.phone, u.role AS user_role,
              ri.pickup_address, ri.dropoff_address, ri.status AS ride_status
       FROM emergency_alerts e
       JOIN users u ON u.id = e.user_id
       LEFT JOIN rides ri ON ri.id = e.ride_id
       WHERE ${where}
       ORDER BY e.created_at DESC
       LIMIT ${Number(limit)} OFFSET ${Number(offset)}`,
      params
    );
    return ok(res, {
      alerts,
      page,
      limit,
      total: Number(total) || 0,
      pages: Math.max(1, Math.ceil((Number(total) || 0) / limit)),
    });
  } catch (err) {
    return fail(res, 'Failed to load SOS alerts', 500);
  }
}

async function listComplaints(req, res) {
  try {
    const page = Math.max(1, parseInt(req.query.page, 10) || 1);
    const limit = Math.min(50, Math.max(1, parseInt(req.query.limit, 10) || 10));
    const offset = (page - 1) * limit;
    const q = String(req.query.q || '').trim();
    const params = [];
    let where = '1=1';
    if (q) {
      where += ' AND (u.full_name LIKE ? OR u.phone LIKE ? OR IFNULL(c.subject,"") LIKE ? OR IFNULL(c.body,"") LIKE ?)';
      const like = `%${q}%`;
      params.push(like, like, like, like);
    }
    const dates = sqlDateFilter(req.query, 'c.created_at');
    where += dates.sql;
    params.push(...dates.params);
    const [{ total }] = await query(
      `SELECT COUNT(*) AS total FROM complaints c JOIN users u ON u.id = c.user_id WHERE ${where}`,
      params
    );
    const complaints = await query(
      `SELECT c.*, u.full_name, u.phone, u.role
       FROM complaints c
       JOIN users u ON u.id = c.user_id
       WHERE ${where}
       ORDER BY c.created_at DESC
       LIMIT ${Number(limit)} OFFSET ${Number(offset)}`,
      params
    );
    return ok(res, {
      complaints,
      page,
      limit,
      total: Number(total) || 0,
      pages: Math.max(1, Math.ceil((Number(total) || 0) / limit)),
    });
  } catch (err) {
    return fail(res, 'Failed to load complaints', 500);
  }
}

async function createComplaint(req, res) {
  try {
    const { subject, body: message, ride_id } = req.body;
    if (!subject || !message) return fail(res, 'subject and body required', 400);
    const result = await query(
      `INSERT INTO complaints (user_id, ride_id, subject, body, status)
       VALUES (?, ?, ?, ?, 'open')`,
      [req.user.id, ride_id || null, subject, message]
    );
    const admins = await query(
      `SELECT id FROM users WHERE role IN ('admin','manager') AND is_active = 1`
    );
    for (const a of admins) {
      await query(
        `INSERT INTO notifications (user_id, title, body, type, data_json)
         VALUES (?, 'New complaint', ?, 'complaint', ?)`,
        [a.id, subject, JSON.stringify({ complaint_id: result.insertId })]
      );
    }
    return ok(res, { id: result.insertId }, 'Complaint submitted', 201);
  } catch (err) {
    console.error('createComplaint', err);
    return fail(res, 'Failed to submit complaint', 500);
  }
}

async function resolveComplaint(req, res) {
  try {
    const { status = 'resolved', admin_note } = req.body;
    await query(`UPDATE complaints SET status = ?, admin_note = ?, resolved_at = NOW() WHERE id = ?`, [
      status,
      admin_note || null,
      req.params.id,
    ]);
    return ok(res, {}, 'Complaint updated');
  } catch (err) {
    return fail(res, 'Failed to update complaint', 500);
  }
}

async function getPricing(req, res) {
  try {
    const pricing = await loadPricingConfig();
    const examples = [1, 2, 3, 5, 8, 10].map((km) => ({
      km,
      fare: computeFairFare(pricing, km).estimatedPrice,
    }));
    return ok(res, { pricing: pricing || null, examples });
  } catch (err) {
    return fail(res, 'Failed to load pricing', 500);
  }
}

async function listSubscriptionPayments(req, res) {
  try {
    const status = req.query.status || 'pending';
    const payments = await query(
      `SELECT p.*, u.full_name, u.phone, u.email,
              r.id AS rider_id, r.is_verified, r.is_online, r.subscription_status,
              r.subscription_expires_at
       FROM payments p
       JOIN users u ON u.id = p.user_id
       LEFT JOIN riders r ON r.user_id = p.user_id
       WHERE p.purpose = 'rider_subscription'
         AND (? = 'all' OR p.status = ?)
       ORDER BY
         CASE WHEN p.status = 'pending' THEN 0 ELSE 1 END,
         p.created_at DESC
       LIMIT 100`,
      [status, status]
    );
    return ok(res, { payments });
  } catch (err) {
    console.error('listSubscriptionPayments', err);
    return fail(res, 'Failed to list subscription payments', 500);
  }
}

async function confirmSubscriptionPayment(req, res) {
  try {
    const paymentId = req.params.id;
    const approve = req.body.approve !== false && req.body.approve !== 0;
    const adminNote = req.body.admin_note ? String(req.body.admin_note).trim() : null;

    const [payment] = await query(
      `SELECT * FROM payments WHERE id = ? AND purpose = 'rider_subscription'`,
      [paymentId]
    );
    if (!payment) return fail(res, 'Payment not found', 404);
    if (payment.status !== 'pending') {
      return fail(res, 'This payment was already reviewed', 400);
    }

    const [rider] = await query('SELECT * FROM riders WHERE user_id = ?', [payment.user_id]);
    if (!rider) return fail(res, 'Rider profile not found', 404);

    if (!approve) {
      await query(
        `UPDATE payments
         SET status = 'failed', reviewed_by = ?, reviewed_at = NOW(), admin_note = ?
         WHERE id = ?`,
        [req.user.id, adminNote || 'Payment proof rejected', paymentId]
      );
      await query(
        `UPDATE riders SET subscription_status = 'suspended' WHERE id = ?`,
        [rider.id]
      );
      await notifyUser(
        payment.user_id,
        'Payment rejected',
        adminNote || 'Your subscription payment proof was rejected. Please upload a clear proof again.',
        'subscription',
        { payment_id: paymentId }
      );
      return ok(res, { status: 'failed' }, 'Payment rejected');
    }

    const amount = Number(payment.amount) || config.pricing.riderMonthlyFee || 2000;
    const startsAt = new Date();
    const endsAt = new Date();
    endsAt.setMonth(endsAt.getMonth() + 1);

    // Extend from current expiry if still active
    if (rider.subscription_expires_at && new Date(rider.subscription_expires_at) > startsAt) {
      endsAt.setTime(new Date(rider.subscription_expires_at).getTime());
      endsAt.setMonth(endsAt.getMonth() + 1);
    }

    await query(
      `UPDATE payments
       SET status = 'completed', reviewed_by = ?, reviewed_at = NOW(), admin_note = ?
       WHERE id = ?`,
      [req.user.id, adminNote || 'Confirmed by admin', paymentId]
    );

    await query(
      `INSERT INTO subscriptions (user_id, plan_type, amount, starts_at, ends_at, status)
       VALUES (?, 'rider_monthly', ?, ?, ?, 'active')`,
      [payment.user_id, amount, startsAt, endsAt]
    );

    // Activate subscription; only go online if GPS already exists (passengers need a pin)
    const hasGps = rider.current_lat != null && rider.current_lng != null;
    const goOnline = rider.is_verified && hasGps ? 1 : 0;
    await query(
      `UPDATE riders
       SET subscription_status = 'active',
           subscription_expires_at = ?,
           is_online = ?
       WHERE id = ?`,
      [endsAt, goOnline, rider.id]
    );

    await notifyUser(
      payment.user_id,
      'Subscription confirmed',
      goOnline
        ? `Payment confirmed. You are now online until ${endsAt.toISOString().split('T')[0]}.`
        : rider.is_verified
          ? `Payment confirmed until ${endsAt.toISOString().split('T')[0]}. Open the app, allow GPS, then switch On duty so passengers can see you.`
          : `Payment confirmed until ${endsAt.toISOString().split('T')[0]}. Complete admin document approval to go online.`,
      'subscription',
      { payment_id: paymentId, expires_at: endsAt, is_online: !!goOnline }
    );

    const io = req.app.get('io');
    if (io && goOnline) {
      io.emit('rider:status', {
        rider_id: rider.id,
        is_online: true,
        lat: rider.current_lat,
        lng: rider.current_lng,
      });
      const room = io.sockets.adapter.rooms.get(`rider:${rider.id}`);
      if (room) {
        for (const socketId of room) {
          const s = io.sockets.sockets.get(socketId);
          if (s) s.join('riders:online');
        }
      }
    }

    const [updated] = await query('SELECT * FROM riders WHERE id = ?', [rider.id]);
    return ok(
      res,
      {
        payment_id: paymentId,
        expires_at: endsAt,
        is_online: !!goOnline,
        rider: updated,
      },
      goOnline
        ? 'Payment confirmed. Rider is now online.'
        : 'Payment confirmed. Rider subscription active (offline until document approval).'
    );
  } catch (err) {
    console.error('confirmSubscriptionPayment', err);
    return fail(res, 'Failed to confirm payment', 500);
  }
}

async function getPaymentSettings(req, res) {
  try {
    const payment = await getPaymentInstructions();
    return ok(res, { payment });
  } catch (err) {
    return fail(res, 'Failed to load payment settings', 500);
  }
}

async function updatePaymentSettings(req, res) {
  try {
    if (req.user.role !== 'admin' && req.user.role !== 'manager') {
      return fail(res, 'Only admin or manager can update payment details', 403);
    }
    const payment = await savePaymentSettings(req.body || {});
    return ok(res, { payment }, 'Payment details saved — riders will see them on the subscription page');
  } catch (err) {
    console.error('updatePaymentSettings', err);
    return fail(res, 'Failed to save payment details', 500);
  }
}

async function exportReport(req, res) {
  try {
    const kind = String(req.query.kind || 'trips');
    const allowed = ['trips', 'users', 'riders', 'payments', 'sos', 'overview'];
    if (!allowed.includes(kind)) return fail(res, 'Unknown report', 400);
    const report = await buildReport(kind, req.query);
    return sendReport(res, report, req.query.format, `genda-${kind}-${Date.now()}`);
  } catch (err) {
    console.error('exportReport', err);
    return fail(res, 'Failed to generate report', 500);
  }
}

module.exports = {
  dashboard,
  listUsers,
  setUserActive,
  updatePricing,
  verifyRider,
  setRiderEditAccess,
  listRides,
  listRiders,
  getPricing,
  liveMap,
  forceRiderOffline,
  forceRiderOnline,
  listSos,
  listComplaints,
  createComplaint,
  resolveComplaint,
  listSubscriptionPayments,
  confirmSubscriptionPayment,
  exportReport,
  getPaymentSettings,
  updatePaymentSettings,
};
