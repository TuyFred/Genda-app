import { useEffect, useRef } from 'react';
import { AppState } from 'react-native';
import * as Location from 'expo-location';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useAuth } from '../context/AuthContext';
import { riderApi, rideApi } from '../services/api';
import { getSocket } from '../services/socket';
import { ensurePhoneGps, getPhoneGps, watchPhoneGps } from '../utils/gps';
import { riderIsOnline } from '../utils/riderDuty';
import { ACTIVE_RIDE_KEY, RIDER_LOCATION_TASK } from '../tasks/riderLocationTask';

/**
 * Sends the rider's real phone GPS.
 * - Online (or on an active trip): frequent GPS so passengers track them.
 * - Offline: slower pings so admin still sees last known location.
 * Going On/Off duty is ONLY via the duty switch (no auto-online).
 */
export default function RiderLocationTracker() {
  const { user, rider, setRider } = useAuth();
  const watchRef = useRef(null);
  const rideIdRef = useRef(null);
  const riderIdRef = useRef(rider?.id);
  const onlineRef = useRef(false);
  const lastCoordsRef = useRef(null);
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
          // Re-assert online room + refresh pin after reconnect (does not force online if kicked)
          riderApi
            .updateLocation({ lat: c.latitude, lng: c.longitude })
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
                  : payload.is_online
                    ? r.last_location_at
                    : r.last_location_at,
            }
          : r
      );
      if (payload.is_online) {
        socket.emit('rider:setOnlineRoom', true);
        const c = lastCoordsRef.current;
        if (c) {
          riderApi.updateLocation({ lat: c.latitude, lng: c.longitude }).catch(() => {});
        }
      } else {
        socket.emit('rider:setOnlineRoom', false);
      }
    };

    const rememberRide = async (payload) => {
      const id = payload?.id || payload?.ride_id;
      if (!id) return;
      rideIdRef.current = id;
      await AsyncStorage.setItem(ACTIVE_RIDE_KEY, String(id));
    };
    const onUpdated = async (payload) => {
      if (!payload) return;
      const id = payload.id || payload.ride_id;
      if (['completed', 'cancelled', 'no_rider'].includes(payload.status)) {
        if (!id || String(id) === String(rideIdRef.current)) {
          rideIdRef.current = null;
          await AsyncStorage.removeItem(ACTIVE_RIDE_KEY);
        }
      } else if (id) {
        rideIdRef.current = id;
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
    const isOnline = riderIsOnline(rider) || !!rideIdRef.current;
    // GPS only while on duty or on an active trip — stop after trip if rider goes offline
    const shouldTrack =
      user?.role === 'rider' && !!rider?.id && (riderIsOnline(rider) || !!rideIdRef.current);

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

    const pushLocation = async (coords) => {
      const riderId = riderIdRef.current;
      if (!riderId || !coords) return;
      lastCoordsRef.current = coords;
      const payload = {
        lat: coords.latitude,
        lng: coords.longitude,
        speed_kmh: (coords.speed || 0) * 3.6,
        heading: coords.heading,
      };
      if (rideIdRef.current) payload.ride_id = rideIdRef.current;
      try {
        await riderApi.updateLocation(payload);
      } catch {
        /* ignore brief network errors */
      }
      const sock = getSocket();
      if (sock.connected) {
        sock.emit('rider:location', {
          rider_id: riderId,
          lat: coords.latitude,
          lng: coords.longitude,
          ride_id: rideIdRef.current || undefined,
          is_online: onlineRef.current,
          recorded_at: new Date().toISOString(),
        });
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
          accuracy: isOnline ? Location.Accuracy.High : Location.Accuracy.Balanced,
          timeInterval: isOnline ? 3000 : 25000,
          distanceInterval: isOnline ? 8 : 60,
        }
      );

      try {
        if (!isOnline) {
          await stopBackground();
          return;
        }
        const already = await Location.hasStartedLocationUpdatesAsync(RIDER_LOCATION_TASK);
        if (!already && !cancelled) {
          await Location.startLocationUpdatesAsync(RIDER_LOCATION_TASK, {
            accuracy: Location.Accuracy.High,
            timeInterval: 5000,
            distanceInterval: 8,
            deferredUpdatesInterval: 5000,
            pausesUpdatesAutomatically: false,
            showsBackgroundLocationIndicator: true,
            foregroundService: {
              notificationTitle: 'GENDA',
              notificationBody: 'On duty — live GPS is sharing your location with passengers.',
              notificationColor: '#0A2A6B',
            },
          });
        }
      } catch {
        /* Expo Go: foreground watch still sends GPS */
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
  }, [user?.role, rider?.id, rider?.is_online]);

  return null;
}
