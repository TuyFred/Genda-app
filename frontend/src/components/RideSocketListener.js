import { useEffect, useRef } from 'react';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useRideEvent } from '../context/RideEventContext';
import { rideApi } from '../services/api';
import { getSocket, onSocketGeneration } from '../services/socket';
import { navigate, navigationRef } from '../navigation/navigationRef';
import { Colors } from '../constants/brand';

/**
 * Global ride popups for riders (new request) and passengers (accepted / declined / timeout).
 * Uses trip ids (passenger_id / rider_id), not account role — riders can book as passengers.
 * HTTP inbox polling is primary on cPanel when Socket.IO is flaky.
 */
export default function RideSocketListener() {
  const { user, rider, token } = useAuth();
  const { t } = useLanguage();
  const { showRideEvent } = useRideEvent();
  const seenRef = useRef(new Set());
  const recoveredRef = useRef(false);

  useEffect(() => {
    if (!user?.id || !token) {
      recoveredRef.current = false;
      return undefined;
    }
    let cancelled = false;
    let timer;
    const openActive = (rideId, attempt = 0) => {
      if (cancelled) return;
      if (!navigationRef.isReady()) {
        if (attempt < 8) timer = setTimeout(() => openActive(rideId, attempt + 1), 400);
        return;
      }
      const current = navigationRef.getCurrentRoute?.();
      if (current?.name === 'TrackRide' && String(current.params?.rideId) === String(rideId)) return;
      navigate('TrackRide', { rideId });
    };
    (async () => {
      try {
        const { data } = await rideApi.mine({ active: 1, limit: 1 });
        const ride = data?.data?.rides?.[0];
        if (cancelled || !ride?.id || recoveredRef.current) return;
        if (!['accepted', 'rider_arrived', 'in_progress'].includes(ride.status)) return;
        recoveredRef.current = true;
        openActive(ride.id);
      } catch {
        /* next launch can retry */
      }
    })();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [user?.id, token]);

  useEffect(() => {
    if (!user?.id || !token) return undefined;

    const key = (rideId, status) => `${rideId}:${status}`;

    const showPassengerRematch = (payload, kind = 'rematch') => {
      const rideId = payload?.ride_id || payload?.id || payload?.ride?.id;
      if (!rideId) return;
      if (rider?.id && Number(payload?.rider_id) === Number(rider.id)) return;
      const name =
        payload?.rider_name ||
        payload?.offer_rider_name ||
        payload?.previous_rider_name ||
        t('rider');
      const k = key(rideId, kind);
      if (seenRef.current.has(k)) return;
      seenRef.current.add(k);
      const isCancel = kind === 'rider_cancelled' || payload?.reason === 'rider_cancelled';
      showRideEvent({
        icon: isCancel ? '🔄' : '🔍',
        title: isCancel
          ? t('riderCancelledSearchingTitle')
          : t('searchingAnotherRiderTitle'),
        body: isCancel
          ? t('riderCancelledSearchingBody', { name })
          : t('searchingAnotherRiderBody', { name }),
        primaryLabel: t('chooseAnotherRider'),
        onPrimary: () => navigate('TrackRide', { rideId }),
        accent: Colors.primary,
      });
    };

    const showPassengerNoResponse = (payload) => {
      const rideId = payload?.ride_id || payload?.id;
      if (!rideId) return;
      if (rider?.id && Number(payload?.rider_id) === Number(rider.id)) return;
      const name = payload?.rider_name || payload?.offer_rider_name || t('rider');
      const k = key(rideId, 'expired');
      if (seenRef.current.has(k)) return;
      seenRef.current.add(k);
      showRideEvent({
        icon: '⏰',
        title: t('noResponseTitle'),
        body: t('noResponseBody', { name }),
        primaryLabel: t('chooseAnotherRider'),
        onPrimary: () => navigate('TrackRide', { rideId }),
        accent: '#EA580C',
      });
    };

    const showPassengerDeclined = (payload) => {
      const rideId = payload?.ride_id || payload?.id;
      if (!rideId) return;
      if (rider?.id && Number(payload?.rider_id) === Number(rider.id)) return;
      const name = payload?.rider_name || payload?.offer_rider_name || t('rider');
      const k = key(rideId, 'declined');
      if (seenRef.current.has(k)) return;
      seenRef.current.add(k);
      showRideEvent({
        icon: '✕',
        title: t('rideDeclinedTitle'),
        body: t('rideDeclinedBody', { name }),
        primaryLabel: t('chooseAnotherRider'),
        onPrimary: () => navigate('TrackRide', { rideId }),
        accent: '#DC2626',
      });
    };

    const showPassengerNoRider = (payload) => {
      const rideId = payload?.ride_id || payload?.id || payload?.ride?.id;
      if (!rideId) return;
      const k = key(rideId, 'no_rider');
      if (seenRef.current.has(k)) return;
      seenRef.current.add(k);
      showRideEvent({
        icon: '📭',
        title: t('noRiderAcceptedTitle'),
        body: t('noRiderAcceptedBody'),
        primaryLabel: t('searchAgain'),
        onPrimary: () => navigate('BookRide'),
        accent: Colors.danger,
      });
    };

    const showRiderPassengerCancelled = (payload) => {
      if (!rider?.id) return;
      const rideId = payload?.ride_id || payload?.id;
      if (!rideId) return;
      const reason = payload?.reason || payload?.cancelled_by;
      // Ignore offer timeout / rematch cleanup — only show passenger cancel
      if (reason && reason !== 'passenger' && reason !== 'passenger_cancelled') {
        seenRef.current.delete(key(rideId, 'new'));
        return;
      }
      if (payload?.cancelled_by && payload.cancelled_by !== 'passenger') {
        seenRef.current.delete(key(rideId, 'new'));
        return;
      }
      const k = key(rideId, 'passenger_cancelled');
      if (seenRef.current.has(k)) return;
      seenRef.current.add(k);
      seenRef.current.delete(key(rideId, 'new'));
      showRideEvent({
        icon: '🚫',
        title: t('tripCancelledByPassengerTitle'),
        body: t('tripCancelledByPassengerBody'),
        primaryLabel: t('continue'),
        accent: Colors.danger,
      });
    };

    const showRiderRequest = (ride) => {
      if (!rider?.id || !ride?.id) return;
      if (ride.rider_id && Number(ride.rider_id) !== Number(rider.id)) return;
      if (String(ride.status || 'requested') !== 'requested') return;
      if (seenRef.current.has(key(ride.id, 'new'))) return;
      seenRef.current.add(key(ride.id, 'new'));

      // Ensure socket is in the ride room for tracking after accept
      try {
        getSocket().emit('join:ride', ride.id);
      } catch {
        /* ignore */
      }

      showRideEvent({
        layout: 'riderRequest',
        id: ride.id,
        icon: '📲',
        accent: '#16A34A',
        title: t('newRideRequestTitle'),
        body: t('rideRequestPopupBody', {
          name: ride.passenger_name || t('passenger'),
          fare: ride.estimated_price,
          km: ride.distance_km,
        }),
        passenger_name: ride.passenger_name,
        pickup_address: ride.pickup_address,
        dropoff_address: ride.dropoff_address,
        estimated_price: ride.estimated_price,
        distance_km: ride.distance_km,
        offer_expires_at: ride.offer_expires_at,
        onDismiss: () => {
          seenRef.current.delete(key(ride.id, 'new'));
        },
        primaryLabel: t('accept'),
        onPrimary: async () => {
          try {
            await rideApi.respond(ride.id, 'accept');
            getSocket().emit('join:ride', ride.id);
            navigate('TrackRide', { rideId: ride.id });
          } catch (err) {
            seenRef.current.delete(key(ride.id, 'new'));
            showRideEvent({
              icon: '⚠️',
              title: t('error'),
              body: err?.response?.data?.message || err.message || t('error'),
              primaryLabel: t('continue'),
              accent: Colors.danger,
            });
            // Do not rethrow — unhandled reject force-closes production APKs
          }
        },
        secondaryLabel: t('reject'),
        onSecondary: async () => {
          try {
            await rideApi.respond(ride.id, 'reject');
          } catch (err) {
            seenRef.current.delete(key(ride.id, 'new'));
            showRideEvent({
              icon: '⚠️',
              title: t('error'),
              body: err?.response?.data?.message || err.message || t('error'),
              primaryLabel: t('continue'),
              accent: Colors.danger,
            });
          }
        },
      });
    };

    const onUpdated = (ride) => {
      if (!ride?.id) return;

      if (ride.offer_event === 'rematching') {
        showPassengerRematch(
          {
            ride_id: ride.id,
            rider_id: ride.rider_id,
            previous_rider_name: ride.previous_rider_name || ride.offer_rider_name,
            reason: ride.rematch_reason,
          },
          ride.rematch_reason === 'rider_cancelled' ? 'rider_cancelled' : 'rematch'
        );
        return;
      }
      if (ride.offer_event === 'no_rider' || ride.status === 'no_rider') {
        showPassengerNoRider(ride);
        return;
      }
      if (ride.offer_event === 'expired') {
        showPassengerNoResponse({
          ride_id: ride.id,
          rider_id: ride.rider_id,
          rider_name: ride.offer_rider_name,
        });
        return;
      }
      if (ride.offer_event === 'declined') {
        showPassengerDeclined({
          ride_id: ride.id,
          rider_id: ride.rider_id,
          rider_name: ride.offer_rider_name,
        });
        return;
      }

      if (!ride.status) return;
      const statusKey = key(ride.id, ride.status);
      if (seenRef.current.has(statusKey)) return;

      const isTripPassenger = Number(ride.passenger_id) === Number(user.id);
      const isAssignedRider =
        !!rider?.id && Number(ride.rider_id) === Number(rider.id);

      if (
        ride.status === 'cancelled' &&
        ride.cancelled_by === 'passenger' &&
        isAssignedRider
      ) {
        seenRef.current.add(statusKey);
        showRiderPassengerCancelled(ride);
        return;
      }

      if (ride.status === 'accepted' && isTripPassenger) {
        seenRef.current.add(statusKey);
        showRideEvent({
          icon: '✅',
          title: t('rideAcceptedTitle'),
          body: t('riderComingPopupBody'),
          detail: [ride.rider_name, ride.plate_number, ride.rider_phone].filter(Boolean).join(' · '),
          primaryLabel: t('viewRider'),
          onPrimary: () => navigate('TrackRide', { rideId: ride.id }),
          accent: '#22C55E',
        });
      } else if (ride.status === 'rider_arrived' && isTripPassenger) {
        seenRef.current.add(statusKey);
        showRideEvent({
          icon: '📍',
          title: t('riderArrivedPopupTitle'),
          body: t('riderArrivedPopupBody'),
          primaryLabel: t('openTripTrack'),
          onPrimary: () => navigate('TrackRide', { rideId: ride.id }),
        });
      } else if (ride.status === 'in_progress' && (isTripPassenger || isAssignedRider)) {
        seenRef.current.add(statusKey);
        showRideEvent({
          icon: '🛣️',
          title: t('tripStartedPopupTitle'),
          body: isTripPassenger ? t('tripStartedPopupBodyPassenger') : t('tripStartedPopupBodyRider'),
          primaryLabel: t('openTripTrack'),
          onPrimary: () => navigate('TrackRide', { rideId: ride.id }),
        });
      } else if (ride.status === 'completed' && (isTripPassenger || isAssignedRider)) {
        seenRef.current.add(statusKey);
        const fare = ride.final_price || ride.estimated_price;
        showRideEvent({
          icon: '🏁',
          title: t('tripCompleted'),
          body: isTripPassenger
            ? t('tripCompletedPayPassenger', { fare })
            : t('tripCompletedPayRider', { fare }),
          detail: t('payOutsideAppNote'),
          primaryLabel: t('continue'),
        });
      }
    };

    const bind = () => {
      const socket = getSocket();
      const joinRooms = () => {
        socket.emit('join:user', user.id);
        if (rider?.id) {
          socket.emit('join:rider', rider.id);
          if (Number(rider.is_online) === 1) socket.emit('rider:setOnlineRoom', true);
        }
      };
      joinRooms();
      socket.on('connect', joinRooms);
      const onRematching = (payload) =>
        showPassengerRematch(payload, payload?.reason || 'rematch');
      socket.on('ride:new', showRiderRequest);
      socket.on('ride:updated', onUpdated);
      socket.on('ride:offer_expired', showPassengerNoResponse);
      socket.on('ride:offer_declined', showPassengerDeclined);
      socket.on('ride:rematching', onRematching);
      socket.on('ride:no_rider', showPassengerNoRider);
      socket.on('ride:cancelled', showRiderPassengerCancelled);
      socket.on('ride:offer_cancelled', showRiderPassengerCancelled);
      return () => {
        socket.off('connect', joinRooms);
        socket.off('ride:new', showRiderRequest);
        socket.off('ride:updated', onUpdated);
        socket.off('ride:offer_expired', showPassengerNoResponse);
        socket.off('ride:offer_declined', showPassengerDeclined);
        socket.off('ride:rematching', onRematching);
        socket.off('ride:no_rider', showPassengerNoRider);
        socket.off('ride:cancelled', showRiderPassengerCancelled);
        socket.off('ride:offer_cancelled', showRiderPassengerCancelled);
      };
    };

    let unbind = bind();
    const unsubGen = onSocketGeneration(() => {
      unbind?.();
      unbind = bind();
    });

    let pollTimer;
    const pollInbox = async () => {
      if (!rider?.id) return;
      try {
        const { data } = await rideApi.mine({ inbox: 1, limit: 10 });
        const list = data?.data?.rides || [];
        list
          .filter((r) => r.status === 'requested')
          .forEach((r) => showRiderRequest(r));
      } catch {
        /* keep polling */
      }
    };
    if (rider?.id) {
      pollInbox();
      // Soft poll — sockets deliver ride:new; avoid HTTP2 spam on cPanel
      pollTimer = setInterval(pollInbox, 10000);
    }

    return () => {
      unbind?.();
      unsubGen?.();
      if (pollTimer) clearInterval(pollTimer);
    };
  }, [user?.id, rider?.id, rider?.is_online, token, showRideEvent, t]);

  return null;
}
