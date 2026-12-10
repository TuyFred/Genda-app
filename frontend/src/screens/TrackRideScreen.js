import React, { useEffect, useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  TextInput,
  ScrollView,
  ActivityIndicator,
  Platform,
  Linking,
} from 'react-native';
import MapView, { Marker, Polyline } from '../components/MapView';
import PoiLayer from '../components/PoiLayer';
import PlaceDetailsCard from '../components/PlaceDetailsCard';
import useNearbyPlaces from '../hooks/useNearbyPlaces';
import * as Location from 'expo-location';
import { rideApi, mapsApi } from '../services/api';
import NearbyRiderCard from '../components/NearbyRiderCard';
import RiderPreviewPanel from '../components/RiderPreviewPanel';
import RideOfferStatus from '../components/RideOfferStatus';
import { getSocket } from '../services/socket';
import { Colors } from '../constants/brand';
import { STREET_DELTA, MapColors, Radius, Button, elevation } from '../constants/theme';
import ScreenLoader from '../components/ScreenLoader';
import { useToast } from '../context/ToastContext';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { useRideEvent } from '../context/RideEventContext';
import { ensurePhoneGps, watchPhoneGps, regionFromCoords } from '../utils/gps';
import { isFiniteCoord, toLatLng } from '../utils/safeCoords';
import TripRoutePopup from '../components/TripRoutePopup';
import TripStatusStepper from '../components/TripStatusStepper';
import { haversineKm } from '../utils/fare';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useWebLayout } from '../hooks/useWebLayout';
import { FontAwesome5 } from '@expo/vector-icons';
import { getApiError, localizedError } from '../utils/errors';
import { confirmAction } from '../utils/confirm';
const ARRIVE_METERS = 120;

function parsePlace(value, fallbackName) {
  if (value && typeof value === 'object' && (value.name || value.label || value.cell || value.sector)) {
    return value;
  }
  if (typeof value === 'string' && value.trim()) {
    try {
      const parsed = JSON.parse(value);
      if (parsed && typeof parsed === 'object') return parsed;
    } catch {
      /* plain address */
    }
    return { name: value, label: value };
  }
  if (fallbackName) return { name: fallbackName, label: fallbackName };
  return null;
}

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

