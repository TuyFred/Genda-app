import { useEffect, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';
import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from '../context/AuthContext';
import { riderApi, rideApi } from '../services/api';
import { getSocket } from '../services/socket';
import { ensurePhoneGps, getPhoneGps, watchPhoneGps } from '../utils/gps';
import { riderIsOnline } from '../utils/riderDuty';
import { ACTIVE_RIDE_KEY, RIDER_LOCATION_TASK } from '../tasks/riderLocationTask';

/**
 * Continuous rider GPS while On duty or on an active trip.
 * - Pushes to API + socket so passengers can track until pickup / trip end.
 * - Rider Duty map shows the same phone GPS pin.
 */
export default function RiderLocationTracker() {
  const { user, rider, setRider } = useAuth();
  const watchRef = useRef(null);
  const rideIdRef = useRef(null);
  const riderIdRef = useRef(rider?.id);
  const onlineRef = useRef(false);
  const lastCoordsRef = useRef(null);
  const [activeRideId, setActiveRideId] = useState(null);
  riderIdRef.current = rider?.id;
  onlineRef.current = riderIsOnline(rider);

  useEffect(() => {
    if (user?.role !== 'rider' || !rider?.id) return undefined;

    const socket = getSocket();
    const join = () => {
      socket.emit('join:rider', rider.id);
      if (onlineRef.current) {
        socket.emit('rider:setOnlineRoom', true);
        const c = lastCoordsRef.current;
        if (c) {
          riderApi
            .updateLocation({
              lat: c.latitude,
              lng: c.longitude,
              ride_id: rideIdRef.current || undefined,
            })
            .catch(() => {});
        }
      }
    };
    join();
    socket.on('connect', join);

    const onDuty = (payload) => {
      if (!payload || String(payload.rider_id) !== String(rider.id)) return;
      onlineRef.current = !!payload.is_online;
      const hasCoords = payload.lat != null && payload.lng != null;
      setRider?.((r) =>
        r
          ? {
              ...r,
              is_online: payload.is_online ? 1 : 0,
              current_lat: hasCoords ? payload.lat : r.current_lat,
              current_lng: hasCoords ? payload.lng : r.current_lng,
              last_location_at:
                payload.is_online && hasCoords
                  ? new Date().toISOString()
                  : r.last_location_at,
            }
          : r
      );
      if (payload.is_online) {
        socket.emit('rider:setOnlineRoom', true);
        const c = lastCoordsRef.current;
        if (c) {
          riderApi
            .updateLocation({
              lat: c.latitude,
              lng: c.longitude,
              ride_id: rideIdRef.current || undefined,
            })
            .catch(() => {});
        }
      } else {
        socket.emit('rider:setOnlineRoom', false);
      }
    };

    const rememberRide = async (payload) => {
      const id = payload?.id || payload?.ride_id;
      if (!id) return;
      rideIdRef.current = id;
      setActiveRideId(id);
      await AsyncStorage.setItem(ACTIVE_RIDE_KEY, String(id));
    };
    const onUpdated = async (payload) => {
      if (!payload) return;
      const id = payload.id || payload.ride_id;
      if (['completed', 'cancelled', 'no_rider'].includes(payload.status)) {
        if (!id || String(id) === String(rideIdRef.current)) {
          rideIdRef.current = null;
          setActiveRideId(null);
          await AsyncStorage.removeItem(ACTIVE_RIDE_KEY);
        }
      } else if (id) {
        rideIdRef.current = id;
        setActiveRideId(id);
        await AsyncStorage.setItem(ACTIVE_RIDE_KEY, String(id));
      }
    };

    socket.on('rider:duty', onDuty);
    socket.on('rider:status', onDuty);
    socket.on('ride:assigned', rememberRide);
    socket.on('ride:new', rememberRide);
    socket.on('ride:updated', onUpdated);

    rideApi
      .mine()
      .then(async ({ data }) => {
        const rides = data?.data?.rides || [];
        const active = rides.find((r) =>
          ['requested', 'accepted', 'rider_arrived', 'in_progress'].includes(r.status)
        );
        rideIdRef.current = active?.id || null;
        setActiveRideId(active?.id || null);
        if (active?.id) await AsyncStorage.setItem(ACTIVE_RIDE_KEY, String(active.id));
        else await AsyncStorage.removeItem(ACTIVE_RIDE_KEY);
      })
      .catch(() => {});

    return () => {
      socket.off('connect', join);
      socket.off('rider:duty', onDuty);
      socket.off('rider:status', onDuty);
      socket.off('ride:assigned', rememberRide);
      socket.off('ride:new', rememberRide);
      socket.off('ride:updated', onUpdated);
    };
  }, [user?.role, rider?.id, setRider]);

  useEffect(() => {
    let cancelled = false;
    const onDutyOrTrip = riderIsOnline(rider) || !!activeRideId;
    const shouldTrack = user?.role === 'rider' && !!rider?.id && onDutyOrTrip;

    const stopForegroundWatch = () => {
      if (watchRef.current) {
        watchRef.current.remove();
        watchRef.current = null;
      }
    };

    const stopBackground = async () => {
      try {
        const started = await Location.hasStartedLocationUpdatesAsync(RIDER_LOCATION_TASK);
        if (started) await Location.stopLocationUpdatesAsync(RIDER_LOCATION_TASK);
      } catch {
        /* Expo Go may not support background tasks */
      }
    };

    const lastPushAt = { t: 0 };
    const httpFailUntil = { t: 0 };
    const pushLocation = async (coords) => {
      const riderId = riderIdRef.current;
      if (!riderId || !coords) return;
      lastCoordsRef.current = coords;
      const now = Date.now();
      // Cap HTTP/socket GPS writes — still live for trip track
      const minGap = rideIdRef.current ? 4000 : 7000;
      if (now - lastPushAt.t < minGap) return;
      lastPushAt.t = now;
      const lat = Number(coords.latitude);
      const lng = Number(coords.longitude);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) return;
      const speed =
        coords.speed != null && Number.isFinite(Number(coords.speed))
          ? Number(coords.speed) * 3.6
          : undefined;
      const heading =
        coords.heading != null && Number.isFinite(Number(coords.heading))
          ? Number(coords.heading)
          : undefined;
      const payload = {
        lat,
        lng,
        ...(speed != null ? { speed_kmh: speed } : {}),
        ...(heading != null ? { heading } : {}),
      };
      if (rideIdRef.current) payload.ride_id = rideIdRef.current;

      // Prefer socket when HTTP location recently failed (avoids console 500 spam)
      const sock = getSocket();
      if (sock.connected) {
        sock.emit('rider:location', {
          rider_id: riderId,
          lat,
          lng,
          ride_id: rideIdRef.current || undefined,
          is_online: onlineRef.current,
          recorded_at: new Date().toISOString(),
        });
      }

      if (now < httpFailUntil.t) return;
      try {
        await riderApi.updateLocation(payload);
      } catch {
        httpFailUntil.t = Date.now() + 45000;
      }
    };

    const start = async () => {
      stopForegroundWatch();
      if (!shouldTrack) {
        await stopBackground();
        return;
      }

      const gate = await ensurePhoneGps();
      if (!gate.ok || cancelled) return;

      const first = await getPhoneGps();
      if (first.ok && first.coords && !cancelled) await pushLocation(first.coords);

      if (cancelled) return;
      watchRef.current = await watchPhoneGps(
        async (coords) => {
          if (!cancelled) await pushLocation(coords);
        },
        {
          accuracy: Location.Accuracy.Balanced,
          timeInterval: 4000,
          distanceInterval: 10,
        }
      );

      // Native: keep a foreground-service GPS stream while On duty / on trip
      // so passengers still track when GENDA is minimized (notification shown).
      if (Platform.OS === 'web') return;
      try {
        const already = await Location.hasStartedLocationUpdatesAsync(RIDER_LOCATION_TASK);
        if (!already && !cancelled) {
          await Location.startLocationUpdatesAsync(RIDER_LOCATION_TASK, {
            accuracy: Location.Accuracy.High,
            timeInterval: 4000,
            distanceInterval: 6,
            deferredUpdatesInterval: 4000,
            pausesUpdatesAutomatically: false,
            showsBackgroundLocationIndicator: true,
            foregroundService: {
              notificationTitle: 'GENDA',
              notificationBody: 'Live GPS on — passengers can track your moto.',
              notificationColor: '#0A2A6B',
            },
          });
        }
      } catch {
        /* Expo Go / web: foreground watch still sends GPS */
      }
    };

    start();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active' && !cancelled) start();
    });

    return () => {
      cancelled = true;
      stopForegroundWatch();
      sub.remove();
    };
  }, [user?.role, rider?.id, rider?.is_online, activeRideId]);

  return null;
}
