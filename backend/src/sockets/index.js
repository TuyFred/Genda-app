const { query } = require('../config/db');
const { updateRiderLocation } = require('../services/riderMatchingService');
const { verifyToken } = require('../utils/helpers');

function tokenFromHandshake(socket) {
  return (
    socket.handshake.auth?.token ||
    socket.handshake.query?.token ||
    String(socket.handshake.headers.authorization || '').replace(/^Bearer\s+/i, '') ||
    ''
  );
}

/**
 * Socket.IO real-time tracking
 * Rider sends GPS every 3–5 seconds → broadcast to passenger
 */
function initSockets(io) {
  io.use((socket, next) => {
    const token = tokenFromHandshake(socket);
    if (!token) return next();
    try {
      socket.data.user = verifyToken(token);
      return next();
    } catch {
      return next();
    }
  });

  io.on('connection', (socket) => {
    const user = socket.data.user;
    if (user?.id) {
      socket.join(`user:${user.id}`);
      if (['admin', 'manager'].includes(user.role)) {
        socket.join('staff');
      }
      // Auto-join rider room so ride:new is delivered even before client emits join:rider
      if (user.role === 'rider') {
        query('SELECT id, is_online FROM riders WHERE user_id = ?', [user.id])
          .then(([me]) => {
            if (!me) return;
            socket.data.riderId = me.id;
            socket.join(`rider:${me.id}`);
            if (Number(me.is_online) === 1) socket.join('riders:online');
          })
          .catch(() => {});
      }
    }

    socket.on('join:ride', async (rideId) => {
      const id = Number(rideId);
      if (!id) return;
      if (!user) return;
      try {
        const [ride] = await query(
          'SELECT passenger_id, rider_id, status FROM rides WHERE id = ?',
          [id]
        );
        if (!ride) return;
        const isStaff = ['admin', 'manager'].includes(user.role);
        const isPassenger = Number(ride.passenger_id) === Number(user.id);
        let isRider = false;
        if (user.role === 'rider') {
          const [me] = await query('SELECT id FROM riders WHERE user_id = ?', [user.id]);
          isRider =
            !!(me && Number(ride.rider_id) === Number(me.id)) ||
            (ride.status === 'requested' && (!ride.rider_id || Number(ride.rider_id) === Number(me?.id)));
        }
        if (isStaff || isPassenger || isRider) socket.join(`ride:${id}`);
      } catch {
        /* ignore */
      }
    });

    socket.on('join:rider', async (riderId) => {
      let id = Number(riderId);
      if (user?.role === 'rider') {
        const [me] = await query('SELECT id, is_online FROM riders WHERE user_id = ?', [user.id]);
        if (!me) return;
        id = me.id;
        socket.data.riderId = id;
        socket.join(`rider:${id}`);
        if (me.is_online) socket.join('riders:online');
        else socket.leave('riders:online');
        return;
      }
      if (!id) return;
      if (user && !['admin', 'manager'].includes(user.role)) return;
      socket.data.riderId = id;
      socket.join(`rider:${id}`);
      try {
        const [rider] = await query('SELECT is_online FROM riders WHERE id = ?', [id]);
        if (rider?.is_online) socket.join('riders:online');
        else socket.leave('riders:online');
      } catch {
        /* ignore */
      }
    });

    socket.on('rider:setOnlineRoom', async (isOnline) => {
      if (!user || user.role !== 'rider') return;
      try {
        const [me] = await query('SELECT id, is_online FROM riders WHERE user_id = ?', [user.id]);
        if (!me) return;
        // Only join the live request room if the rider is truly on duty in the database
        if (isOnline && Number(me.is_online) === 1) socket.join('riders:online');
        else socket.leave('riders:online');
      } catch {
        socket.leave('riders:online');
      }
    });

    // Passengers / book map join this room to receive On-duty rider pin moves (not full io.emit).
    socket.on('join:nearby', () => {
      if (!user) return;
      socket.join('map:nearby');
    });
    socket.on('leave:nearby', () => {
      socket.leave('map:nearby');
    });

    socket.on('join:user', (userId) => {
      if (!user) return;
      if (Number(userId) === Number(user.id) || ['admin', 'manager'].includes(user.role)) {
        socket.join(`user:${userId}`);
      }
    });

    socket.on('rider:location', async (payload) => {
      try {
        let riderId = Number(payload?.rider_id);
        const lat = Number(payload?.lat);
        const lng = Number(payload?.lng);
        if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
        if (lat === 0 && lng === 0) return;
        let isOnline = payload.is_online != null ? !!payload.is_online : undefined;
        if (user?.role === 'rider') {
          const [me] = await query('SELECT id, is_online FROM riders WHERE user_id = ?', [user.id]);
          if (!me) return;
          riderId = me.id;
          isOnline = Number(me.is_online) === 1;
        } else if (!user || !['admin', 'manager'].includes(user.role)) {
          return;
        }
        if (!riderId) return;

        await updateRiderLocation(riderId, lat, lng);

        let rideId = Number(payload?.ride_id) || null;
        if (rideId) {
          const [assigned] = await query(
            `SELECT id FROM rides
             WHERE id = ? AND rider_id = ?
               AND status IN ('accepted', 'rider_arrived', 'in_progress')`,
            [rideId, riderId]
          );
          rideId = assigned?.id || null;
        }
        if (!rideId) {
          const [active] = await query(
            `SELECT id FROM rides
             WHERE rider_id = ?
               AND status IN ('accepted', 'rider_arrived', 'in_progress')
             ORDER BY id DESC LIMIT 1`,
            [riderId]
          );
          rideId = active?.id || null;
        }

        const data = {
          rider_id: riderId,
          lat,
          lng,
          ride_id: rideId,
          is_online: isOnline,
          at: new Date().toISOString(),
        };

        // Trip room: booked passenger tracks rider until pickup + during trip
        if (rideId) {
          io.to(`ride:${rideId}`).emit('ride:location', data);
          io.to(`ride:${rideId}`).emit('rider:location', data);
        }
        // On-duty fleet: only clients that joined map:nearby (Home / Book)
        if (isOnline) {
          io.to('map:nearby').emit('rider:location', data);
        }
        io.to('staff').emit('rider:location', data);
      } catch (err) {
        console.error('socket rider:location error', err.message);
      }
    });

    socket.on('passenger:location', async (payload) => {
      const rideId = Number(payload?.ride_id);
      const lat = Number(payload?.lat);
      const lng = Number(payload?.lng);
      if (!rideId || !Number.isFinite(lat) || !Number.isFinite(lng)) return;
      if (!user) return;
      try {
        const [ride] = await query(
          'SELECT passenger_id, status FROM rides WHERE id = ?',
          [rideId]
        );
        if (!ride || Number(ride.passenger_id) !== Number(user.id)) return;
        if (!['requested', 'accepted', 'rider_arrived', 'in_progress'].includes(ride.status)) {
          return;
        }
        // Persist so rider polling / getRide also sees passenger GPS
        try {
          await query(
            `UPDATE rides SET passenger_lat = ?, passenger_lng = ?, passenger_location_at = NOW() WHERE id = ?`,
            [lat, lng, rideId]
          );
        } catch {
          /* older DB without columns */
        }
        io.to(`ride:${rideId}`).emit('passenger:location', {
          ride_id: rideId,
          lat,
          lng,
          role: 'passenger',
          at: new Date().toISOString(),
        });
      } catch (err) {
        console.error('socket passenger:location', err.message);
      }
    });

    socket.on('disconnect', () => {
      // Do not force the rider offline. Mobile sockets drop often (Expo Go,
      // background, network). Riders go offline with the On duty switch.
    });
  });
}

module.exports = { initSockets };
