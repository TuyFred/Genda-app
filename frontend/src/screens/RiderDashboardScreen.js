import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Alert,
  ScrollView,
  Linking,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { FontAwesome5 } from '@expo/vector-icons';
import { ensurePhoneGps, getPhoneGps, watchPhoneGps, regionFromCoords } from '../utils/gps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import { riderApi, rideApi, deliveryApi } from '../services/api';
import { getSocket } from '../services/socket';
import MapView, { Marker, Polyline } from '../components/MapView';
import { Colors } from '../constants/brand';
import { MapColors, STREET_DELTA, RWANDA_OVERVIEW, elevation } from '../constants/theme';
import { openWhatsAppSupport } from '../utils/whatsapp';
import { useLanguage } from '../context/LanguageContext';
import { rideStatusLabel } from '../utils/rideStatus';
import { telLink, displayRwandaPhone } from '../utils/phone';
import { localizedError } from '../utils/errors';
import { confirmAction } from '../utils/confirm';
import {
  canRiderGoOnDuty,
  riderIsOnline,
  riderSubscriptionOk,
  riderDutyBlockReason,
  riderDocsReady,
  riderHasFreshGps,
} from '../utils/riderDuty';
import { useToast } from '../context/ToastContext';
import { haversineKm } from '../utils/fare';
import { AcceptBurst, GendaButton, hapticSuccess, hapticLight } from '../ui';
import PoiLayer from '../components/PoiLayer';
import PlaceDetailsCard from '../components/PlaceDetailsCard';
import useNearbyPlaces from '../hooks/useNearbyPlaces';

function offerSecondsLeft(expiresAt) {
  if (!expiresAt) return null;
  const ms = new Date(expiresAt).getTime() - Date.now();
  if (!Number.isFinite(ms)) return null;
  return Math.max(0, Math.floor(ms / 1000));
}