/** Normalize DB / API polylines to { latitude, longitude }[]. */
function normalizeRouteCoords(raw) {
  if (!raw) return [];
  let arr = raw;
  if (typeof raw === 'string') {
    try {
      arr = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  if (!Array.isArray(arr)) return [];
  return arr
    .map((p) => {
      if (Array.isArray(p) && p.length >= 2) {
        return { latitude: Number(p[0]), longitude: Number(p[1]) };
      }
      return {
        latitude: Number(p?.latitude ?? p?.lat),
        longitude: Number(p?.longitude ?? p?.lng),
      };
    })
    .filter((p) => Number.isFinite(p.latitude) && Number.isFinite(p.longitude));
}

export default function TrackRideScreen({ route, navigation }) {
  const { rideId, viewOnly = false } = route.params || {};
  const { t } = useLanguage();
  const { user, rider } = useAuth();
  const { showRideEvent } = useRideEvent();
  const { showToast } = useToast();
  const insets = useSafeAreaInsets();
  const { isDesktop } = useWebLayout();
  const [ride, setRide] = useState(null);
  const [riderLoc, setRiderLoc] = useState(null);
  const [passengerLoc, setPassengerLoc] = useState(null);
  const [routeCoords, setRouteCoords] = useState([]);
  const [liveEta, setLiveEta] = useState(null);
  const [liveKm, setLiveKm] = useState(null);
  const [score, setScore] = useState(0);
  const [comment, setComment] = useState('');
  const [rated, setRated] = useState(false);
  const [myLoc, setMyLoc] = useState(null);
  const [nearDest, setNearDest] = useState(false);
  const [nearPickup, setNearPickup] = useState(false);
  const [askLived, setAskLived] = useState(false);
  const [arrivedYes, setArrivedYes] = useState(null);
  const [trail, setTrail] = useState([]);
  const [selectedPoi, setSelectedPoi] = useState(null);
  const [nearbyRiders, setNearbyRiders] = useState([]);
  const [previewRider, setPreviewRider] = useState(null);
  const [offerCountdown, setOfferCountdown] = useState(null);
  const [searchCountdown, setSearchCountdown] = useState(null);
  const [offering, setOffering] = useState(false);
  const [offerNotice, setOfferNotice] = useState(null);
  const [choosingAnother, setChoosingAnother] = useState(false);
  const [showAcceptedHero, setShowAcceptedHero] = useState(true);
  const [followRider, setFollowRider] = useState(!viewOnly);
  /** In-app GENDA map navigation (never opens Google/external maps). */
  const [inAppNav, setInAppNav] = useState(false);
  const [gpsReady, setGpsReady] = useState(false);
  const [gpsBusy, setGpsBusy] = useState(false);
  const locWatchRef = useRef(null);
  const startLiveGpsRef = useRef(null);
  const arrivedPrompted = useRef(false);
  const destReachedAlerted = useRef(false);
  const pickupReachedAlerted = useRef(false);
  const mapRef = useRef(null);
  const rideRef = useRef(null);
  const lastOfferedRiderName = useRef(null);
  const expireTriggered = useRef(false);
  const statusLock = useRef(false);
  const [statusBusy, setStatusBusy] = useState(null);
  const lastRouteAt = useRef(0);
  const fittedKey = useRef('');
  const historyFitted = useRef('');
  // Trip role (not account role) — riders can also book as passengers
  const isTripPassenger = !!ride && Number(ride.passenger_id) === Number(user?.id);
  const isTripRider =
    !!ride && !!rider?.id && Number(ride.rider_id) === Number(rider.id);
  const isRider = isTripRider;
  // Must be declared before any useEffect that lists it in deps (avoids TDZ / "before initialization")
  const isActive = ['requested', 'accepted', 'rider_arrived', 'in_progress'].includes(ride?.status);

  const loadRoute = async (from, to) => {
    if (!from || !to) return;
    try {
      const { data } = await mapsApi.directions(
        from.latitude,
        from.longitude,
        to.latitude,
        to.longitude
      );
      const route = data?.data?.route;
      const poly = route?.polyline;
      if (poly?.length) setRouteCoords(poly);
      else setRouteCoords([from, to]);
      if (route?.durationSeconds) setLiveEta(route.durationSeconds);
      if (route?.distanceKm != null) setLiveKm(route.distanceKm);
    } catch {
      setRouteCoords([from, to]);
    }
  };

  const loadNearbyForSearch = async (r) => {
    if (!r?.pickup_lat || !r?.dropoff_lat) return;
    try {
      const { data } = await rideApi.estimate({
        pickup_lat: Number(r.pickup_lat),
        pickup_lng: Number(r.pickup_lng),
        dropoff_lat: Number(r.dropoff_lat),
        dropoff_lng: Number(r.dropoff_lng),
        exclude_rider_ids: parseExcluded(r),
      });
      setNearbyRiders(data.data?.riders || data.data?.nearby_riders || []);
    } catch {
      setNearbyRiders([]);
    }
  };

  const load = async () => {
    try {
      const { data } = await rideApi.get(rideId);
      const r = data?.data?.ride;
      if (!r) {
        Alert.alert(t('error'), t('errRideGone') || t('somethingWentWrong'));
        return;
      }
      setRide(r);
      rideRef.current = r;
      if (r.rider_name) lastOfferedRiderName.current = r.rider_name;
      if (r.rider_id) expireTriggered.current = false;

      if (
        !viewOnly &&
        ['cancelled', 'completed'].includes(r.status) &&
        locWatchRef.current
      ) {
        locWatchRef.current.remove?.();
        locWatchRef.current = null;
        setGpsReady(false);
      }

      // After 2 min timeout (or decline), server clears rider_id — show choose-another screen
      if (r.status === 'requested' && !r.rider_id) {
        const status = String(r.offer_status || '');
        if (status === 'expired' || status === 'declined') {
          setOfferNotice({
            type: status === 'declined' ? 'declined' : 'expired',
            name: lastOfferedRiderName.current || t('rider'),
          });
          setChoosingAnother(false);
        }
      }

      if (r.already_rated || r.my_rating) {
        setRated(true);
        if (r.my_rating?.score) setScore(Number(r.my_rating.score));
      }
      if (r.status === 'requested' && !r.rider_id) {
        await loadNearbyForSearch(r);
      } else {
        setNearbyRiders([]);
        setPreviewRider(null);
      }
      if (r.arrived_confirmed != null) {
        setArrivedYes(Number(r.arrived_confirmed) === 1);
        arrivedPrompted.current = true;
        setAskLived(false);
      }
      const riderPin = toLatLng(r.rider_lat, r.rider_lng);
      if (riderPin) setRiderLoc(riderPin);
      const passengerPin = toLatLng(r.passenger_lat, r.passenger_lng);
      if (passengerPin) setPassengerLoc(passengerPin);
      const saved = normalizeRouteCoords(r.route_coordinates);
      if (saved.length > 1) {
        setRouteCoords(saved);
      } else {
        const fromPin = toLatLng(r.pickup_lat, r.pickup_lng);
        const toPin = toLatLng(r.dropoff_lat, r.dropoff_lng);
        if (fromPin && toPin) {
          // History / trips without saved polyline — load real road geometry
          await loadRoute(fromPin, toPin);
        }
      }
    } catch (err) {
      Alert.alert(t('error'), getApiError(err, t));
    }
  };

  useEffect(() => {
    load();
    const socket = getSocket();
    const joinRideRoom = () => {
      socket.emit('join:ride', rideId);
    };
    joinRideRoom();

    const onRideLocation = (payload) => {
      if (String(payload.ride_id) !== String(rideId)) return;
      const loc = toLatLng(payload.lat, payload.lng);
      if (loc) setRiderLoc(loc);
    };
    const onRiderLocation = (payload) => {
      const current = rideRef.current;
      const matchRide = payload.ride_id && String(payload.ride_id) === String(rideId);
      const matchRider =
        current?.rider_id && String(payload.rider_id) === String(current.rider_id);
      if (!(matchRide || matchRider)) return;
      const loc = toLatLng(payload.lat, payload.lng);
      if (loc) setRiderLoc(loc);
    };
    const onPassengerLocation = (payload) => {
      if (String(payload.ride_id) !== String(rideId)) return;
      const loc = toLatLng(payload.lat, payload.lng);
      if (loc) setPassengerLoc(loc);
    };
    const onRideUpdated = (updated) => {
      if (String(updated.id) === String(rideId)) {
        if (updated.offer_event === 'rematching' || updated.offer_status === 'rematching') {
          setOfferNotice({
            type: 'rematching',
            name: updated.previous_rider_name || updated.offer_rider_name,
          });
          setChoosingAnother(false);
        } else if (updated.offer_event === 'declined') {
          setOfferNotice({ type: 'declined', name: updated.offer_rider_name });
          setChoosingAnother(false);
        } else if (updated.offer_event === 'expired') {
          setOfferNotice({ type: 'expired', name: updated.offer_rider_name });
          setChoosingAnother(false);
        } else if (updated.offer_event === 'offered' && updated.rider_id) {
          setOfferNotice(null);
        }
        if (updated.status === 'accepted') {
          setShowAcceptedHero(true);
          setOfferNotice(null);
        }
        if (updated.status === 'no_rider') {
          setOfferNotice(null);
        }
        if (updated.status === 'cancelled') {
          if (locWatchRef.current) {
            locWatchRef.current.remove?.();
            locWatchRef.current = null;
          }
          setGpsReady(false);
          showToast(t('tripCancelledByPassengerTitle') || t('cancelled') || 'Trip cancelled', 'info');
          load().then(() => {
            setTimeout(() => {
              navigation.navigate('Main', { screen: 'History' });
            }, 900);
          });
          return;
        }
        if (['completed', 'no_rider'].includes(updated.status)) {
          if (locWatchRef.current) {
            locWatchRef.current.remove?.();
            locWatchRef.current = null;
          }
          setGpsReady(false);
        }
        load();
      }
    };
    const onOfferDeclined = (payload) => {
      if (String(payload?.ride_id) === String(rideId)) {
        setOfferNotice({ type: 'declined', name: payload.rider_name });
        setChoosingAnother(false);
        load();
      }
    };
    const onOfferExpired = (payload) => {
      if (String(payload?.ride_id) === String(rideId)) {
        setOfferNotice({ type: 'expired', name: payload.rider_name });
        setChoosingAnother(false);
        load();
      }
    };

    socket.on('ride:location', onRideLocation);
    socket.on('rider:location', onRiderLocation);
    socket.on('passenger:location', onPassengerLocation);
    socket.on('ride:updated', onRideUpdated);
    socket.on('ride:offer_declined', onOfferDeclined);
    socket.on('ride:offer_expired', onOfferExpired);
    socket.on('connect', joinRideRoom);
    // Sockets push live updates; poll only as backup (was 2s — overloaded cPanel/HTTP2)
    const interval = setInterval(load, 8000);
    const startLiveGps = async () => {
      const gate = await ensurePhoneGps();
      if (!gate.ok) {
        setGpsReady(false);
        return false;
      }
      if (locWatchRef.current) {
        locWatchRef.current.remove?.();
        locWatchRef.current = null;
      }
      locWatchRef.current = await watchPhoneGps(
        (coords) => {
          setMyLoc(coords);
          setGpsReady(true);
          const sock = getSocket();
          const current = rideRef.current;
          const tripLive = ['requested', 'accepted', 'rider_arrived', 'in_progress'].includes(
            current?.status
          );
          // Stop sharing when trip ends / cancels (GPS stays local for map only)
          if (!tripLive) return;

          const asTripRider =
            current &&
            rider?.id &&
            Number(current.rider_id) === Number(rider.id);
          const asTripPassenger =
            current && Number(current.passenger_id) === Number(user?.id);

          if (asTripRider) {
            setRiderLoc(coords);
            if (sock.connected) {
              sock.emit('rider:location', {
                rider_id: rider.id,
                ride_id: rideId,
                lat: coords.latitude,
                lng: coords.longitude,
              });
            }
          } else if (asTripPassenger) {
            setPassengerLoc(coords);
            rideApi.ping(rideId, { lat: coords.latitude, lng: coords.longitude }).catch(() => {});
            if (sock.connected) {
              sock.emit('passenger:location', {
                ride_id: rideId,
                lat: coords.latitude,
                lng: coords.longitude,
              });
            }
          }
        },
        {
          timeInterval: 1200,
          distanceInterval: 3,
        }
      );
      return true;
    };
    startLiveGpsRef.current = startLiveGps;
    startLiveGps();
    return () => {
      socket.off('ride:location', onRideLocation);
      socket.off('rider:location', onRiderLocation);
      socket.off('passenger:location', onPassengerLocation);
      socket.off('ride:updated', onRideUpdated);
      socket.off('ride:offer_declined', onOfferDeclined);
      socket.off('ride:offer_expired', onOfferExpired);
      socket.off('connect', joinRideRoom);
      clearInterval(interval);
      startLiveGpsRef.current = null;
      if (locWatchRef.current) {
        locWatchRef.current.remove?.();
        locWatchRef.current = null;
      }
    };
  }, [rideId, user?.id, user?.role, rider?.id]);

  // Tear down trip GPS sharing when the ride is no longer live
  useEffect(() => {
    if (isActive || viewOnly) return undefined;
    if (locWatchRef.current) {
      locWatchRef.current.remove?.();
      locWatchRef.current = null;
    }
    setGpsReady(false);
    return undefined;
  }, [isActive, viewOnly, ride?.status]);

  const enableLiveGpsAndRecenter = async () => {
    setGpsBusy(true);
    try {
      const ok = startLiveGpsRef.current
        ? await startLiveGpsRef.current()
        : (await ensurePhoneGps()).ok;
      if (!ok) {
        Alert.alert(t('allowGpsTitle'), t('gpsDeniedBody'), [
          { text: t('openGpsSettings'), onPress: () => Linking.openSettings?.().catch(() => {}) },
          { text: t('enableGpsCta'), onPress: () => enableLiveGpsAndRecenter() },
          { text: 'OK', style: 'cancel' },
        ]);
        return;
      }
      setFollowRider(true);
      const here = myLoc || riderLoc || passengerLoc;
      const region = regionFromCoords(here, STREET_DELTA * 0.85);
      if (region && mapRef.current?.animateToRegion) {
        mapRef.current.animateToRegion(region, 500);
      }
    } finally {
      setGpsBusy(false);
    }
  };

  useEffect(() => {
    if (!ride?.offer_expires_at || ride.status !== 'requested' || !ride.rider_id) {
      setOfferCountdown(null);
      return undefined;
    }
    const tick = () => {
      const left = Math.max(
        0,
        Math.floor((new Date(ride.offer_expires_at).getTime() - Date.now()) / 1000)
      );
      setOfferCountdown(left);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [ride?.offer_expires_at, ride?.status, ride?.rider_id]);

  // When the 10-minute countdown hits 0, show "No response" and ask to pick another rider
  useEffect(() => {
    if (!isTripPassenger) return undefined;
    if (offerCountdown !== 0) return undefined;
    if (!ride || ride.status !== 'requested' || !ride.rider_id) return undefined;
    if (expireTriggered.current) return undefined;
    expireTriggered.current = true;
    const name = ride.rider_name || lastOfferedRiderName.current || t('rider');
    lastOfferedRiderName.current = name;
    setOfferNotice({ type: 'expired', name });
    setChoosingAnother(false);
    showToast?.(t('noResponseBody', { name }), 'warning');
    rideApi
      .checkOffer(rideId)
      .then(() => load())
      .catch(() => load());
    return undefined;
  }, [offerCountdown, ride?.id, ride?.status, ride?.rider_id, isTripPassenger, rideId, t, showToast]);

  useEffect(() => {
    if (!ride?.search_expires_at || ride.status !== 'requested') {
      setSearchCountdown(null);
      return undefined;
    }
    const tick = () => {
      const left = Math.max(
        0,
        Math.floor((new Date(ride.search_expires_at).getTime() - Date.now()) / 1000)
      );
      setSearchCountdown(left);
    };
    tick();
    const id = setInterval(tick, 1000);
    return () => clearInterval(id);
  }, [ride?.search_expires_at, ride?.status]);

  useEffect(() => {
    if (!ride || ride.status !== 'requested') return undefined;
    const socket = getSocket();
    const joinNearby = () => socket.emit('join:nearby');
    joinNearby();
    const onLoc = (p) => {
      if (!p?.rider_id || p.lat == null) return;
      setNearbyRiders((prev) => {
        const idx = prev.findIndex((r) => String(r.rider_id) === String(p.rider_id));
        if (idx < 0) return prev;
        const next = [...prev];
        next[idx] = { ...next[idx], current_lat: p.lat, current_lng: p.lng };
        return next;
      });
    };
    socket.on('rider:location', onLoc);
    socket.on('connect', joinNearby);
    return () => {
      socket.emit('leave:nearby');
      socket.off('rider:location', onLoc);
      socket.off('connect', joinNearby);
    };
  }, [ride?.status, ride?.pickup_lat]);

  // After accept, open the live map quickly so tracking feels immediate
  useEffect(() => {
    if (!showAcceptedHero || ride?.status !== 'accepted' || !isTripPassenger) return undefined;
    const id = setTimeout(() => setShowAcceptedHero(false), 1200);
    return () => clearTimeout(id);
  }, [showAcceptedHero, ride?.status, isTripPassenger]);

  const followCamAt = useRef(0);
  // Smooth camera: passenger follows moto; rider follows next stop / own GPS on GENDA map
  useEffect(() => {
    if (!followRider || !isActive || !mapRef.current?.animateToRegion) return;
    if (showAcceptedHero && isTripPassenger) return;
    const now = Date.now();
    if (now - followCamAt.current < 3500) return;
    followCamAt.current = now;
    const toPickup = ['requested', 'accepted', 'rider_arrived'].includes(ride?.status);
    const stop = toPickup
      ? passengerLoc ||
        (Number.isFinite(Number(ride?.pickup_lat))
          ? { latitude: Number(ride.pickup_lat), longitude: Number(ride.pickup_lng) }
          : null)
      : Number.isFinite(Number(ride?.dropoff_lat))
        ? { latitude: Number(ride.dropoff_lat), longitude: Number(ride.dropoff_lng) }
        : null;
    if (isRider) {
      if (inAppNav && stop && (myLoc || riderLoc)) {
        const points = [myLoc || riderLoc, stop, passengerLoc].filter(
          (p) => Number.isFinite(p?.latitude) && Number.isFinite(p?.longitude)
        );
        if (points.length > 1 && mapRef.current.fitToCoordinates) {
          mapRef.current.fitToCoordinates(points, {
            edgePadding: { top: 100, right: 48, bottom: 260, left: 48 },
            animated: true,
          });
          return;
        }
      }
      const cam = myLoc || riderLoc || stop;
      const region = regionFromCoords(cam, STREET_DELTA * 0.85);
      if (region) mapRef.current.animateToRegion(region, 700);
      return;
    }
    // Passenger: follow the moto pin
    const region = regionFromCoords(riderLoc || stop, STREET_DELTA * 0.85);
    if (region) mapRef.current.animateToRegion(region, 700);
  }, [
    followRider,
    inAppNav,
    isActive,
    isRider,
    riderLoc?.latitude,
    riderLoc?.longitude,
    myLoc?.latitude,
    myLoc?.longitude,
    passengerLoc?.latitude,
    ride?.status,
    ride?.pickup_lat,
    ride?.dropoff_lat,
    showAcceptedHero,
  ]);

  const sendOffer = async (rider) => {
    if (!rider?.rider_id || offering) return;
    setOffering(true);
    try {
      await rideApi.offerToRider(rideId, rider.rider_id);
      setPreviewRider(null);
      setOfferNotice(null);
      setChoosingAnother(false);
      await load();
    } catch (err) {
      Alert.alert(t('error'), getApiError(err, t));
    } finally {
      setOffering(false);
    }
  };

  const fare = ride?.final_price || ride?.estimated_price || ride?.amount_to_pay_rider;

  const onSos = async () => {
    try {
      let lat = null;
      let lng = null;
      try {
        const loc = await Location.getCurrentPositionAsync({});
        lat = loc.coords.latitude;
        lng = loc.coords.longitude;
      } catch {
        /* optional */
      }
      await rideApi.sos(rideId, { lat, lng });
      Alert.alert(t('sos'), t('sosSent'));
    } catch (err) {
      Alert.alert(t('error'), getApiError(err, t));
    }
  };

  const canEndTrip = ride?.status === 'in_progress' && nearDest;

  const updateRideStatus = async (nextStatus, busyKey) => {
    if (statusLock.current || !rideId) return;
    statusLock.current = true;
    setStatusBusy(busyKey);
    try {
      await rideApi.updateStatus(rideId, nextStatus);
      await load();
      showToast(
        nextStatus === 'rider_arrived'
          ? t('arrivedPickupToast')
          : nextStatus === 'in_progress'
            ? t('startTrip')
            : t('tripCompleted'),
        'success'
      );
    } catch (err) {
      const msg = localizedError(t, err?.response?.data?.message || err.message);
      Alert.alert(t('error'), msg || t('error'));
    } finally {
      statusLock.current = false;
      setStatusBusy(null);
    }
  };

  const markArrived = () => updateRideStatus('rider_arrived', 'arrive');
  const startTrip = async () => {
    if (statusLock.current || !rideId) return;
    if (!['accepted', 'rider_arrived'].includes(ride?.status)) return;
    statusLock.current = true;
    setStatusBusy('start');
    try {
      if (ride.status === 'accepted') {
        await rideApi.updateStatus(rideId, 'rider_arrived');
      }
      await rideApi.updateStatus(rideId, 'in_progress');
      await load();
      showToast(t('startTrip'), 'success');
    } catch (err) {
      const msg = localizedError(t, err?.response?.data?.message || err.message);
      Alert.alert(t('error'), msg || t('error'));
    } finally {
      statusLock.current = false;
      setStatusBusy(null);
    }
  };

  const endTrip = async () => {
    if (statusLock.current) return;
    if (ride?.status !== 'in_progress') {
      showRideEvent({
        icon: '⚠️',
        title: t('error'),
        body: t('mustStartTripFirst'),
        primaryLabel: t('continue'),
      });
      return;
    }
    if (!nearDest) {
      showRideEvent({
        icon: '📍',
        title: t('error'),
        body: t('cannotCompleteTooFar'),
        detail: t('endTripNearDestHint'),
        primaryLabel: t('continue'),
      });
      return;
    }
    statusLock.current = true;
    setStatusBusy('end');
    try {
      await rideApi.updateStatus(rideId, 'completed');
      await load();
      showRideEvent({
        icon: '🏁',
        title: t('tripCompleted'),
        body: isRider
          ? t('tripCompletedPayRider', { fare })
          : t('tripCompletedPayPassenger', { fare }),
        detail: t('payOutsideAppNote'),
        primaryLabel: t('continue'),
      });
      showToast(t('tripCompleted'), 'success');
    } catch (err) {
      const msg = localizedError(t, err?.response?.data?.message || err.message);
      showRideEvent({
        icon: '⚠️',
        title: t('error'),
        body: msg || t('cannotCompleteTooFar'),
        primaryLabel: t('continue'),
      });
    } finally {
      statusLock.current = false;
      setStatusBusy(null);
    }
  };

  const cancelTrip = async () => {
    if (statusLock.current) return;
    const requested = ride?.status === 'requested';
    const confirmed = await confirmAction({
      title: requested ? t('cancelRequest') : t('cancelTrip'),
      message: requested ? t('cancelRequestConfirm') : t('cancelTripConfirm'),
      confirmLabel: t('yesCancel'),
      cancelLabel: t('keepTrip'),
    });
    if (!confirmed || statusLock.current) return;
    statusLock.current = true;
    setStatusBusy('cancel');
    try {
      await rideApi.updateStatus(rideId, 'cancelled');
      if (locWatchRef.current) {
        locWatchRef.current.remove?.();
        locWatchRef.current = null;
      }
      setGpsReady(false);
      navigation.navigate('Main', { screen: 'History' });
    } catch (err) {
      Alert.alert(t('error'), localizedError(t, err?.response?.data?.message || err.message));
    } finally {
      statusLock.current = false;
      setStatusBusy(null);
    }
  };

  const submitRating = async () => {
    if (!score) {
      Alert.alert(t('error'), t('selectStars'));
      return;
    }
    try {
      await rideApi.rate(rideId, { score, comment });
      setRated(true);
      Alert.alert(t('success'), t('ratingSaved'));
    } catch (err) {
      Alert.alert(t('error'), getApiError(err, t));
    }
  };

  const pickup = toLatLng(ride?.pickup_lat, ride?.pickup_lng);
  const drop = toLatLng(ride?.dropoff_lat, ride?.dropoff_lng);
  const headingToPickup = ['requested', 'accepted', 'rider_arrived'].includes(ride?.status);
  const nextStop = ride
    ? headingToPickup
      ? passengerLoc || pickup
      : drop
    : null;
  const mover = isRider ? myLoc || riderLoc : riderLoc;
  const followTarget = mover || passengerLoc || myLoc || pickup;
  const nearby = useNearbyPlaces(followTarget || pickup);
  const routeColor =
    ride?.status === 'completed'
      ? '#16A34A'
      : headingToPickup
        ? MapColors.passenger
        : Colors.primary;

  // Fit full road route when viewing history / completed trip
  useEffect(() => {
    if (!ride || isActive || followRider) return;
    if (routeCoords.length < 2 || !mapRef.current?.fitToCoordinates) return;
    const key = `${ride.id}:${routeCoords.length}`;
    if (historyFitted.current === key) return;
    historyFitted.current = key;
    const tmr = setTimeout(() => {
      mapRef.current?.fitToCoordinates(routeCoords, {
        edgePadding: { top: 120, right: 44, bottom: 320, left: 44 },
        animated: true,
      });
    }, 350);
    return () => clearTimeout(tmr);
  }, [ride?.id, ride?.status, routeCoords.length, isActive, followRider]);

  useEffect(() => {
    if (!riderLoc || !isActive) return;
    setTrail((prev) => {
      const last = prev[prev.length - 1];
      if (
        last &&
        haversineKm(last, riderLoc) * 1000 < 10
      ) {
        return prev;
      }
      return [...prev.slice(-100), riderLoc];
    });
  }, [riderLoc?.latitude, riderLoc?.longitude, isActive]);

  useEffect(() => {
    setTrail([]);
    pickupReachedAlerted.current = false;
    destReachedAlerted.current = false;
  }, [rideId]);

  let headingText = '';
  if (ride) {
    if (isRider) {
      headingText = headingToPickup
        ? t('goingToPickup', { name: ride.passenger_name || t('passenger') })
        : t('goingToDrop', { place: ride.dropoff_address || t('destination') });
    } else if (ride.status === 'rider_arrived') {
      headingText = t('riderAtPickup');
    } else if (headingToPickup) {
      headingText = t('riderComingToYou');
    } else {
      headingText = t('goingToDrop', { place: ride.dropoff_address || t('destination') });
    }
  }

  useEffect(() => {
    if (!followTarget || !nextStop || !mapRef.current || followRider) return;
    const key = `${ride?.status}:${Number(followTarget.latitude).toFixed(3)}:${Number(nextStop.latitude).toFixed(3)}`;
    if (fittedKey.current === key) return;
    fittedKey.current = key;
    const points = [followTarget, nextStop, pickup, drop].filter(
      (p) => Number.isFinite(p?.latitude) && Number.isFinite(p?.longitude)
    );
    if (points.length > 1 && mapRef.current.fitToCoordinates) {
      mapRef.current.fitToCoordinates(points, {
        edgePadding: { top: 120, right: 44, bottom: 340, left: 44 },
        animated: true,
      });
    }
  }, [ride?.status, followTarget?.latitude, nextStop?.latitude, followRider]);

  useEffect(() => {
    lastRouteAt.current = 0;
    fittedKey.current = '';
  }, [ride?.status]);

  useEffect(() => {
    if (!isActive || !nextStop) return;
    const from = mover || pickup;
    if (!from) return;
    const now = Date.now();
    if (now - lastRouteAt.current < 10000) return;
    lastRouteAt.current = now;
    loadRoute(from, nextStop);
  }, [mover?.latitude, mover?.longitude, ride?.status, nextStop?.latitude, nextStop?.longitude]);

  useEffect(() => {
    if (!ride) return;
    const dest = {
      latitude: Number(ride.dropoff_lat),
      longitude: Number(ride.dropoff_lng),
    };
    const pick = {
      latitude: Number(ride.pickup_lat),
      longitude: Number(ride.pickup_lng),
    };
    if (!Number.isFinite(dest.latitude) || !Number.isFinite(dest.longitude)) return;
    const here = myLoc || (isRider ? riderLoc : passengerLoc) || riderLoc;
    const nearD = here ? haversineKm(here, dest) * 1000 <= ARRIVE_METERS : false;
    const nearP = here && Number.isFinite(pick.latitude)
      ? haversineKm(here, pick) * 1000 <= ARRIVE_METERS
      : false;
    setNearDest(nearD);
    setNearPickup(nearP);

    if (
      nearP &&
      ['accepted', 'rider_arrived'].includes(ride.status) &&
      !pickupReachedAlerted.current
    ) {
      pickupReachedAlerted.current = true;
      showToast(t('arrivedPickupToast'), 'success');
    }

    if (ride.arrived_confirmed != null || arrivedYes != null) return;
    if (arrivedPrompted.current) return;
    if (nearD || ride.status === 'completed') {
      arrivedPrompted.current = true;
      setAskLived(true);
    }
  }, [
    ride?.id,
    ride?.status,
    ride?.arrived_confirmed,
    ride?.dropoff_lat,
    ride?.pickup_lat,
    myLoc?.latitude,
    myLoc?.longitude,
    passengerLoc?.latitude,
    riderLoc?.latitude,
    arrivedYes,
    isRider,
    showToast,
    t,
  ]);

  useEffect(() => {
    if (!ride || ride.status !== 'in_progress' || !nearDest || destReachedAlerted.current) return;
    destReachedAlerted.current = true;
    const place = ride.dropoff_address || t('destination');
    showToast(t('arrivedToast', { place }), 'success');
    showRideEvent({
      icon: '🎯',
      accent: '#22C55E',
      title: t('destinationReachedTitle'),
      body: t('destinationReachedBody', { place }),
      primaryLabel: t('continue'),
    });
  }, [ride?.status, nearDest, ride?.dropoff_address, showRideEvent, showToast, t]);

  const confirmLived = async (yes) => {
    setAskLived(false);
    setArrivedYes(yes);
    try {
      const here = myLoc || passengerLoc || riderLoc;
      await rideApi.confirmArrival(rideId, {
        lived_there: yes,
        lat: here?.latitude,
        lng: here?.longitude,
      });
      await load();
    } catch {
      /* still keep the answer on this phone if the live API is not updated yet */
    }
  };

  if (!ride) {
    return <ScreenLoader message={t('loadingRide')} />;
  }

  const passengerWaiting =
    isTripPassenger &&
    ride.status === 'requested' &&
    !!ride.rider_id &&
    !offerNotice;

  // Orange/red full-bleed: rider timed out or declined — ask passenger to pick another
  const passengerOfferFailed =
    isTripPassenger &&
    ride.status === 'requested' &&
    !!offerNotice &&
    !choosingAnother;

  const passengerAcceptedHero =
    isTripPassenger &&
    ride.status === 'accepted' &&
    showAcceptedHero;

  if (passengerWaiting || passengerOfferFailed || passengerAcceptedHero) {
    const mode = passengerWaiting
      ? 'waiting'
      : passengerAcceptedHero
        ? 'accepted'
        : offerNotice?.type === 'declined'
          ? 'declined'
          : 'expired';
    const motoLine = [ride.brand, ride.model, ride.moto_type].filter(Boolean).join(' · ');
    return (
      <RideOfferStatus
        mode={mode}
        t={t}
        riderName={
          mode === 'waiting' || mode === 'accepted'
            ? ride.rider_name
            : offerNotice?.name || ride.rider_name
        }
        riderAvatar={ride.rider_avatar || ride.avatar_url}
        pickup={ride.pickup_address}
        dropoff={ride.dropoff_address}
        plate={ride.plate_number}
        moto={motoLine}
        etaLabel={
          liveEta
            ? `${Math.max(1, Math.round(liveEta / 60))} min away`
            : ride.eta_seconds
              ? `${Math.max(1, Math.round(ride.eta_seconds / 60))} min away`
              : null
        }
        distanceLabel={
          liveKm != null
            ? `${liveKm} km`
            : ride.distance_km != null
              ? `${ride.distance_km} km`
              : null
        }
        offerSecondsLeft={offerCountdown ?? 120}
        offerTotalSeconds={
          ride.offer_expires_at && ride.created_at
            ? Math.max(
                60,
                Math.min(
                  180,
                  Math.round(
                    (new Date(ride.offer_expires_at).getTime() -
                      new Date(ride.created_at).getTime()) /
                      1000
                  )
                )
              )
            : 120
        }
        fare={ride.estimated_price ?? fare}
        onCancel={cancelTrip}
        cancelBusy={statusBusy === 'cancel'}
        onChooseAnother={() => {
          setChoosingAnother(true);
          setOfferNotice(null);
          loadNearbyForSearch(ride);
        }}
        onTrack={() => setShowAcceptedHero(false)}
        onContact={
          ride.rider_phone
            ? () => Linking.openURL(`tel:${String(ride.rider_phone).replace(/\s/g, '')}`)
            : undefined
        }
      />
    );
  }

  const line = (routeCoords.length > 1 ? routeCoords : [mover || pickup, nextStop]).filter(
    (p) => Number.isFinite(p?.latitude) && Number.isFinite(p?.longitude)
  );

  const centerOnMyGps = () => {
    const here = myLoc || riderLoc;
    const region = regionFromCoords(here, STREET_DELTA);
    if (region && mapRef.current?.animateToRegion) {
      mapRef.current.animateToRegion(region);
    }
  };

  const goHome = () => {
    if (choosingAnother && previewRider) {
      setPreviewRider(null);
      return;
    }
    const homeScreen = user?.role === 'rider' ? 'Duty' : 'Home';
    try {
      navigation.navigate('Main', { screen: homeScreen });
    } catch {
      if (navigation.canGoBack?.()) navigation.goBack();
      else navigation.navigate('Main');
    }
  };

  const openTripNavigation = () => {
    const from = mover || myLoc || pickup;
    const to = nextStop;
    if (!to || !Number.isFinite(Number(to.latitude)) || !Number.isFinite(Number(to.longitude))) {
      showToast?.(t('missingPlaces'), 'error');
      return;
    }
    // Stay inside GENDA map — never open Google Maps / external apps
    setInAppNav(true);
    setFollowRider(true);
    setShowAcceptedHero(false);
    try {
      const points = [from, to, pickup, drop, riderLoc, passengerLoc].filter(
        (p) => Number.isFinite(p?.latitude) && Number.isFinite(p?.longitude)
      );
      if (points.length > 1 && mapRef.current?.fitToCoordinates) {
        mapRef.current.fitToCoordinates(points, {
          edgePadding: { top: 90, right: 48, bottom: 260, left: 48 },
          animated: true,
        });
      } else {
        const region = regionFromCoords(to, STREET_DELTA);
        if (region) mapRef.current?.animateToRegion?.(region);
      }
    } catch {
      /* ignore map focus failures */
    }
    if (isRider) {
      showToast?.(
        headingToPickup ? t('trackingPassengerOnMap') : t('trackingDestinationOnMap'),
        'success'
      );
    } else {
      showToast?.(t('trackingMotoOnMap'), 'success');
    }
  };

  return (
    <View style={styles.container}>
      <View style={[styles.trackTopBar, { top: insets.top + 8 }]} pointerEvents="box-none">
        {isRider ? (
          <View style={styles.riderTopRow}>
            <TouchableOpacity style={styles.backBtn} onPress={goHome} activeOpacity={0.85}>
              <FontAwesome5 name="arrow-left" size={13} color={Colors.primary} />
              <Text style={styles.backText}>{t('backHome')}</Text>
            </TouchableOpacity>
            <View style={[styles.riderStatusCard, elevation(2), { flex: 1 }]}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={styles.riderStatusTitle}>
                  {ride.status === 'completed'
                    ? t('tripCompleted')
                    : ride.status === 'in_progress'
                      ? t('driveToDestination')
                      : t('goToPickup')}
                </Text>
                <Text style={styles.riderStatusSub} numberOfLines={1}>
                  {ride.status === 'completed'
                    ? t('readyForNextRequest')
                    : liveEta != null
                      ? ride.status === 'in_progress'
                        ? t('minutesRemainingShort', {
                            n: Math.max(1, Math.round(liveEta / 60)),
                          })
                        : t('minutesAwayShort', {
                            n: Math.max(1, Math.round(liveEta / 60)),
                          })
                      : headingText}
                </Text>
              </View>
              <View
                style={[
                  styles.liveBadge,
                  ride.status === 'completed' && styles.doneBadge,
                ]}
              >
                {ride.status !== 'completed' ? <View style={styles.liveDot} /> : null}
                <Text style={styles.liveBadgeText}>
                  {ride.status === 'completed' ? 'Done' : 'LIVE'}
                </Text>
              </View>
            </View>
          </View>
        ) : (
          <>
            <TouchableOpacity
              style={styles.backBtn}
              onPress={goHome}
              activeOpacity={0.85}
            >
              <FontAwesome5 name="arrow-left" size={13} color={Colors.primary} />
              <Text style={styles.backText}>
                {choosingAnother ? t('chooseAnotherRider') : t('backHome')}
              </Text>
            </TouchableOpacity>
            <View
              style={[
                styles.liveBadge,
                ride.status === 'completed' && styles.doneBadge,
                ride.status === 'requested' && styles.findBadge,
              ]}
            >
              {ride.status !== 'completed' && ride.status !== 'requested' ? (
                <View style={styles.liveDot} />
              ) : null}
              <Text style={styles.liveBadgeText}>
                {ride.status === 'completed'
                  ? 'Done'
                  : ride.status === 'requested'
                    ? '…'
                    : 'LIVE'}
              </Text>
            </View>
          </>
        )}
      </View>
      {!gpsReady ? (
        <TouchableOpacity
          style={[styles.gpsEnableBanner, { top: insets.top + 56 }]}
          onPress={enableLiveGpsAndRecenter}
          activeOpacity={0.88}
          disabled={gpsBusy}
        >
          {gpsBusy ? (
            <ActivityIndicator color="#fff" size="small" />
          ) : (
            <FontAwesome5 name="location-arrow" size={12} color="#fff" />
          )}
          <Text style={styles.gpsEnableBannerText}>
            {gpsBusy ? t('waitingGps') : t('enableGpsBanner')}
          </Text>
          {!gpsBusy ? <Text style={styles.gpsEnableCta}>{t('enableGpsCta')}</Text> : null}
        </TouchableOpacity>
      ) : null}
      <View style={styles.mapPane}>
      <MapView
        ref={mapRef}
        style={styles.mapFill}
        initialRegion={
          pickup
            ? { ...pickup, latitudeDelta: STREET_DELTA, longitudeDelta: STREET_DELTA }
            : {
                latitude: -1.9441,
                longitude: 30.0619,
                latitudeDelta: STREET_DELTA,
                longitudeDelta: STREET_DELTA,
              }
        }
        showsUserLocation={gpsReady}
        followsUserLocation={gpsReady && followRider && !isRider}
        onPanDrag={() => {
          if (followRider) setFollowRider(false);
          if (inAppNav) setInAppNav(false);
        }}
      >
        <PoiLayer places={nearby} onSelect={setSelectedPoi} />
        {pickup ? (
          <Marker
            coordinate={pickup}
            title={t('pickup')}
            description={ride.pickup_address || t('pickup')}
            pinColor={MapColors.pickup}
            kind="pickup"
            label="A"
          />
        ) : null}
        {drop ? (
          <Marker
            coordinate={drop}
            title={t('destination')}
            description={ride.dropoff_address || t('destination')}
            pinColor={MapColors.dropoff}
            kind="drop"
            label="B"
          />
        ) : null}
        {isFiniteCoord(passengerLoc?.latitude, passengerLoc?.longitude) ? (
          <Marker
            coordinate={passengerLoc}
            title={isRider ? t('passengerLive') : t('myGps')}
            description={ride.passenger_name || t('liveTracking')}
            pinColor={MapColors.passenger || '#3B7DD8'}
            kind="passenger"
            label={String(ride.passenger_name || t('passenger') || 'P').slice(0, 10)}
            tracksViewChanges
          />
        ) : null}
        {isFiniteCoord(riderLoc?.latitude, riderLoc?.longitude) ? (
          <Marker
            coordinate={riderLoc}
            title={isRider ? t('myGps') : t('riderLive')}
            description={ride.rider_name || t('liveTracking')}
            pinColor={MapColors.rider || '#EAB308'}
            kind="rider"
            label=""
            tracksViewChanges
          />
        ) : null}
        {!isRider &&
        ride.status === 'requested' &&
        !ride.rider_id &&
        nearbyRiders.length
          ? nearbyRiders
              .filter((r) => isFiniteCoord(r.current_lat, r.current_lng))
              .slice(0, 12)
              .map((r) => (
                <Marker
                  key={`near-${r.rider_id}`}
                  coordinate={{
                    latitude: Number(r.current_lat),
                    longitude: Number(r.current_lng),
                  }}
                  title={r.full_name}
                  description={`★ ${Number(r.rating_avg || 0).toFixed(1)}`}
                  pinColor="#16A34A"
                  kind="rider"
                  label=""
                  tracksViewChanges
                  onPress={() => setPreviewRider(r)}
                />
              ))
          : null}
        {trail.length > 1 ? (
          <Polyline coordinates={trail} strokeColor="rgba(34,197,94,0.55)" strokeWidth={4} dashed />
        ) : null}
        {line.length > 1 ? (
          <>
            <Polyline coordinates={line} strokeColor="#ffffff" strokeWidth={12} />
            <Polyline
              coordinates={line}
              strokeColor={MapColors.route || routeColor}
              strokeWidth={7}
            />
          </>
        ) : null}
      </MapView>
      </View>

      <View
        style={[
          styles.mapChrome,
          { top: insets.top + (isRider ? 78 : 56), pointerEvents: 'box-none' },
        ]}
      >
        {!isRider ? (
          <View style={styles.phaseChip}>
            <Text style={styles.phaseChipText}>
              {headingToPickup ? t('phaseToPassenger') : t('phaseToDestination')}
            </Text>
          </View>
        ) : null}
        {!isRider && liveEta != null && ['accepted', 'rider_arrived', 'in_progress'].includes(ride.status) ? (
          <View style={styles.etaLiveChip}>
            <FontAwesome5 name="clock" size={11} color="#fff" />
            <Text style={styles.etaLiveText}>
              {Math.max(1, Math.round(liveEta / 60))} min
              {liveKm != null ? ` · ${liveKm} km` : ''}
            </Text>
          </View>
        ) : null}
        {!isRider ? (
          <TripRoutePopup
            t={t}
            fromPlace={parsePlace(ride.pickup_place, ride.pickup_address)}
            toPlace={parsePlace(ride.dropoff_place, ride.dropoff_address)}
            live={isActive}
            arrived={arrivedYes === true || (arrivedYes == null && (nearDest || ride.status === 'completed'))}
          />
        ) : null}
        {selectedPoi ? (
          <View style={{ marginTop: 8 }}>
            <PlaceDetailsCard place={selectedPoi} t={t} onClose={() => setSelectedPoi(null)} />
          </View>
        ) : null}
        {askLived ? (
          <View style={styles.askBox}>
            <Text style={styles.askTitle}>{t('arrivedHereTitle')}</Text>
            <Text style={styles.askBody}>
              {t('livedThereAsk')} {ride.dropoff_address || t('destination')}
            </Text>
            <View style={styles.askRow}>
              <TouchableOpacity style={styles.askYes} onPress={() => confirmLived(true)}>
                <Text style={styles.askYesText}>{t('livedThereYes')}</Text>
              </TouchableOpacity>
              <TouchableOpacity style={styles.askNo} onPress={() => confirmLived(false)}>
                <Text style={styles.askNoText}>{t('livedThereNo')}</Text>
              </TouchableOpacity>
            </View>
          </View>
        ) : null}
        {nearDest && ride.status === 'in_progress' && !askLived ? (
          <View style={styles.arrivedBanner}>
            <Text style={styles.arrivedBannerText}>
              {t('arrivedToast', { place: ride.dropoff_address || t('destination') })}
            </Text>
          </View>
        ) : null}
        {nearPickup && headingToPickup && !nearDest ? (
          <View style={[styles.arrivedBanner, styles.arrivedBannerPickup]}>
            <Text style={styles.arrivedBannerText}>{t('arrivedPickupToast')}</Text>
          </View>
        ) : null}
      </View>

      {['accepted', 'rider_arrived', 'in_progress'].includes(ride.status) ? (
        <View style={[styles.trackFabs, { bottom: isDesktop ? 28 : '58%' }]}>
          <TouchableOpacity
            style={[styles.trackFab, (followRider || inAppNav) && styles.trackFabOn]}
            onPress={() => {
              setFollowRider((v) => !v);
              setInAppNav((v) => !v);
            }}
            activeOpacity={0.9}
          >
            <FontAwesome5
              name="location-arrow"
              size={14}
              color={followRider || inAppNav ? '#fff' : Colors.primary}
            />
            <Text style={[styles.trackFabText, (followRider || inAppNav) && styles.trackFabTextOn]}>
              {isRider
                ? headingToPickup
                  ? t('navigatePassenger')
                  : t('navigateDestination')
                : t('followRider')}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.trackFab, !gpsReady && styles.trackFabNeed]}
            onPress={enableLiveGpsAndRecenter}
            activeOpacity={0.9}
            disabled={gpsBusy}
            accessibilityLabel={gpsReady ? t('trackingMyGps') : t('enableGpsCta')}
          >
            {gpsBusy ? (
              <ActivityIndicator color={gpsReady ? Colors.primary : '#fff'} size="small" />
            ) : (
              <FontAwesome5
                name="crosshairs"
                size={14}
                color={gpsReady ? Colors.primary : '#fff'}
              />
            )}
            <Text style={[styles.trackFabText, !gpsReady && styles.trackFabTextOn]}>
              {gpsReady ? t('recenterMap') : t('enableGpsCta')}
            </Text>
          </TouchableOpacity>
        </View>
      ) : null}

      <ScrollView
        style={[styles.sheet, isDesktop && styles.sheetDesktop]}
        contentContainerStyle={{ paddingBottom: insets.bottom + 36 }}
      >
        {!isDesktop ? <View style={styles.sheetHandle} /> : null}
        {isDesktop ? (
          <Text style={styles.deskTrackLabel}>{t('liveTracking')}</Text>
        ) : null}

        {!isRider ? (
          <Text style={styles.heading}>
            {ride.status === 'requested'
              ? t('findingYourRider')
              : ride.status === 'completed'
                ? t('tripCompletedTitle')
                : ride.status === 'in_progress'
                  ? t('tripInProgressTitle')
                  : t('riderIsComing', {
                      name: (ride.rider_name || t('rider')).split(' ')[0],
                    })}
          </Text>
        ) : null}

        {!isRider ? (
          <View style={styles.passengerTripCard}>
            <View style={styles.passengerTripRow}>
              <View style={[styles.passengerDot, { backgroundColor: MapColors.pickup }]} />
              <Text style={styles.passengerTripText} numberOfLines={1}>
                {ride.pickup_address || t('pickup')}
              </Text>
            </View>
            <View style={styles.passengerTripRow}>
              <View style={[styles.passengerDot, { backgroundColor: MapColors.dropoff }]} />
              <Text style={styles.passengerTripText} numberOfLines={1}>
                {ride.dropoff_address || t('destination')}
              </Text>
            </View>
            <Text style={styles.price}>
              {fare} RWF{' '}
              <Text style={styles.fareSoft}>
                {ride.status === 'completed' ? '' : t('estimatedFareParen')}
              </Text>
            </Text>
          </View>
        ) : null}

        {!isRider ? (
          <Text style={styles.metaLine}>
            {liveKm != null ? liveKm : ride.distance_km} km · ~
            {Math.round((liveEta || ride.eta_seconds || 0) / 60)} {t('minRemaining')}
          </Text>
        ) : null}

        {!isRider &&
        (ride.rider_name || ride.rider_phone || ride.plate_number) &&
        ['accepted', 'rider_arrived', 'in_progress', 'completed'].includes(ride.status) ? (
          <View style={styles.riderMockCard}>
            <View style={styles.riderMockAvatar}>
              <Text style={styles.riderMockInitials}>
                {String(ride.rider_name || 'R')
                  .split(' ')
                  .map((p) => p[0])
                  .join('')
                  .slice(0, 2)
                  .toUpperCase()}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.riderMockName}>{ride.rider_name || t('rider')}</Text>
              <Text style={styles.riderMockMeta}>
                {t('verifiedPlate', { plate: ride.plate_number || '—' })}
              </Text>
            </View>
            {ride.rider_phone ? (
              <TouchableOpacity
                style={styles.riderCallFab}
                onPress={() =>
                  Linking.openURL(`tel:${String(ride.rider_phone).replace(/\s/g, '')}`)
                }
              >
                <FontAwesome5 name="phone" size={14} color="#fff" solid />
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        {isRider && (ride.passenger_name || ride.passenger_phone) ? (
          <View style={styles.riderMockCard}>
            <View style={[styles.riderMockAvatar, { backgroundColor: Colors.primary }]}>
              <Text style={[styles.riderMockInitials, { color: '#fff' }]}>
                {String(ride.passenger_name || 'P')
                  .trim()
                  .charAt(0)
                  .toUpperCase() || 'P'}
              </Text>
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.riderMockName}>
                {t('viewPassenger')}: {ride.passenger_name || t('passenger')}
              </Text>
              <Text style={styles.riderMockMeta}>{t('passengerViewOnly')}</Text>
            </View>
            {ride.passenger_phone ? (
              <TouchableOpacity
                style={styles.riderCallFab}
                onPress={() =>
                  Linking.openURL(`tel:${String(ride.passenger_phone).replace(/\s/g, '')}`)
                }
                accessibilityLabel={t('callPassenger')}
              >
                <FontAwesome5 name="phone" size={14} color="#fff" solid />
              </TouchableOpacity>
            ) : null}
          </View>
        ) : null}

        {isRider ? (
          <View style={styles.passengerTripCard}>
            <View style={styles.passengerTripRow}>
              <View style={[styles.passengerDot, { backgroundColor: MapColors.pickup }]} />
              <Text style={styles.passengerTripText} numberOfLines={1}>
                {ride.pickup_address || t('pickup')}
              </Text>
            </View>
            <View style={styles.passengerTripRow}>
              <View style={[styles.passengerDot, { backgroundColor: MapColors.dropoff }]} />
              <Text style={styles.passengerTripText} numberOfLines={1}>
                {ride.dropoff_address || t('destination')}
              </Text>
            </View>
            <Text style={styles.price}>
              {fare} RWF{' '}
              <Text style={styles.fareSoft}>{t('youReceive')}</Text>
            </Text>
          </View>
        ) : null}

        {['accepted', 'rider_arrived', 'in_progress', 'completed'].includes(ride.status) ? (
          <TripStatusStepper
            t={t}
            step={
              ride.status === 'completed'
                ? 2
                : ride.status === 'in_progress'
                  ? 1
                  : 0
            }
          />
        ) : null}

        {!isRider && !ride.rider_name && !ride.rider_phone && !ride.plate_number ? (
          <Text style={styles.meta}>
            {ride.status === 'no_rider'
              ? t('noRiderAcceptedBody')
              : ride.status === 'requested' && ride.rider_id
                ? t('waitingRiderResponse', { name: ride.rider_name || t('rider') })
                : ride.status === 'requested'
                  ? t('chooseAnotherRiderHint')
                  : t('waitingRider')}
          </Text>
        ) : null}

        {!isRider && ride.status === 'requested' && ride.rider_id && offerCountdown != null ? (
          <Text style={styles.countdown}>
            {t('riderResponseCountdown', {
              n: Math.floor(offerCountdown / 60),
              s: String(offerCountdown % 60).padStart(2, '0'),
            })}
          </Text>
        ) : null}

        {!isRider && ride.status === 'requested' && searchCountdown != null ? (
          <Text style={styles.searchCountdown}>
            {t('searchTimeRemaining', { n: Math.ceil(searchCountdown / 60) })}
          </Text>
        ) : null}

        {!isRider && offerNotice && ride.status === 'requested' ? (
          <View style={styles.noticeBox}>
            <Text style={styles.noticeTitle}>
              {offerNotice.type === 'rematching'
                ? t('searchingAnotherRiderTitle')
                : offerNotice.type === 'declined'
                  ? t('riderDeclinedRequest', { name: offerNotice.name || t('rider') })
                  : t('riderDidNotRespondTitle')}
            </Text>
            <Text style={styles.noticeBody}>
              {offerNotice.type === 'rematching'
                ? t('searchingAnotherRiderBody', { name: offerNotice.name || t('rider') })
                : offerNotice.type === 'declined'
                  ? t('riderDeclinedBody')
                  : t('riderDidNotRespondBody', { name: offerNotice.name || t('rider') })}
            </Text>
          </View>
        ) : null}

        {!isRider && ride.status === 'requested' && !ride.rider_id ? (
          <View style={{ marginTop: 12 }}>
            {previewRider ? (
              <RiderPreviewPanel
                rider={previewRider}
                fare={fare}
                t={t}
                loading={offering}
                onClose={() => setPreviewRider(null)}
                onRequest={() => sendOffer(previewRider)}
              />
            ) : (
              <>
                <View style={styles.chooseHead}>
                  <Text style={styles.sectionTitle}>{t('nearbyRidersTitle')}</Text>
                  {choosingAnother ? (
                    <Text style={styles.chooseHint}>{t('chooseAnotherRiderHint')}</Text>
                  ) : null}
                </View>
                {nearbyRiders.slice(0, 8).map((r) => (
                  <NearbyRiderCard
                    key={r.rider_id}
                    rider={r}
                    t={t}
                    fare={fare}
                    onPress={setPreviewRider}
                  />
                ))}
                {!nearbyRiders.length ? (
                  <Text style={styles.meta}>{t('noRidersNearby')}</Text>
                ) : null}
              </>
            )}
          </View>
        ) : null}

        {!isRider && ride.status === 'no_rider' ? (
          <View style={{ marginTop: 12, gap: 10 }}>
            <Text style={styles.noticeTitle}>{t('noRiderAcceptedTitle')}</Text>
            <TouchableOpacity
              style={styles.btn}
              onPress={() => navigation.navigate('BookRide')}
            >
              <Text style={styles.btnText}>{t('searchAgain')}</Text>
            </TouchableOpacity>
          </View>
        ) : null}
        {isActive && nextStop && (
          <TouchableOpacity
            style={[styles.nav, inAppNav && { backgroundColor: '#16A34A' }]}
            onPress={openTripNavigation}
            activeOpacity={0.9}
          >
            <Text style={styles.navText}>
              {isRider
                ? headingToPickup
                  ? t('navigatePassenger')
                  : t('navigateDestination')
                : t('navigateDestination') || t('followOnGendaMap')}
            </Text>
          </TouchableOpacity>
        )}

        {isActive && !isRider ? (
          <TouchableOpacity style={[styles.nav, { backgroundColor: Colors.primary }]} onPress={centerOnMyGps}>
            <Text style={styles.navText}>{t('myGps')}</Text>
          </TouchableOpacity>
        ) : null}

        {!isRider &&
        ['accepted', 'rider_arrived', 'in_progress'].includes(ride.status) ? (
          <View style={styles.passengerActions}>
            {ride.rider_phone ? (
              <TouchableOpacity
                style={styles.callRiderBtn}
                onPress={() =>
                  Linking.openURL(`tel:${String(ride.rider_phone).replace(/\s/g, '')}`)
                }
              >
                <Text style={styles.callRiderBtnText}>{t('callRider')}</Text>
              </TouchableOpacity>
            ) : null}
            {ride.rider_phone ? (
              <TouchableOpacity
                style={[styles.callRiderBtn, { backgroundColor: '#25D366' }]}
                onPress={() => {
                  const digits = String(ride.rider_phone).replace(/\D/g, '');
                  const wa = digits.startsWith('0') ? `250${digits.slice(1)}` : digits;
                  Linking.openURL(`https://wa.me/${wa}`).catch(() =>
                    Alert.alert(t('error'), t('couldNotOpenWhatsApp', { phone: ride.rider_phone }))
                  );
                }}
              >
                <Text style={styles.callRiderBtnText}>{t('whatsapp')}</Text>
              </TouchableOpacity>
            ) : null}
            <TouchableOpacity style={styles.sosOutline} onPress={onSos}>
              <Text style={styles.sosOutlineText}>{t('sosSupport')}</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {isRider &&
        ['accepted', 'rider_arrived', 'in_progress'].includes(ride.status) &&
        ride.passenger_phone ? (
          <View style={styles.passengerActions}>
            <TouchableOpacity
              style={styles.callRiderBtn}
              onPress={() =>
                Linking.openURL(`tel:${String(ride.passenger_phone).replace(/\s/g, '')}`)
              }
            >
              <Text style={styles.callRiderBtnText}>{t('callPassenger')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.callRiderBtn, { backgroundColor: '#25D366' }]}
              onPress={() => {
                const digits = String(ride.passenger_phone).replace(/\D/g, '');
                const wa = digits.startsWith('0') ? `250${digits.slice(1)}` : digits;
                Linking.openURL(`https://wa.me/${wa}`).catch(() =>
                  Alert.alert(t('error'), t('couldNotOpenWhatsApp', { phone: ride.passenger_phone }))
                );
              }}
            >
              <Text style={styles.callRiderBtnText}>{t('whatsapp')}</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {user?.role !== 'rider' && isActive && ride.status === 'requested' ? (
          <TouchableOpacity
            style={styles.cancelRequestBtn}
            onPress={cancelTrip}
            disabled={!!statusBusy}
          >
            {statusBusy === 'cancel' ? (
              <ActivityIndicator color={Colors.danger || '#DC2626'} />
            ) : (
              <Text style={styles.cancelRequestBtnText}>{t('cancelRequest')}</Text>
            )}
          </TouchableOpacity>
        ) : null}

        {isRider && ride.status === 'accepted' ? (
          <View style={styles.riderActionStack}>
            <TouchableOpacity
              style={[
                styles.btn,
                nearPickup ? null : styles.btnMuted,
                (!nearPickup || statusBusy) && styles.btnDisabled,
              ]}
              onPress={markArrived}
              disabled={!nearPickup || !!statusBusy}
            >
              {statusBusy === 'arrive' ? (
                <ActivityIndicator color={nearPickup ? '#fff' : Colors.onSurface} />
              ) : (
                <Text style={[styles.btnText, !nearPickup && styles.btnMutedText]}>
                  {t('arrived')}
                </Text>
              )}
            </TouchableOpacity>
            <TouchableOpacity style={[styles.btn, styles.btnMuted, styles.btnDisabled]} disabled>
              <Text style={[styles.btnText, styles.btnMutedText]}>{t('startTrip')}</Text>
            </TouchableOpacity>
            {!nearPickup ? (
              <Text style={styles.endHint}>{t('goToPickup')}</Text>
            ) : null}
            <TouchableOpacity style={styles.sosOutline} onPress={onSos}>
              <Text style={styles.sosOutlineText}>🚨 {t('sos')}</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {isRider && ride.status === 'rider_arrived' ? (
          <View style={styles.riderActionStack}>
            <TouchableOpacity
              style={[styles.btn, statusBusy && styles.btnDisabled]}
              onPress={startTrip}
              disabled={!!statusBusy}
            >
              {statusBusy === 'start' ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.btnText}>{t('startTrip')}</Text>
              )}
            </TouchableOpacity>
            <TouchableOpacity style={styles.sosOutline} onPress={onSos}>
              <Text style={styles.sosOutlineText}>🚨 {t('sos')}</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {isRider && ride.status === 'in_progress' ? (
          <View style={styles.riderActionStack}>
            <TouchableOpacity
              style={[
                styles.btn,
                canEndTrip ? null : styles.btnMuted,
                (!canEndTrip || statusBusy) && styles.btnDisabled,
              ]}
              onPress={endTrip}
              disabled={!canEndTrip || !!statusBusy}
            >
              {statusBusy === 'end' ? (
                <ActivityIndicator color={canEndTrip ? '#fff' : Colors.onSurface} />
              ) : (
                <Text style={[styles.btnText, !canEndTrip && styles.btnMutedText]}>
                  {t('endTrip')}
                </Text>
              )}
            </TouchableOpacity>
            {!canEndTrip ? (
              <Text style={styles.endHint}>{t('endTripNearDestHint')}</Text>
            ) : null}
            <TouchableOpacity style={styles.sosOutline} onPress={onSos}>
              <Text style={styles.sosOutlineText}>🚨 {t('sos')}</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {isRider && ride.status === 'completed' ? (
          <TouchableOpacity style={styles.btn} onPress={goHome}>
            <Text style={styles.btnText}>{t('backToDuty')}</Text>
          </TouchableOpacity>
        ) : null}

        <TouchableOpacity style={styles.homeOutline} onPress={goHome} activeOpacity={0.88}>
          <FontAwesome5 name="home" size={13} color={Colors.primary} style={{ marginRight: 8 }} />
          <Text style={styles.homeOutlineText}>{t('backHome')}</Text>
        </TouchableOpacity>

        {ride.status === 'completed' && !rated && !isRider ? (
          <View style={styles.rateBox}>
            <Text style={styles.rateTitle}>{t('rateYourRider')}</Text>
            <View style={styles.stars}>
              {[1, 2, 3, 4, 5].map((s) => (
                <TouchableOpacity key={s} onPress={() => setScore(s)}>
                  <Text style={[styles.star, score >= s && styles.starOn]}>★</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TextInput
              style={styles.comment}
              placeholder={t('commentOptional')}
              value={comment}
              onChangeText={setComment}
            />
            <TouchableOpacity style={styles.btn} onPress={submitRating}>
              <Text style={styles.btnText}>{t('submitRating')}</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.skipBtn}
              onPress={() => {
                setRated(true);
                if (navigation.canGoBack?.()) navigation.goBack();
                else navigation.navigate('Main', { screen: 'Home' });
              }}
            >
              <Text style={styles.skipBtnText}>{t('skipForNow')}</Text>
            </TouchableOpacity>
          </View>
        ) : null}
        {ride.status === 'completed' && !rated && isRider ? (
          <View style={styles.rateBox}>
            <Text style={styles.rateTitle}>{t('rateYourPassenger')}</Text>
            <View style={styles.stars}>
              {[1, 2, 3, 4, 5].map((s) => (
                <TouchableOpacity key={s} onPress={() => setScore(s)}>
                  <Text style={[styles.star, score >= s && styles.starOn]}>★</Text>
                </TouchableOpacity>
              ))}
            </View>
            <TextInput
              style={styles.comment}
              placeholder={t('commentOptional')}
              value={comment}
              onChangeText={setComment}
            />
            <TouchableOpacity style={styles.btn} onPress={submitRating}>
              <Text style={styles.btnText}>{t('submitRating')}</Text>
            </TouchableOpacity>
          </View>
        ) : null}
        {ride.status === 'completed' && rated ? (
          <View style={styles.rateDone}>
            <Text style={styles.rateDoneText}>{t('ratingSaved')}</Text>
          </View>
        ) : null}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#D6E4F5' },
  mapPane: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: '#D6E4F5',
    overflow: 'hidden',
  },
  mapFill: {
    flex: 1,
    width: '100%',
    height: '100%',
  },
  mapChrome: {
    position: 'absolute',
    left: 12,
    right: 12,
    zIndex: 6,
  },
  askBox: {
    marginTop: 8,
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  phaseChip: {
    alignSelf: 'flex-start',
    backgroundColor: 'rgba(26,29,38,0.82)',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginBottom: 8,
  },
  phaseChipText: { color: '#fff', fontWeight: '800', fontSize: 11, letterSpacing: 0.2 },
  arrivedBanner: {
    marginTop: 8,
    alignSelf: 'center',
    backgroundColor: Colors.success,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    maxWidth: '92%',
  },
  arrivedBannerPickup: { backgroundColor: MapColors.passenger },
  arrivedBannerText: { color: '#fff', fontWeight: '800', fontSize: 12, textAlign: 'center' },
  askTitle: { fontWeight: '800', fontSize: 14, color: Colors.onSurface },
  askBody: { marginTop: 4, color: Colors.muted, fontSize: 12, fontWeight: '600', lineHeight: 17 },
  askRow: { flexDirection: 'row', gap: 8, marginTop: 10 },
  askYes: {
    flex: 1,
    backgroundColor: Colors.primary,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  askYesText: { color: '#fff', fontWeight: '800', fontSize: 12 },
  askNo: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  askNoText: { color: Colors.onSurface, fontWeight: '800', fontSize: 12 },
  sheet: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    maxHeight: '55%',
    backgroundColor: Colors.surface,
    borderTopLeftRadius: Radius.xl,
    borderTopRightRadius: Radius.xl,
    padding: 24,
    ...elevation(2),
  },
  sheetDesktop: {
    top: 0,
    bottom: 0,
    left: 'auto',
    right: 0,
    width: 420,
    maxWidth: '42%',
    maxHeight: '100%',
    height: '100%',
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
    borderLeftWidth: 1,
    borderLeftColor: Colors.border,
    paddingTop: 28,
    ...(Platform.OS === 'web' ? { boxShadow: '-8px 0 28px rgba(26,29,38,0.08)' } : null),
  },
  deskTrackLabel: {
    color: Colors.primary,
    fontWeight: '800',
    fontSize: 12,
    letterSpacing: 0.6,
    marginBottom: 6,
  },
  sheetHandle: {
    alignSelf: 'center',
    width: 44,
    height: 5,
    borderRadius: Radius.pill,
    backgroundColor: Colors.border,
    marginBottom: 12,
  },
  statusPill: {
    alignSelf: 'flex-start',
    backgroundColor: Colors.primarySoft,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: Radius.pill,
    marginBottom: 8,
  },
  status: { fontWeight: '800', fontSize: 13, letterSpacing: 0.5 },
  heading: {
    fontWeight: '800',
    fontSize: 17,
    color: Colors.onSurface,
    marginBottom: 6,
    lineHeight: 24,
  },
  fareLabel: { marginTop: 8, color: Colors.muted, fontWeight: '700', fontSize: 13 },
  price: { fontSize: 32, fontWeight: '800', color: Colors.onSurface, marginTop: 2 },
  note: { marginTop: 6, color: Colors.muted, fontSize: 13 },
  metaLine: { marginTop: 10, color: Colors.onSurface, fontWeight: '600' },
  name: { fontSize: 18, fontWeight: '700', marginTop: 12, color: Colors.onSurface },
  meta: { color: Colors.muted, marginTop: 4, textTransform: 'capitalize' },
  countdown: { marginTop: 8, fontWeight: '800', color: Colors.primary, fontSize: 14 },
  searchCountdown: { marginTop: 4, fontSize: 12, color: Colors.muted, fontWeight: '600' },
  noticeBox: {
    marginTop: 12,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#FFF7ED',
    borderWidth: 1,
    borderColor: '#FDBA74',
  },
  noticeTitle: { fontWeight: '800', color: Colors.onSurface, fontSize: 14 },
  noticeBody: { marginTop: 4, color: Colors.muted, fontSize: 13, lineHeight: 18 },
  sectionTitle: { fontWeight: '800', color: Colors.onSurface, marginTop: 8, marginBottom: 4 },
  chooseHead: { marginBottom: 8 },
  chooseHint: { color: Colors.muted, fontSize: 13, marginTop: 4, fontWeight: '600' },
  nav: {
    marginTop: 14,
    backgroundColor: MapColors.navigate,
    height: Button.heightSm,
    borderRadius: Button.radius,
    alignItems: 'center',
    justifyContent: 'center',
  },
  navText: { color: '#fff', fontWeight: '800' },
  homeOutline: {
    marginTop: 12,
    marginBottom: 8,
    height: 46,
    borderRadius: 12,
    borderWidth: 1.5,
    borderColor: Colors.primary,
    backgroundColor: '#fff',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
  },
  homeOutlineText: { color: Colors.primary, fontWeight: '800', fontSize: 14 },
  riderTopRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    width: '100%',
  },
  callBtn: {
    marginTop: 10,
    backgroundColor: Colors.primarySoft,
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  callBtnText: { color: Colors.primary, fontWeight: '800', fontSize: 13 },
  sos: {
    marginTop: 14,
    backgroundColor: Colors.danger,
    height: 52,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sosText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  cancel: {
    marginTop: 10,
    borderWidth: 2,
    borderColor: Colors.danger,
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelText: { color: Colors.danger, fontWeight: '700' },
  btn: {
    marginTop: 14,
    backgroundColor: Colors.primary,
    height: Button.height,
    borderRadius: Button.radius,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnDisabled: { backgroundColor: '#B8B8C8' },
  btnText: { color: '#fff', fontWeight: '700' },
  endHint: { marginTop: 8, color: Colors.muted, fontSize: 13, lineHeight: 18, fontWeight: '600' },
  trackHint: {
    marginTop: 8,
    color: Colors.secondary,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '700',
  },
  rateBox: {
    marginTop: 16,
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  rateTitle: { fontWeight: '800', fontSize: 16, color: Colors.onSurface },
  rateHint: {
    marginTop: 6,
    color: Colors.onSurface,
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  ratePriority: {
    marginTop: 4,
    color: Colors.muted,
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 17,
  },
  rateDone: {
    marginTop: 14,
    backgroundColor: '#F0FDF4',
    borderRadius: 12,
    padding: 12,
  },
  rateDoneText: { color: '#15803D', fontWeight: '800', fontSize: 13 },
  stars: { flexDirection: 'row', gap: 8, marginVertical: 10 },
  star: { fontSize: 32, color: '#D1D5DB' },
  starOn: { color: Colors.accent },
  comment: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    padding: 12,
    marginBottom: 4,
    backgroundColor: '#fff',
  },
  backBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.surface,
    paddingHorizontal: 14,
    paddingVertical: 10,
    borderRadius: Radius.pill,
    ...elevation(1),
  },
  trackTopBar: {
    position: 'absolute',
    left: 12,
    right: 12,
    zIndex: 30,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
  },
  riderStatusCard: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 16,
    paddingHorizontal: 14,
    paddingVertical: 12,
  },
  riderStatusTitle: {
    fontSize: 16,
    fontWeight: '800',
    color: Colors.onSurface,
  },
  riderStatusSub: {
    marginTop: 2,
    fontSize: 13,
    fontWeight: '600',
    color: Colors.muted,
  },
  riderActionStack: { marginTop: 8, gap: 8 },
  btnMuted: {
    backgroundColor: '#E5E7EB',
  },
  btnMutedText: { color: Colors.onSurface },
  passengerTripCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 8,
    marginBottom: 8,
  },
  passengerTripRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  passengerDot: { width: 9, height: 9, borderRadius: 5 },
  passengerTripText: { flex: 1, fontSize: 13, fontWeight: '700', color: Colors.onSurface },
  fareSoft: { fontSize: 12, fontWeight: '600', color: Colors.muted },
  riderMockCard: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#fff',
    borderRadius: 14,
    padding: 10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  riderMockAvatar: {
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  riderMockInitials: { color: Colors.primary, fontWeight: '800', fontSize: 14 },
  riderMockName: { fontWeight: '800', fontSize: 15, color: Colors.onSurface },
  riderMockMeta: { marginTop: 2, color: Colors.muted, fontSize: 12, fontWeight: '600' },
  riderCallFab: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#16A34A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  passengerActions: { marginTop: 12, gap: 8 },
  callRiderBtn: {
    height: 48,
    borderRadius: 14,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  callRiderBtnText: { color: '#fff', fontWeight: '800', fontSize: 14 },
  sosOutline: {
    height: 48,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: Colors.danger,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  sosOutlineText: { color: Colors.danger, fontWeight: '800', fontSize: 14 },
  cancelRequestBtn: {
    marginTop: 12,
    height: 48,
    borderRadius: 14,
    backgroundColor: '#FEE2E2',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelRequestBtnText: { color: '#DC2626', fontWeight: '800', fontSize: 14 },
  skipBtn: {
    marginTop: 10,
    height: 48,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: Colors.primary,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  skipBtnText: { color: Colors.primary, fontWeight: '800', fontSize: 14 },
  findBadge: { backgroundColor: '#64748B' },
  doneBadge: { backgroundColor: '#0F766E' },
  liveBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#16A34A',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  liveDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#fff',
  },
  liveBadgeText: { color: '#fff', fontWeight: '800', fontSize: 11 },
  etaLiveChip: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.primary,
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginBottom: 8,
  },
  etaLiveText: { color: '#fff', fontWeight: '800', fontSize: 12 },
  trackFabs: {
    position: 'absolute',
    right: 14,
    zIndex: 20,
    gap: 8,
    alignItems: 'flex-end',
  },
  trackFab: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    backgroundColor: '#fff',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    ...elevation(1),
  },
  trackFabOn: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primary,
  },
  trackFabNeed: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primaryDeep,
  },
  trackFabText: { color: Colors.primary, fontWeight: '800', fontSize: 11 },
  trackFabTextOn: { color: '#fff' },
  gpsEnableBanner: {
    position: 'absolute',
    alignSelf: 'center',
    left: 16,
    right: 16,
    zIndex: 28,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    backgroundColor: Colors.primary,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 10,
    ...elevation(2),
  },
  gpsEnableBannerText: { color: '#fff', fontWeight: '700', fontSize: 12, flexShrink: 1 },
  gpsEnableCta: {
    color: '#fff',
    fontWeight: '800',
    fontSize: 12,
    textDecorationLine: 'underline',
  },
  backText: { color: Colors.primary, fontWeight: '800', fontSize: 13 },
});
