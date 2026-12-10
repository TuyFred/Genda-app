/**
 * Nearby / presence — thin wrapper over the canonical matcher so passengers,
 * estimate, rematch, and book all use the same On-duty rules.
 * Loaded from server.js BEFORE /api/riders routes.
 */
const { query } = require('./config/db');
const {
  findNearbyRiders,
  toPublicNearbyRider,
  countMatchableOnline,
  releaseExpiredOffersGlobal,
  isInRwanda,
} = require('./services/riderMatchingService');

function install(app) {
  try {
    const { ensureRiderForceDutyColumn } = require('./utils/ensureRiderForceDutyColumn');
    ensureRiderForceDutyColumn().catch(() => {});
  } catch {
    /* optional */
  }

  app.get('/api/riders/presence', async (_req, res) => {
    try {
      await releaseExpiredOffersGlobal();
      const [online] = await query(`SELECT COUNT(*) AS n FROM riders WHERE is_online = 1`);
      const [withGps] = await query(
        `SELECT COUNT(*) AS n FROM riders
         WHERE is_online = 1 AND current_lat IS NOT NULL AND current_lng IS NOT NULL`
      );
      const [verifiedOnline] = await query(
        `SELECT COUNT(*) AS n FROM riders WHERE is_online = 1 AND (is_verified = 1 OR IFNULL(admin_force_duty, 0) = 1)`
      );
      const [busyWithPassenger] = await query(
        `SELECT COUNT(DISTINCT r.id) AS n
         FROM riders r
         JOIN rides ri ON ri.rider_id = r.id
         WHERE r.is_online = 1
           AND ri.status IN ('accepted', 'rider_arrived', 'in_progress')`
      );
      const near = await findNearbyRiders(-1.9441, 30.0619, 80, null, []);
      const any = await findNearbyRiders(-1.9441, 30.0619, 20000, null, []);
      const matchable = await countMatchableOnline([]);
      const nearest = any[0] || null;
      const nearestInRwanda = nearest
        ? isInRwanda(nearest.current_lat, nearest.current_lng)
        : null;
      const busyN = Number(busyWithPassenger?.n || 0);
      res.json({
        success: true,
        message: 'OK',
        data: {
          hotfix: 'online-riders-1.5.36',
          online: Number(online?.n || 0),
          with_gps: Number(withGps?.n || 0),
          verified_online: Number(verifiedOnline?.n || 0),
          online_with_passenger: busyN,
          matchable_total: matchable,
          matchable_near_kigali: near.length,
          nearest_km_from_kigali: nearest?.distanceKm ?? null,
          nearest_in_rwanda: nearestInRwanda,
          tip: !nearest
            ? busyN > 0
              ? `${busyN} On-duty rider(s) currently with a passenger (not bookable until trip ends).`
              : 'No matchable On-duty rider. Turn On duty with GPS (or admin Put On duty).'
            : !nearestInRwanda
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
      let radius = Number(req.query.radius || 80);
      if (!Number.isFinite(radius) || radius < 40) radius = 80;
      // Allow wide Rwanda search from clients; empty lists still expand to country-wide
      if (radius > 20000) radius = 20000;
      const motoType = req.query.moto_type || null;

      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        return res.status(400).json({ success: false, message: 'lat and lng query params required' });
      }

      const excludeIds = [];
      let selfRiderId = null;
      try {
        const header = req.headers.authorization || '';
        const token = header.startsWith('Bearer ') ? header.slice(7) : null;
        if (token) {
          const { verifyToken } = require('./utils/helpers');
          const user = verifyToken(token);
          if (user?.id) {
            const [me] = await query('SELECT id FROM riders WHERE user_id = ?', [user.id]);
            if (me?.id) {
              selfRiderId = me.id;
              excludeIds.push(me.id);
            }
          }
        }
      } catch {
        /* guest ok */
      }

      const opts = { includeBusy: true };
      let riders = (await findNearbyRiders(lat, lng, radius, motoType, excludeIds, opts)).map(
        toPublicNearbyRider
      );
      if (!riders.length) {
        riders = (await findNearbyRiders(lat, lng, 250, motoType, excludeIds, opts)).map(
          toPublicNearbyRider
        );
        if (riders.length) radius = 250;
      }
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
        if (selfRiderId && onlineElsewhere === 0) emptyHint = 'self_or_none';
        else if (onlineElsewhere > 0) emptyHint = 'online_but_far';
        else emptyHint = 'none_online';
      }

      const farGps = riders.some((r) => !isInRwanda(r.current_lat, r.current_lng));

      res.json({
        success: true,
        message: 'Success',
        data: {
          count: riders.length,
          available_count: available.length,
          on_trip_count: onTrip.length,
          riders,
          available_riders: available,
          on_trip_riders: onTrip,
          radius_km: radius,
          hotfix: 'online-riders-1.5.25',
          online_matchable: onlineElsewhere,
          empty_hint: emptyHint,
          self_excluded: !!selfRiderId,
          rider_gps_outside_rwanda: farGps,
          message: riders.length
            ? farGps
              ? 'Motors found. Rider GPS looks outside Rwanda — enable real phone location.'
              : available.length
                ? `${available.length} online and free · ${onTrip.length} on a trip nearby`
                : `${onTrip.length} motor(s) online but currently on a trip`
            : emptyHint === 'online_but_far'
              ? 'Motors are online but far from this pickup — move the pin or wait.'
              : emptyHint === 'self_or_none'
                ? 'No other motors nearby. Book with a passenger account if you are On duty.'
                : 'No motors nearby right now. Rider must be On duty with GPS.',
        },
      });
    } catch (err) {
      console.error('nearby hotfix', err);
      res.status(500).json({ success: false, message: 'Failed to find nearby riders' });
    }
  });

  // Soft GPS heartbeat — never 500 (covers older controllers still on live)
  app.post('/api/riders/location', async (req, res) => {
    const soft = (extra = {}) =>
      res.status(200).json({
        success: true,
        message: 'Location soft-acked',
        data: { updated: false, soft: true, hotfix: 'location-1.5.28', ...extra },
      });
    try {
      const header = req.headers.authorization || '';
      const token = header.startsWith('Bearer ') ? header.slice(7) : null;
      if (!token) return soft({ reason: 'no_token' });
      let user;
      try {
        const { verifyToken } = require('./utils/helpers');
        user = verifyToken(token);
      } catch {
        return soft({ reason: 'bad_token' });
      }
      if (!user?.id || (user.role && user.role !== 'rider')) return soft({ reason: 'not_rider' });

      const lat = Number(req.body?.lat);
      const lng = Number(req.body?.lng);
      if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
        return soft({ reason: 'bad_coords' });
      }

      const [rider] = await query('SELECT id, is_online FROM riders WHERE user_id = ?', [user.id]);
      if (!rider) return soft({ reason: 'no_rider' });

      await query(
        `UPDATE riders SET current_lat = ?, current_lng = ?, last_location_at = NOW() WHERE id = ?`,
        [lat, lng, rider.id]
      );

      try {
        const io = req.app.get('io');
        if (io) {
          const online = Number(rider.is_online) === 1;
          const payload = {
            rider_id: rider.id,
            lat,
            lng,
            is_online: online,
            at: new Date().toISOString(),
          };
          if (online) io.to('map:nearby').emit('rider:location', payload);
          io.to('staff').emit('rider:location', payload);
        }
      } catch {
        /* ignore emit */
      }

      return res.status(200).json({
        success: true,
        message: 'Success',
        data: { updated: true, hotfix: 'location-1.5.28' },
      });
    } catch (err) {
      console.warn('location hotfix', err?.message || err);
      return soft({ reason: 'exception' });
    }
  });

  console.log('[GENDA] hotfix-online-riders 1.5.28 installed (nearby + soft location)');
}

module.exports = { install };
