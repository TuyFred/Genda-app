/**
 * Hotfix: passengers can see On-duty riders (nearby + presence).
 * Loaded from server.js BEFORE /api/riders routes so it overrides the old nearby handler.
 */
const { query } = require('./config/db');

function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function isInRwanda(lat, lng) {
  const la = Number(lat);
  const ln = Number(lng);
  if (!Number.isFinite(la) || !Number.isFinite(ln)) return false;
  return la >= -2.9 && la <= -1.0 && ln >= 28.8 && ln <= 31.0;
}

async function releaseStuck() {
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
  ).catch(() => {});
}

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

async function ensureVehiclesForOnline() {
  await query(
    `INSERT INTO vehicles (rider_id, plate_number, moto_type, is_active)
     SELECT r.id, CONCAT('TEMP-', r.id), 'standard', 1
     FROM riders r
     WHERE r.is_online = 1
       AND NOT EXISTS (
         SELECT 1 FROM vehicles v WHERE v.rider_id = r.id AND v.is_active = 1
       )`
  ).catch(() => {});
}

async function findMatchable(lat, lng, radiusKm, excludeIds = []) {
  await releaseStuck();
  await refreshOnlinePins();
  await ensureVehiclesForOnline();

  const rows = await query(
    `SELECT
       r.id AS rider_id,
       r.user_id,
       r.current_lat,
       r.current_lng,
       r.rating_avg,
       r.total_rides,
       u.full_name,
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
       AND (r.is_verified = 1 OR IFNULL(r.admin_force_duty, 0) = 1)
       AND r.current_lat IS NOT NULL
       AND r.current_lng IS NOT NULL
       AND u.is_active = 1
       AND IFNULL(r.subscription_status, '') <> 'blocked'
       AND (
         IFNULL(r.admin_force_duty, 0) = 1
         OR IFNULL(r.admin_free_access, 0) = 1
         OR (r.subscription_expires_at IS NOT NULL AND r.subscription_expires_at >= NOW())
       )
       AND r.id NOT IN (
         SELECT ri.rider_id FROM rides ri
         WHERE ri.rider_id IS NOT NULL
           AND ri.status IN ('accepted', 'rider_arrived', 'in_progress')
       )`
  );

  const excluded = new Set((excludeIds || []).map(Number).filter(Boolean));
  return rows
    .filter((r) => !excluded.has(Number(r.rider_id)))
    .map((r) => {
      const distanceKm =
        Math.round(
          haversineKm(
            Number(lat),
            Number(lng),
            Number(r.current_lat),
            Number(r.current_lng)
          ) * 100
        ) / 100;
      const etaSeconds = Math.max(30, Math.round((distanceKm / 20) * 3600));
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
        distanceKm,
        etaSeconds,
        etaMinutes: Math.max(1, Math.round(etaSeconds / 60)),
        etaRemainderSeconds: etaSeconds % 60,
        rating_count: Number(r.rating_count) || 0,
        in_rwanda: isInRwanda(r.current_lat, r.current_lng),
      };
    })
    .filter((r) => Number.isFinite(r.distanceKm) && r.distanceKm <= radiusKm)
    .sort((a, b) => a.distanceKm - b.distanceKm)
    .slice(0, 20);
}

function install(app) {
  try {
    const { ensureRiderForceDutyColumn } = require('./utils/ensureRiderForceDutyColumn');
    ensureRiderForceDutyColumn().catch(() => {});
  } catch {
    /* optional */
  }

  app.get('/api/riders/presence', async (_req, res) => {
    try {
      await releaseStuck();
      await refreshOnlinePins();
      await ensureVehiclesForOnline();
      const [online] = await query(`SELECT COUNT(*) AS n FROM riders WHERE is_online = 1`);
      const [withGps] = await query(
        `SELECT COUNT(*) AS n FROM riders
         WHERE is_online = 1 AND current_lat IS NOT NULL AND current_lng IS NOT NULL`
      );
      const [verifiedOnline] = await query(
        `SELECT COUNT(*) AS n FROM riders WHERE is_online = 1 AND (is_verified = 1 OR IFNULL(admin_force_duty, 0) = 1)`
      );
      const near = await findMatchable(-1.9441, 30.0619, 80, []);
      const any = await findMatchable(-1.9441, 30.0619, 20000, []);
      const nearest = any[0] || null;
      res.json({
        success: true,
        message: 'OK',
        data: {
          hotfix: 'online-riders-1.5.4',
          online: Number(online?.n || 0),
          with_gps: Number(withGps?.n || 0),
          verified_online: Number(verifiedOnline?.n || 0),
          matchable_near_kigali: near.length,
          nearest_km_from_kigali: nearest?.distanceKm ?? null,
          nearest_in_rwanda: nearest ? !!nearest.in_rwanda : null,
          tip: !nearest
            ? 'No matchable On-duty rider. Turn On duty with real GPS in Rwanda.'
            : !nearest.in_rwanda
              ? `Rider GPS is outside Rwanda (~${nearest.distanceKm} km from Kigali). Enable real phone location in Rwanda.`
              : 'Passengers should see On-duty riders.',
        },
      });
    } catch (err) {
      console.error('presence hotfix', err);
      res.status(500).json({ success: false, message: err.message || 'presence failed' });
    }
  });

  app.get('/api/riders/nearby', async (req, res) => {
    try {
      const lat = Number(req.query.lat);
      const lng = Number(req.query.lng);
      let radius = Number(req.query.radius || 40);
      if (!Number.isFinite(radius) || radius < 40) radius = 40;
      if (radius > 250) radius = 250;

      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        return res.status(400).json({ success: false, message: 'lat and lng query params required' });
      }

      const excludeIds = [];
      try {
        const header = req.headers.authorization || '';
        const token = header.startsWith('Bearer ') ? header.slice(7) : null;
        if (token) {
          const { verifyToken } = require('./utils/helpers');
          const user = verifyToken(token);
          if (user?.id) {
            const [me] = await query('SELECT id FROM riders WHERE user_id = ?', [user.id]);
            if (me?.id) excludeIds.push(me.id);
          }
        }
      } catch {
        /* guest ok */
      }

      let riders = await findMatchable(lat, lng, radius, excludeIds);
      if (!riders.length) {
        riders = await findMatchable(lat, lng, 250, excludeIds);
        if (riders.length) radius = 250;
      }
      if (!riders.length) {
        riders = await findMatchable(lat, lng, 20000, excludeIds);
        if (riders.length) radius = Math.ceil(riders[0].distanceKm || 0);
      }

      const farGps = riders.some((r) => !r.in_rwanda);

      res.json({
        success: true,
        message: 'Success',
        data: {
          count: riders.length,
          riders,
          radius_km: radius,
          hotfix: 'online-riders-1.5.4',
          rider_gps_outside_rwanda: farGps,
          message: riders.length
            ? farGps
              ? 'Motors found. Rider GPS looks outside Rwanda — enable real phone location.'
              : 'Nearby motors found. First listed arrives soonest.'
            : excludeIds.length
              ? 'No other motors nearby. Book with a passenger account if you are On duty.'
              : 'No motors nearby right now. Rider must be On duty with GPS.',
        },
      });
    } catch (err) {
      console.error('nearby hotfix', err);
      res.status(500).json({ success: false, message: 'Failed to find nearby riders' });
    }
  });

  console.log('[GENDA] hotfix-online-riders 1.5.4 installed');
}

module.exports = { install };