function formatCountdown(totalSec) {
  if (totalSec == null) return '';
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export default function RiderDashboardScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();
  const { user, rider, setRider, refreshMe } = useAuth();
  const { showToast } = useToast();
  const online = riderIsOnline(rider);
  const [rides, setRides] = useState([]);
  const [packageJobs, setPackageJobs] = useState([]);
  const [stats, setStats] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [actionBusy, setActionBusy] = useState(null);
  const actionLock = useRef(false);
  const [nowTick, setNowTick] = useState(Date.now());
  const [acceptBurst, setAcceptBurst] = useState(0);
  const mapRef = useRef(null);
  const [myLoc, setMyLoc] = useState(
    rider?.current_lat != null && rider?.current_lng != null
      ? { latitude: Number(rider.current_lat), longitude: Number(rider.current_lng) }
      : null
  );
  const [nearbyOnline, setNearbyOnline] = useState([]);
  const [mapPoi, setMapPoi] = useState(null);
  const nearbyPlaces = useNearbyPlaces(myLoc);

  useFocusEffect(
    useCallback(() => {
      refreshMe?.().catch(() => {});
    }, [refreshMe])
  );

  const loadRides = async () => {
    setRefreshing(true);
    try {
      const [{ data }, statsRes, pkgRes] = await Promise.all([
        rideApi.mine({ inbox: 1, limit: 30 }),
        rideApi.stats().catch(() => null),
        deliveryApi.riderInbox().catch(() => null),
      ]);
      setRides(data.data.rides || []);
      if (statsRes?.data?.data?.stats) setStats(statsRes.data.data.stats);
      // Soft empty on soft-disabled inbox; never wipe rides on package failure alone
      if (pkgRes?.data?.data?.deliveries) {
        setPackageJobs(pkgRes.data.data.deliveries);
      }
    } catch {
      // Keep last known offers so a brief network blip doesn't hide the passenger request
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadRides();
    const socket = getSocket();
    const joinRooms = () => {
      if (!rider?.id) return;
      socket.emit('join:rider', rider.id);
      if (online) socket.emit('rider:setOnlineRoom', true);
    };
    joinRooms();
    const onDuty = (payload) => {
      if (!payload || String(payload.rider_id) !== String(rider?.id)) return;
      const hasCoords = payload.lat != null && payload.lng != null;
      setRider?.((r) =>
        r
          ? {
              ...r,
              is_online: payload.is_online ? 1 : 0,
              current_lat: hasCoords ? payload.lat : r.current_lat,
              current_lng: hasCoords ? payload.lng : r.current_lng,
              ...(payload.forced || payload.admin_force_duty
                ? { admin_force_duty: 1 }
                : payload.is_online
                  ? null
                  : { admin_force_duty: 0 }),
              ...(hasCoords && payload.is_online
                ? { last_location_at: new Date().toISOString() }
                : null),
            }
          : r
      );
      if (payload.is_online) {
        socket.emit('rider:setOnlineRoom', true);
        loadRides();
      }
      // Pull full eligibility flags after admin force on/off
      if (payload.forced || payload.admin_force_duty != null) {
        refreshMe?.().catch(() => {});
      }
    };
    const refreshInbox = () => loadRides();
    // Show passenger immediately from socket (name/phone) before REST poll returns
    const onRideNew = (payload) => {
      if (!payload?.id) {
        refreshInbox();
        return;
      }
      setRides((prev) => {
        const id = String(payload.id);
        const without = (prev || []).filter((r) => String(r.id) !== id);
        return [{ ...payload, status: payload.status || 'requested' }, ...without];
      });
      refreshInbox();
    };
    socket.on('connect', joinRooms);
    socket.on('rider:duty', onDuty);
    socket.on('rider:status', onDuty);
    socket.on('ride:assigned', refreshInbox);
    socket.on('ride:new', onRideNew);
    socket.on('ride:offer_cancelled', refreshInbox);
    socket.on('ride:updated', refreshInbox);
    socket.on('delivery:new', refreshInbox);
    return () => {
      socket.off('connect', joinRooms);
      socket.off('rider:duty', onDuty);
      socket.off('rider:status', onDuty);
      socket.off('ride:assigned', refreshInbox);
      socket.off('ride:new', onRideNew);
      socket.off('ride:offer_cancelled', refreshInbox);
      socket.off('ride:updated', refreshInbox);
      socket.off('delivery:new', refreshInbox);
    };
  }, [rider?.id, online, setRider]);

  useEffect(() => {
    if (!rider?.id) return undefined;
    loadRides();
    // Socket + RideSocketListener also refresh; keep REST gentle for cPanel
    const timer = setInterval(() => loadRides(), online ? 10000 : 20000);
    return () => clearInterval(timer);
  }, [online, rider?.id]);

  useEffect(() => {
    const tick = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);

  useFocusEffect(
    useCallback(() => {
      let sub;
      let cancelled = false;
      (async () => {
        const gate = await ensurePhoneGps();
        if (cancelled || !gate.ok) return;
        const gps = await getPhoneGps();
        if (!cancelled && gps.ok && gps.coords) setMyLoc(gps.coords);
        sub = await watchPhoneGps((coords) => {
          setMyLoc(coords);
          if (online) {
            riderApi
              .updateLocation({ lat: coords.latitude, lng: coords.longitude })
              .catch(() => {});
          }
        });
      })();
      return () => {
        cancelled = true;
        sub?.remove?.();
      };
    }, [online])
  );

  const lastCamAt = useRef(0);
  const lastCamPos = useRef(null);
  useEffect(() => {
    const region = regionFromCoords(myLoc, STREET_DELTA);
    if (!region || !mapRef.current?.animateToRegion) return;
    const now = Date.now();
    const prev = lastCamPos.current;
    const moved =
      !prev ||
      Math.abs(prev.latitude - region.latitude) > 0.00025 ||
      Math.abs(prev.longitude - region.longitude) > 0.00025;
    if (!moved || now - lastCamAt.current < 4000) return;
    lastCamAt.current = now;
    lastCamPos.current = { latitude: region.latitude, longitude: region.longitude };
    mapRef.current.animateToRegion(region, 500);
  }, [myLoc?.latitude, myLoc?.longitude]);

  // Live map of other riders on duty nearby (fast poll while online)
  useEffect(() => {
    if (!online || !myLoc?.latitude || !myLoc?.longitude) {
      setNearbyOnline([]);
      return undefined;
    }
    let cancelled = false;
    const loadNearby = async () => {
      try {
        const { data } = await riderApi.nearby(myLoc.latitude, myLoc.longitude, null, 80);
        if (cancelled) return;
        const list = (data.data?.riders || data.data?.nearby_riders || []).filter(
          (r) =>
            String(r.rider_id) !== String(rider?.id) &&
            Number(r.is_online) === 1 &&
            r.current_lat != null &&
            r.current_lng != null &&
            Number.isFinite(Number(r.current_lat)) &&
            Number.isFinite(Number(r.current_lng))
        );
        setNearbyOnline(list);
      } catch {
        if (!cancelled) setNearbyOnline([]);
      }
    };
    loadNearby();
    const timer = setInterval(loadNearby, 20000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [online, myLoc?.latitude, myLoc?.longitude, rider?.id]);

  const pendingRequests = useMemo(
    () => rides.filter((r) => r.status === 'requested'),
    [rides]
  );
  const activeTrips = useMemo(
    () => rides.filter((r) => ['accepted', 'rider_arrived', 'in_progress'].includes(r.status)),
    [rides]
  );
  const pendingPackages = useMemo(
    () => packageJobs.filter((p) => p.status === 'requested'),
    [packageJobs]
  );
  const featuredOffer = pendingRequests[0] || null;
  const activeTrip = activeTrips[0] || null;

  const offerPickup =
    featuredOffer &&
    Number.isFinite(Number(featuredOffer.pickup_lat)) &&
    Number.isFinite(Number(featuredOffer.pickup_lng))
      ? {
          latitude: Number(featuredOffer.pickup_lat),
          longitude: Number(featuredOffer.pickup_lng),
        }
      : null;
  const offerDrop =
    featuredOffer &&
    Number.isFinite(Number(featuredOffer.dropoff_lat)) &&
    Number.isFinite(Number(featuredOffer.dropoff_lng))
      ? {
          latitude: Number(featuredOffer.dropoff_lat),
          longitude: Number(featuredOffer.dropoff_lng),
        }
      : null;
  const pickupMeters =
    myLoc && offerPickup
      ? Math.round(haversineKm(myLoc, offerPickup) * 1000)
      : featuredOffer?.distance_to_pickup_m != null
        ? Math.round(Number(featuredOffer.distance_to_pickup_m))
        : null;

  const canGoOnDuty = canRiderGoOnDuty(rider);
  const gpsFresh = riderHasFreshGps(rider);
  const visibleToPassengers = online && gpsFresh;
  const dutyHint =
    riderDutyBlockReason(rider, t) ||
    (online && !gpsFresh
      ? t('onlineHintNoGps')
      : online
        ? t('onlineHintActive')
        : t('onlineHint'));

  const mapRegion = regionFromCoords(myLoc || offerPickup, STREET_DELTA) || RWANDA_OVERVIEW;

  const topTitle = featuredOffer
    ? t('newRideRequest')
    : activeTrip
      ? t('onlineWithPassenger')
      : online
        ? t('youAreOnDuty')
        : t('youOffline');
  const topSubtitle = featuredOffer
    ? [
        featuredOffer.passenger_name || t('passenger'),
        pickupMeters != null ? t('pickupMetersAway', { m: pickupMeters }) : null,
        featuredOffer.pickup_address,
      ]
        .filter(Boolean)
        .join(' · ') || t('waitingForRequests')
    : activeTrip
      ? `${rideStatusLabel(activeTrip.status, t)}${
          activeTrip.passenger_name ? ` · ${activeTrip.passenger_name}` : ''
        }`
      : online
        ? t('waitingForRequests')
        : dutyHint;
  const badgeLabel = featuredOffer
    ? t('newBadge')
    : activeTrip
      ? t('onTripBoard') || 'ON TRIP'
      : online
        ? t('onlineBadge')
        : t('youOffline');
  const badgeTone = featuredOffer ? 'new' : activeTrip ? 'live' : online ? 'online' : 'off';

  const toggleOnline = async (value) => {
    if (value && !canGoOnDuty) {
      if (!rider?.is_verified && Number(rider?.admin_force_duty) !== 1) {
        Alert.alert(t('pendingVerification'), t('onlineHintPending'), [
          { text: t('uploadDocuments'), onPress: () => navigation.navigate('RiderDocuments') },
          { text: 'OK', style: 'cancel' },
        ]);
      } else if (!riderDocsReady(rider) && Number(rider?.admin_force_duty) !== 1) {
        Alert.alert(t('pendingVerification'), t('onlineHintDocs'), [
          { text: t('uploadDocuments'), onPress: () => navigation.navigate('RiderDocuments') },
          { text: 'OK', style: 'cancel' },
        ]);
      } else {
        Alert.alert(t('subscriptionExpired'), t('onlineHintExpired'), [
          { text: t('renewNow'), onPress: () => navigation.navigate('RiderSubscribe') },
          { text: 'OK', style: 'cancel' },
        ]);
      }
      return;
    }
    try {
      if (value) {
        const gate = await ensurePhoneGps();
        if (!gate.ok) {
          Alert.alert(t('permission'), t('locationNeededOnline'));
          return;
        }
      }
      const gps = await getPhoneGps();
      let lat = gps.ok ? gps.coords.latitude : null;
      let lng = gps.ok ? gps.coords.longitude : null;
      if (value && (lat == null || lng == null)) {
        const storedLat = Number(rider?.current_lat);
        const storedLng = Number(rider?.current_lng);
        if (Number.isFinite(storedLat) && Number.isFinite(storedLng)) {
          lat = storedLat;
          lng = storedLng;
        } else {
          Alert.alert(t('permission'), t('locationNeededOnline'));
          return;
        }
      }
      const { data } = await riderApi.setOnline({ is_online: value, lat, lng });
      try {
        const socket = getSocket();
        if (rider?.id) socket.emit('join:rider', rider.id);
        socket.emit('rider:setOnlineRoom', !!value);
        if (user?.id) socket.emit('join:user', user.id);
      } catch {
        /* REST duty still works if socket is flaky */
      }
      if (value && lat != null && lng != null) {
        riderApi.updateLocation({ lat, lng }).catch(() => {});
      }
      const updated = data?.data?.rider;
      setRider?.((r) =>
        updated
          ? {
              ...r,
              ...updated,
              is_online: value ? 1 : 0,
              current_lat: lat != null ? lat : updated.current_lat ?? r?.current_lat,
              current_lng: lng != null ? lng : updated.current_lng ?? r?.current_lng,
              last_location_at:
                value && lat != null ? new Date().toISOString() : updated.last_location_at,
            }
          : r
            ? {
                ...r,
                is_online: value ? 1 : 0,
                current_lat: lat != null ? lat : r.current_lat,
                current_lng: lng != null ? lng : r.current_lng,
                last_location_at: value && lat != null ? new Date().toISOString() : r.last_location_at,
              }
            : r
      );
      if (value && data?.data?.needs_gps) {
        Alert.alert(t('permission'), t('onlineHintNoGps'));
      } else {
        showToast(value ? data?.message || t('youOnline') : data?.message || t('youOffline'), 'success');
      }
      await refreshMe?.().catch(() => {});
    } catch (err) {
      if (err?.response?.status === 401) {
        Alert.alert(t('sessionExpiredTitle'), t('sessionExpiredBody'));
        return;
      }
      Alert.alert(t('error'), err?.response?.data?.message || err.message);
    }
  };

  const runAction = async (rideId, fn, successMsg, { goTrack } = {}) => {
    if (actionLock.current) return;
    actionLock.current = true;
    setActionBusy(rideId);
    try {
      await fn();
      if (successMsg) showToast(successMsg, 'success');
      await loadRides();
      if (goTrack) navigation.navigate('TrackRide', { rideId });
    } catch (err) {
      const msg = localizedError(t, err?.response?.data?.message || err.message);
      showToast(msg || t('error'), 'error');
      Alert.alert(t('error'), msg || t('error'));
    } finally {
      actionLock.current = false;
      setActionBusy(null);
    }
  };

  const acceptRide = (item) => {
    setAcceptBurst((n) => n + 1);
    hapticSuccess();
    return runAction(item.id, () => rideApi.respond(item.id, 'accept'), t('rideAcceptedTitle'), {
      goTrack: true,
    });
  };
  const declineRide = (item) => {
    if (actionLock.current) return;
    confirmAction({
      title: t('reject'),
      message: t('declineRequestConfirm'),
      confirmLabel: t('reject'),
      cancelLabel: t('keepTrip'),
    }).then((yes) => {
      if (!yes) return;
      runAction(item.id, () => rideApi.respond(item.id, 'reject'), t('rideDeclinedTitle'));
    });
  };

  const done = Number(stats?.completed_trips ?? stats?.total_rides ?? rider?.total_rides ?? 0);
  const earnings = stats?.total_earnings ?? stats?.total_fare_rwf ?? rider?.total_earnings ?? 0;
  const exp = rider?.subscription_expires_at ? new Date(rider.subscription_expires_at) : null;
  const freeOk = Number(rider?.admin_free_access) === 1 && exp && exp.getTime() >= Date.now();
  const subExpired = rider?.is_verified && !freeOk && !riderSubscriptionOk(rider);

  void nowTick;
  const offerLeft = featuredOffer ? offerSecondsLeft(featuredOffer.offer_expires_at) : null;
  const offerLine =
    myLoc && offerPickup
      ? [myLoc, offerPickup, ...(offerDrop ? [offerDrop] : [])]
      : offerPickup && offerDrop
        ? [offerPickup, offerDrop]
        : [];

  return (
    <View style={styles.root}>
      <View style={styles.mapPane}>
        <MapView
          ref={mapRef}
          style={styles.mapFill}
          initialRegion={mapRegion}
          showsUserLocation
          followsUserLocation={!!online}
        >
          {myLoc ? (
            <Marker
              coordinate={myLoc}
              title={t('myGps')}
              pinColor={MapColors.rider}
              kind="rider"
              label="▶"
              tracksViewChanges={false}
            />
          ) : null}
          {offerPickup ? (
            <Marker
              coordinate={offerPickup}
              title={t('pickup')}
              pinColor={MapColors.pickup}
              kind="pickup"
              label="A"
            />
          ) : null}
          {offerDrop ? (
            <Marker
              coordinate={offerDrop}
              title={t('destination')}
              pinColor={MapColors.dropoff}
              kind="drop"
              label="B"
            />
          ) : null}
          {offerLine.length > 1 ? (
            <>
              <Polyline coordinates={offerLine} strokeColor="#ffffff" strokeWidth={12} />
              <Polyline coordinates={offerLine} strokeColor={MapColors.route} strokeWidth={7} />
            </>
          ) : null}
          <PoiLayer places={nearbyPlaces} onSelect={setMapPoi} max={28} />
          {nearbyOnline.slice(0, 20).map((r) => (
            <Marker
              key={`near-${r.rider_id}`}
              coordinate={{
                latitude: Number(r.current_lat),
                longitude: Number(r.current_lng),
              }}
              title={r.full_name || t('motoRider')}
              pinColor={MapColors.rider}
              kind="rider"
              label="▶"
              tracksViewChanges={false}
            />
          ))}
        </MapView>
        {mapPoi ? (
          <View style={styles.poiCardWrap}>
            <PlaceDetailsCard place={mapPoi} t={t} onClose={() => setMapPoi(null)} />
          </View>
        ) : null}
        {online && nearbyOnline.length > 0 && !mapPoi ? (
          <View style={styles.nearbyFab}>
            <View style={styles.nearbyFabDot} />
            <Text style={styles.nearbyFabText}>
              {nearbyOnline.length} {t('onlineNearbyTitle')}
            </Text>
          </View>
        ) : null}
      </View>

      <View style={[styles.topBar, { paddingTop: insets.top + 10 }]}>
        <View style={[styles.topCard, elevation(3)]}>
          <View style={styles.topTextCol}>
            <Text style={styles.brandMark}>GENDA</Text>
            <Text style={styles.topTitle}>{topTitle}</Text>
            <Text style={styles.topSubtitle} numberOfLines={2}>
              {topSubtitle}
            </Text>
            {featuredOffer && offerLeft != null ? (
              <Text style={styles.topCountdown}>
                {formatCountdown(offerLeft)} · {t('respondWithin2Min')}
              </Text>
            ) : null}
          </View>
          <View style={styles.topRight}>
            <View
              style={[
                styles.badge,
                badgeTone === 'live' && styles.badgeLive,
                badgeTone === 'new' && styles.badgeNew,
                badgeTone === 'online' && styles.badgeOnline,
                badgeTone === 'off' && styles.badgeOff,
              ]}
            >
              {badgeTone === 'live' || badgeTone === 'online' ? (
                <View style={styles.liveDot} />
              ) : null}
              <Text
                style={[
                  styles.badgeText,
                  (badgeTone === 'live' ||
                    badgeTone === 'online' ||
                    badgeTone === 'off') &&
                    styles.badgeTextLight,
                ]}
              >
                {badgeLabel}
              </Text>
            </View>
            <TouchableOpacity
              style={styles.menuFab}
              onPress={() => navigation.navigate('Profile')}
              activeOpacity={0.85}
              accessibilityLabel={t('openProfile')}
            >
              <FontAwesome5 name="user" size={13} color={Colors.primary} solid />
            </TouchableOpacity>
          </View>
        </View>
      </View>

      <ScrollView
        style={styles.sheet}
        contentContainerStyle={[
          styles.sheetContent,
          { paddingBottom: Math.max(insets.bottom, 16) + 14 },
        ]}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={loadRides} />}
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.sheetHandle} />

        {!rider?.is_verified && Number(rider?.admin_force_duty) !== 1 ? (
          <View style={styles.alertBanner}>
            <Text style={styles.alertTitle}>{t('pendingVerification')}</Text>
            <Text style={styles.alertBody}>{t('riderPendingWait')}</Text>
            <TouchableOpacity
              style={styles.alertBtn}
              onPress={() => navigation.navigate('RiderDocuments')}
            >
              <Text style={styles.alertBtnText}>{t('uploadDocuments')}</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {subExpired ? (
          <View style={styles.alertBanner}>
            <Text style={styles.alertTitle}>{t('subscriptionExpired')}</Text>
            <Text style={styles.alertBody}>{t('subscriptionRenewPrompt')}</Text>
            <TouchableOpacity
              style={styles.alertBtn}
              onPress={() => navigation.navigate('RiderSubscribe')}
            >
              <Text style={styles.alertBtnText}>{t('renewNow')}</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        {featuredOffer ? (
          <View style={styles.offerCard}>
            <View style={styles.passengerRow}>
              <View style={styles.passengerAvatar}>
                <Text style={styles.passengerInitial}>
                  {String(featuredOffer.passenger_name || 'P')
                    .trim()
                    .charAt(0)
                    .toUpperCase() || 'P'}
                </Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text style={styles.passengerName}>
                  {featuredOffer.passenger_name || t('passenger')}
                </Text>
                {featuredOffer.passenger_phone ? (
                  <Text style={styles.passengerPhone}>
                    {displayRwandaPhone(featuredOffer.passenger_phone)}
                  </Text>
                ) : null}
              </View>
              {featuredOffer.passenger_phone ? (
                <TouchableOpacity
                  style={styles.callFab}
                  onPress={() => {
                    const tel = telLink(featuredOffer.passenger_phone);
                    if (tel) Linking.openURL(tel);
                  }}
                >
                  <FontAwesome5 name="phone" size={14} color="#fff" solid />
                </TouchableOpacity>
              ) : null}
            </View>

            <View style={styles.routeBlock}>
              <View style={styles.routeRail}>
                <View style={[styles.routeDot, styles.routeDotA]} />
                <View style={styles.routeStem} />
                <View style={[styles.routeDot, styles.routeDotB]} />
              </View>
              <View style={{ flex: 1 }}>
                <View style={styles.tripLine}>
                  <Text style={styles.tripLabel}>{t('pickupLabelShort')}</Text>
                  <Text style={styles.tripValue} numberOfLines={2}>
                    {featuredOffer.pickup_address || t('pickup')}
                  </Text>
                </View>
                <View style={styles.tripLine}>
                  <Text style={styles.tripLabel}>{t('dropoffLabelShort')}</Text>
                  <Text style={styles.tripValue} numberOfLines={2}>
                    {featuredOffer.dropoff_address || t('destination')}
                  </Text>
                </View>
              </View>
            </View>

            <Text style={styles.fareValue}>
              {Number(featuredOffer.estimated_price || 0).toLocaleString()} RWF
              <Text style={styles.fareSoft}> · {t('estimatedFareParen')}</Text>
            </Text>

            <View style={styles.acceptWrap}>
              <AcceptBurst trigger={acceptBurst} />
              <GendaButton
                title={t('acceptRide')}
                loading={actionBusy === featuredOffer.id}
                disabled={!!actionBusy}
                haptic="medium"
                onPress={() => acceptRide(featuredOffer)}
                style={styles.primaryBtn}
              />
            </View>
            <GendaButton
              title={t('declineRide')}
              variant="ghost"
              disabled={!!actionBusy}
              haptic="light"
              onPress={() => {
                hapticLight();
                declineRide(featuredOffer);
              }}
              style={styles.declineBtn}
              textStyle={styles.declineBtnText}
            />
          </View>
        ) : activeTrip ? (
          <View style={styles.offerCard}>
            <Text style={styles.activeHint}>{rideStatusLabel(activeTrip.status, t)}</Text>
            <Text style={styles.tripValue} numberOfLines={2}>
              {activeTrip.pickup_address || t('pickup')} →{' '}
              {activeTrip.dropoff_address || t('destination')}
            </Text>
            <GendaButton
              title={
                activeTrip.status === 'in_progress' ? t('driveToDestination') : t('goToPickup')
              }
              haptic="medium"
              onPress={() => navigation.navigate('TrackRide', { rideId: activeTrip.id })}
              style={styles.primaryBtn}
            />
          </View>
        ) : (
          <View style={styles.idleCard}>
            <Text style={styles.idleEyebrow}>{t('dutyToday')}</Text>
            <View style={styles.statsRow}>
              <View style={styles.stat}>
                <Text style={styles.statValue}>{done}</Text>
                <Text style={styles.statLabel}>{t('completed')}</Text>
              </View>
              <View style={styles.stat}>
                <Text style={styles.statValue}>{Number(earnings).toLocaleString()}</Text>
                <Text style={styles.statLabel}>{t('earnings')}</Text>
              </View>
            </View>
            <Text style={styles.earningsCashHint}>
              {stats?.payment_note || t('earningsHint')}
            </Text>
            <Text style={styles.dutyMeta}>
              {user?.full_name?.split(' ')[0] || t('rider')} · {rider?.plate_number || '—'}
            </Text>
            <Text style={styles.dutyHint}>
              {online
                ? visibleToPassengers
                  ? t('waitingNearby')
                  : t('onlineHintNoGps')
                : t('goOnlineToReceive')}
            </Text>
            {online && nearbyOnline.length > 0 ? (
              <Text style={styles.nearbyDutyLine}>
                {nearbyOnline.length} {t('onlineNearbyHint')}
              </Text>
            ) : null}

            {online ? (
              <GendaButton
                title={t('goOffDuty')}
                variant="secondary"
                haptic="light"
                onPress={() => toggleOnline(false)}
                style={styles.offDutyBtn}
              />
            ) : (
              <GendaButton
                title={t('goOnDutyCta')}
                haptic="medium"
                disabled={!canGoOnDuty}
                onPress={() => toggleOnline(true)}
                style={styles.primaryBtn}
              />
            )}
          </View>
        )}

        {pendingPackages.length > 0 && !featuredOffer ? (
          <View style={styles.packageBlock}>
            <Text style={styles.packageTitle}>{t('packageRequests')}</Text>
            {pendingPackages.slice(0, 2).map((item) => (
              <View key={`pkg-${item.id}`} style={styles.packageCard}>
                <Text style={styles.fareValue}>
                  {Number(item.estimated_price || 0).toLocaleString()} RWF
                </Text>
                <Text style={styles.tripValue} numberOfLines={2}>
                  {item.pickup_address} → {item.dropoff_address}
                </Text>
                <View style={styles.pkgActions}>
                  <GendaButton
                    title={t('accept')}
                    disabled={!!actionBusy}
                    haptic="medium"
                    onPress={() =>
                      runAction(
                        item.id,
                        () => deliveryApi.updateStatus(item.id, { status: 'accepted' }),
                        t('deliveryAccepted')
                      )
                    }
                    style={[styles.primaryBtn, styles.pkgBtn]}
                  />
                  <GendaButton
                    title={t('reject')}
                    variant="ghost"
                    disabled={!!actionBusy}
                    haptic="light"
                    onPress={() =>
                      runAction(item.id, () =>
                        deliveryApi.updateStatus(item.id, { status: 'declined' })
                      )
                    }
                    style={[styles.declineBtn, styles.pkgBtn]}
                    textStyle={styles.declineBtnText}
                  />
                </View>
              </View>
            ))}
          </View>
        ) : null}

        <TouchableOpacity style={styles.wa} onPress={() => openWhatsAppSupport()} activeOpacity={0.9}>
          <FontAwesome5 name="whatsapp" size={16} color="#fff" brand />
          <Text style={styles.waText}>{t('whatsappSupportHint')}</Text>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.background },
  mapPane: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: Colors.background,
  },
  mapFill: { flex: 1, width: '100%', height: '100%' },
  topBar: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 8,
    paddingHorizontal: 14,
  },
  topCard: {
    backgroundColor: 'rgba(255,255,255,0.96)',
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 14,
    flexDirection: 'row',
    alignItems: 'flex-start',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  topTextCol: { flex: 1, paddingRight: 10 },
  brandMark: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.6,
    color: Colors.primary,
    marginBottom: 2,
  },
  topTitle: { fontSize: 18, fontWeight: '800', color: Colors.onSurface, letterSpacing: -0.2 },
  topSubtitle: {
    marginTop: 4,
    fontSize: 13,
    fontWeight: '600',
    color: Colors.muted,
    lineHeight: 18,
  },
  topCountdown: {
    marginTop: 6,
    fontSize: 12,
    fontWeight: '700',
    color: Colors.secondary,
  },
  topRight: { alignItems: 'flex-end', gap: 10 },
  badge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FACC15',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  badgeLive: { backgroundColor: Colors.success },
  badgeOnline: { backgroundColor: Colors.primary },
  badgeNew: { backgroundColor: '#F59E0B' },
  badgeOff: { backgroundColor: '#94A3B8' },
  badgeText: { color: '#111827', fontWeight: '800', fontSize: 11 },
  badgeTextLight: { color: '#fff' },
  liveDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
    backgroundColor: '#fff',
  },
  menuFab: {
    width: 40,
    height: 40,
    borderRadius: 14,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: '50%',
    backgroundColor: Colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    borderTopWidth: 1,
    borderColor: Colors.border,
    ...elevation(4),
  },
  sheetContent: { paddingHorizontal: 16, paddingTop: 8 },
  sheetHandle: {
    alignSelf: 'center',
    width: 42,
    height: 4,
    borderRadius: 2,
    backgroundColor: Colors.border,
    marginBottom: 14,
  },
  alertBanner: {
    backgroundColor: '#FFF7ED',
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#F59E0B',
  },
  alertTitle: { fontWeight: '800', color: '#9A3412', fontSize: 15 },
  alertBody: {
    color: Colors.onSurface,
    marginTop: 4,
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '600',
  },
  alertBtn: {
    marginTop: 10,
    alignSelf: 'flex-start',
    backgroundColor: Colors.primary,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  alertBtnText: { color: '#fff', fontWeight: '800', fontSize: 12 },
  offerCard: { paddingBottom: 4 },
  idleCard: { paddingBottom: 4 },
  idleEyebrow: {
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 1.2,
    color: Colors.primary,
    textTransform: 'uppercase',
    marginBottom: 10,
  },
  passengerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: 14,
    gap: 12,
  },
  passengerAvatar: {
    width: 48,
    height: 48,
    borderRadius: 16,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  passengerInitial: { color: '#fff', fontWeight: '800', fontSize: 18 },
  passengerName: { fontSize: 16, fontWeight: '800', color: Colors.onSurface },
  passengerPhone: { marginTop: 2, fontSize: 13, fontWeight: '600', color: Colors.muted },
  callFab: {
    width: 44,
    height: 44,
    borderRadius: 14,
    backgroundColor: Colors.success,
    alignItems: 'center',
    justifyContent: 'center',
  },
  routeBlock: { flexDirection: 'row', gap: 12, marginBottom: 4 },
  routeRail: { width: 14, alignItems: 'center', paddingTop: 6 },
  routeDot: { width: 10, height: 10, borderRadius: 5 },
  routeDotA: { backgroundColor: Colors.success },
  routeDotB: { backgroundColor: Colors.cta },
  routeStem: {
    width: 2,
    flex: 1,
    minHeight: 28,
    backgroundColor: Colors.border,
    marginVertical: 4,
  },
  tripLine: { marginBottom: 10 },
  tripLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: Colors.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  tripValue: {
    marginTop: 2,
    fontSize: 14,
    fontWeight: '700',
    color: Colors.onSurface,
    lineHeight: 20,
  },
  fareValue: {
    marginTop: 4,
    marginBottom: 14,
    fontSize: 24,
    fontWeight: '800',
    color: Colors.onSurface,
    letterSpacing: -0.3,
  },
  fareSoft: { fontSize: 13, fontWeight: '600', color: Colors.muted },
  acceptWrap: { position: 'relative', marginBottom: 10 },
  primaryBtn: {
    backgroundColor: Colors.primary,
    borderRadius: 14,
    marginBottom: 0,
  },
  declineBtn: {
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: Colors.danger || '#DC2626',
    backgroundColor: '#fff',
    marginBottom: 6,
  },
  declineBtnText: {
    color: Colors.danger || '#DC2626',
    fontWeight: '800',
    fontSize: 15,
  },
  offDutyBtn: {
    borderRadius: 14,
    marginTop: 8,
  },
  statsRow: { flexDirection: 'row', gap: 10, marginBottom: 14 },
  stat: {
    flex: 1,
    backgroundColor: Colors.primarySoft,
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  statValue: { fontSize: 18, fontWeight: '800', color: Colors.primaryDeep },
  statLabel: { color: Colors.muted, fontSize: 11, marginTop: 3, fontWeight: '700' },
  dutyMeta: { fontSize: 15, fontWeight: '700', color: Colors.onSurface },
  earningsCashHint: {
    marginTop: 8,
    fontSize: 12,
    fontWeight: '600',
    color: Colors.muted,
    lineHeight: 17,
  },
  dutyHint: {
    marginTop: 4,
    marginBottom: 12,
    fontSize: 13,
    fontWeight: '600',
    color: Colors.muted,
    lineHeight: 18,
  },
  nearbyDutyLine: {
    marginBottom: 12,
    fontSize: 12,
    fontWeight: '700',
    color: Colors.primary,
    lineHeight: 17,
  },
  poiCardWrap: {
    position: 'absolute',
    left: 14,
    right: 14,
    bottom: '52%',
    zIndex: 9,
  },
  nearbyFab: {
    position: 'absolute',
    left: 14,
    bottom: '52%',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(15,23,42,0.9)',
    paddingVertical: 8,
    paddingHorizontal: 12,
    borderRadius: 999,
    zIndex: 8,
  },
  nearbyFabDot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: '#22C55E',
  },
  nearbyFabText: { color: '#fff', fontWeight: '800', fontSize: 12 },
  activeHint: {
    fontSize: 12,
    fontWeight: '800',
    color: Colors.primary,
    textTransform: 'uppercase',
    marginBottom: 8,
    letterSpacing: 0.6,
  },
  packageBlock: { marginTop: 8 },
  packageTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: Colors.muted,
    marginBottom: 8,
    textTransform: 'uppercase',
    letterSpacing: 0.8,
  },
  packageCard: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
    backgroundColor: Colors.background,
  },
  pkgActions: { flexDirection: 'row', gap: 8, marginTop: 4 },
  pkgBtn: { flex: 1, marginBottom: 0 },
  wa: {
    backgroundColor: Colors.whatsapp,
    borderRadius: 14,
    paddingVertical: 13,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    gap: 8,
    marginTop: 10,
    marginBottom: 4,
  },
  waText: {
    color: '#fff',
    fontWeight: '800',
    fontSize: 12,
    textAlign: 'center',
    maxWidth: '86%',
  },
});
