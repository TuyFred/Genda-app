import React, { useEffect, useState, useRef } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Keyboard,
  Platform,
  useWindowDimensions,
} from 'react-native';
import MapView, { Marker, Polyline } from '../components/MapView';
import PoiLayer from '../components/PoiLayer';
import PlaceDetailsCard from '../components/PlaceDetailsCard';
import useNearbyPlaces from '../hooks/useNearbyPlaces';
import { FontAwesome5 } from '@expo/vector-icons';
import { localizedError } from '../utils/errors';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { rideApi, riderApi } from '../services/api';
import { getSocket } from '../services/socket';
import NearbyRiderCard from '../components/NearbyRiderCard';
import RiderPreviewPanel from '../components/RiderPreviewPanel';
import { Colors } from '../constants/brand';
import { RWANDA_OVERVIEW, STREET_DELTA } from '../constants/theme';
import { useWebLayout } from '../hooks/useWebLayout';
import { useLanguage } from '../context/LanguageContext';
import { autocompletePlaces, resolvePlace, reverseGeocodeCoords, reverseGeocodeDetails } from '../utils/places';
import { getPhoneGps, watchPhoneGps, coordFromMapEvent, regionFromCoords } from '../utils/gps';
import { minutesFromSeconds } from '../utils/eta';
import { useAuth } from '../context/AuthContext';
import { formatPlaceLabel } from '../utils/placeAddress';
import LocationChip from '../components/LocationChip';
import TripRoutePopup from '../components/TripRoutePopup';
import { FARE_BASE, FARE_RATE_PER_KM, previewFare } from '../utils/fare';
import { fetchMotoRoute } from '../utils/roadLine';

const BOOK_GREEN = '#16A34A';
const DROP_RED = '#EF4444';

const animateRegion = (mapRef, region) => {
  if (mapRef.current?.animateToRegion) mapRef.current.animateToRegion(region);
};
const fitCoords = (mapRef, coords, opts) => {
  if (mapRef.current?.fitToCoordinates) mapRef.current.fitToCoordinates(coords, opts);
};

export default function BookRideScreen({ navigation, route }) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const { height: winH } = useWindowDimensions();
  const { isDesktop, isWeb } = useWebLayout();
  const preselected = route.params?.preselectedRider;
  const paramPickup = route.params?.pickup;
  const paramDrop = route.params?.drop;
  const mapRef = useRef(null);

  const [pickupAddress, setPickupAddress] = useState('');
  const [dropAddress, setDropAddress] = useState('');
  const [pickup, setPickup] = useState(null);
  const [drop, setDrop] = useState(null);
  const [picking, setPicking] = useState('drop');
  const [pickupManual, setPickupManual] = useState(false);
  const [myLoc, setMyLoc] = useState(null);
  const [selectedPlace, setSelectedPlace] = useState(null);
  const [pickupPlace, setPickupPlace] = useState(null);
  const [dropPlace, setDropPlace] = useState(null);
  const [suggestions, setSuggestions] = useState([]);
  const [suggestFor, setSuggestFor] = useState(null);
  const [estimate, setEstimate] = useState(null);
  const [liveRiders, setLiveRiders] = useState([]);
  const [selectedRider, setSelectedRider] = useState(preselected || null);
  const [previewRider, setPreviewRider] = useState(preselected || null);
  const [loading, setLoading] = useState(false);
  const [booking, setBooking] = useState(false);
  const [detecting, setDetecting] = useState(false);
  const [resolving, setResolving] = useState(false);
  const [gpsReady, setGpsReady] = useState(false);
  const [routeCoords, setRouteCoords] = useState([]);
  const [travelSeconds, setTravelSeconds] = useState(null);
  const [roadFare, setRoadFare] = useState(null);
  const suggestTimer = useRef(null);
  const routeGen = useRef(0);
  const pickingRef = useRef(picking);
  const pickupRef = useRef(pickup);
  const dropRef = useRef(drop);
  const pickupManualRef = useRef(false);
  const skipMapPress = useRef(false);
  const bookLock = useRef(false);
  pickingRef.current = picking;
  pickupRef.current = pickup;
  dropRef.current = drop;
  pickupManualRef.current = pickupManual;
  const nearby = useNearbyPlaces(myLoc || pickup || drop);
  const [mapPoi, setMapPoi] = useState(null);
  const [searchOpen, setSearchOpen] = useState(true);

  useEffect(() => {
    let watch = null;
    let cancelled = false;
    const seed = async () => {
      if (paramPickup?.latitude != null && paramPickup?.longitude != null) {
        const coords = {
          latitude: Number(paramPickup.latitude),
          longitude: Number(paramPickup.longitude),
        };
        setPickup(coords);
        pickupRef.current = coords;
        setGpsReady(true);
        const label = await reverseGeocodeCoords(coords.latitude, coords.longitude);
        const details = await reverseGeocodeDetails(coords.latitude, coords.longitude).catch(() => null);
        if (!cancelled) {
          setPickupAddress(label || t('yourLiveLocation'));
          setPickupPlace({
            name: t('yourLiveLocation'),
            label: label || t('yourLiveLocation'),
            cell: details?.cell,
            sector: details?.sector,
            district: details?.district,
          });
        }
        animateRegion(mapRef, { ...coords, latitudeDelta: STREET_DELTA, longitudeDelta: STREET_DELTA });
      } else {
        await detectMyLocation();
      }
      if (paramDrop?.latitude != null && paramDrop?.longitude != null) {
        const coords = {
          latitude: Number(paramDrop.latitude),
          longitude: Number(paramDrop.longitude),
        };
        setDrop(coords);
        dropRef.current = coords;
        setPicking('drop');
        const label = await reverseGeocodeCoords(coords.latitude, coords.longitude);
        const details = await reverseGeocodeDetails(coords.latitude, coords.longitude).catch(() => null);
        if (!cancelled) {
          setDropAddress(label || t('selectedOnMap'));
          setDropPlace({
            name: details?.name || t('destination'),
            label: label || t('destination'),
            cell: details?.cell,
            sector: details?.sector,
            district: details?.district,
          });
        }
      }
      const from = pickupRef.current;
      const to = dropRef.current;
      if (from && to) {
        planMotoTrip(from, to);
      }
      watch = await watchPhoneGps((coords) => {
        if (cancelled) return;
        // Keep a pin even on coarse Android fixes; prefer better accuracy when it arrives.
        const meters = Number(coords.accuracy);
        if (Number.isFinite(meters) && meters > 800) return;
        setMyLoc(coords);
        setGpsReady(true);
        if (!pickupManualRef.current) {
          setPickup(coords);
          pickupRef.current = coords;
        }
      });
      if (cancelled) watch?.remove?.();
    };
    seed();
    return () => {
      cancelled = true;
      watch?.remove?.();
    };
  }, []);

  useEffect(() => {
    if (!pickup) return undefined;
    const socket = getSocket();
    const refresh = async () => {
      try {
        const { data } = await riderApi.nearby(pickup.latitude, pickup.longitude, null, 80);
        const list = data.data?.riders || [];
        setLiveRiders(list.length ? list : estimate?.nearby_riders || []);
      } catch {
        /* ignore */
      }
    };
    refresh();

    const onLoc = (p) => {
      if (!p?.rider_id || p.lat == null || p.lng == null) return;
      setLiveRiders((prev) => {
        const idx = prev.findIndex((r) => String(r.rider_id) === String(p.rider_id));
        if (idx < 0) return prev;
        const next = [...prev];
        next[idx] = { ...next[idx], current_lat: p.lat, current_lng: p.lng };
        return next;
      });
    };
    const onStatus = (p) => {
      if (!p?.rider_id) return;
      if (!p.is_online) {
        setLiveRiders((prev) => prev.filter((r) => String(r.rider_id) !== String(p.rider_id)));
      } else {
        refresh();
      }
    };
    socket.on('rider:location', onLoc);
    socket.on('rider:status', onStatus);
    const interval = setInterval(refresh, 15000);
    return () => {
      socket.off('rider:location', onLoc);
      socket.off('rider:status', onStatus);
      clearInterval(interval);
    };
  }, [pickup?.latitude, pickup?.longitude, estimate?.nearby_riders]);

  const pickRider = (r) => {
    setSelectedRider(r);
    setPreviewRider(r);
  };

  const detectMyLocation = async () => {
    setDetecting(true);
    try {
      const gps = await getPhoneGps();
      if (!gps.ok || !gps.coords) {
        Alert.alert(t('allowGpsTitle'), t('locationNeeded'));
        return;
      }
      setGpsReady(true);
      setMyLoc(gps.coords);
      setPickupManual(false);
      setPickup(gps.coords);
      pickupRef.current = gps.coords;
      // Don't block booking on slow geocode — pin first, label later
      setPickupAddress(t('yourLiveLocation'));
      setPickupPlace({ name: t('yourLiveLocation'), label: t('yourLiveLocation') });
      animateRegion(mapRef, { ...gps.coords, latitudeDelta: STREET_DELTA, longitudeDelta: STREET_DELTA });
      if (dropRef.current) {
        planMotoTrip(gps.coords, dropRef.current);
      }
      reverseGeocodeDetails(gps.coords.latitude, gps.coords.longitude)
        .then((details) => {
          if (!details) return;
          setPickupAddress(formatPlaceLabel(details) || t('yourLiveLocation'));
          setPickupPlace({
            name: t('yourLiveLocation'),
            label: formatPlaceLabel(details),
            cell: details?.cell,
            sector: details?.sector,
            district: details?.district,
          });
          if (!dropRef.current) {
            setPicking('drop');
            setSelectedPlace({
              name: t('yourLiveLocation'),
              cell: details?.cell,
              sector: details?.sector,
              district: details?.district,
            });
          }
        })
        .catch(() => {});
    } catch (err) {
      Alert.alert(t('error'), err?.message || t('error'));
    } finally {
      setDetecting(false);
    }
  };

  const planMotoTrip = async (from, to) => {
    if (!from || !to) return;
    const gen = (routeGen.current += 1);
    setLoading(true);
    setEstimate(null);
    setRoadFare(null);
    setTravelSeconds(null);
    setRouteCoords([]);
    let priced = false;
    try {
      const road = await fetchMotoRoute(from, to);
      if (gen !== routeGen.current) return;
      if (road?.polyline?.length > 1) {
        setRouteCoords(road.polyline);
        fitCoords(mapRef, road.polyline, {
          edgePadding: { top: 90, right: 36, bottom: 300, left: 36 },
          animated: true,
        });
        setTravelSeconds(road.durationSeconds);
        setRoadFare({
          km: road.distanceKm,
          price: previewFare(road.distanceKm),
          perKm: FARE_RATE_PER_KM,
          baseFare: FARE_BASE,
        });
        priced = true;
        setPickupManual(true);
        pickupManualRef.current = true;
      }
      const { data } = await rideApi.estimate({
        pickup_lat: from.latitude,
        pickup_lng: from.longitude,
        dropoff_lat: to.latitude,
        dropoff_lng: to.longitude,
      });
      if (gen !== routeGen.current) return;
      setEstimate(data.data);
      const nearbyList = data.data?.nearby_riders || [];
      setLiveRiders(nearbyList);
      if (preselected) {
        const match = nearbyList.find((r) => r.rider_id === preselected.rider_id) || preselected;
        setSelectedRider(match);
        setPreviewRider(match);
      } else {
        setSelectedRider(null);
        setPreviewRider(null);
      }
      if (!priced && Array.isArray(data.data?.route_coordinates) && data.data.route_coordinates.length > 1) {
        setRouteCoords(data.data.route_coordinates);
        fitCoords(mapRef, data.data.route_coordinates, {
          edgePadding: { top: 90, right: 36, bottom: 300, left: 36 },
          animated: true,
        });
      }
      // Prefer live server fare (admin base + per km)
      if (data.data?.estimatedPrice != null || data.data?.distanceKm) {
        const km = Number(data.data.roadDistanceKm || data.data.distanceKm || road?.distanceKm || 0);
        setTravelSeconds(data.data.etaSeconds || null);
        const serverPrice = data.data.estimatedPrice ?? data.data.fare_to_pay_rider;
        setRoadFare({
          km,
          price:
            serverPrice != null
              ? Number(serverPrice)
              : previewFare(
                  km,
                  data.data.perKm,
                  data.data.minimumFare,
                  data.data.maxFare,
                  data.data.baseFare
                ),
          perKm: Number(data.data.perKm ?? FARE_RATE_PER_KM),
          baseFare: Number(data.data.baseFare ?? FARE_BASE),
        });
        priced = true;
      }
    } catch (err) {
      if (gen !== routeGen.current) return;
      if (!priced) {
        Alert.alert(t('error'), err?.response?.data?.message || err.message || t('missingPlaces'));
      }
    } finally {
      if (gen === routeGen.current) setLoading(false);
    }
  };

  const applyMapPoint = async (coords, mode, extra = {}) => {
    if (!coords) return;
    const field = mode || pickingRef.current || 'drop';
    animateRegion(mapRef, { ...coords, latitudeDelta: STREET_DELTA, longitudeDelta: STREET_DELTA });
    const details = extra.place || (await reverseGeocodeDetails(coords.latitude, coords.longitude));
    const label =
      extra.name ||
      formatPlaceLabel(details) ||
      `${coords.latitude.toFixed(5)}, ${coords.longitude.toFixed(5)}`;
    if (field === 'pickup') {
      setPickupManual(true);
      setPickup(coords);
      setPickupAddress(label);
      setPicking('drop');
    } else {
      setDrop(coords);
      setDropAddress(label);
    }
    setSelectedPlace({
      kind: field === 'pickup' ? 'pickup' : extra.kind || 'drop',
      name: extra.name || details?.name || t('selectedOnMap'),
      street: details?.street,
      cell: details?.cell,
      sector: details?.sector,
      district: details?.district,
      summary: details?.summary,
      latitude: coords.latitude,
      longitude: coords.longitude,
      color: field === 'pickup' ? Colors.primary : extra.color || '#FF8A00',
      icon: extra.icon || (field === 'pickup' ? 'dot-circle' : 'map-marker-alt'),
    });
    if (field === 'pickup') {
      setPickupPlace({
        name: extra.name || details?.name || t('yourLiveLocation'),
        label,
        cell: details?.cell,
        sector: details?.sector,
        district: details?.district,
      });
    } else {
      setDropPlace({
        name: extra.name || details?.name || t('destination'),
        label,
        cell: details?.cell,
        sector: details?.sector,
        district: details?.district,
      });
    }
    setSuggestions([]);
    setEstimate(null);
    setTravelSeconds(null);
    setRoadFare(null);

    const from = field === 'pickup' ? coords : pickupRef.current;
    const to = field === 'drop' ? coords : dropRef.current;
    if (from && to) {
      planMotoTrip(from, to);
    }
  };

  const onMapPress = (e) => {
    if (skipMapPress.current) return;
    const coords = coordFromMapEvent(e);
    const name = e?.nativeEvent?.name;
    applyMapPoint(coords, 'drop', { name });
  };

  const onTypePlace = (field, text) => {
    if (field === 'pickup') setPickupAddress(text);
    else setDropAddress(text);
    setSuggestFor(field);
    if (suggestTimer.current) clearTimeout(suggestTimer.current);
    suggestTimer.current = setTimeout(async () => {
      const bias = pickupRef.current || dropRef.current;
      const list = await autocompletePlaces(text, bias);
      setSuggestions(list);
    }, 180);
  };

  const chooseSuggestion = async (place) => {
    Keyboard.dismiss();
    const resolved = await resolvePlace(place);
    if (!resolved) return;
    const coords = { latitude: resolved.latitude, longitude: resolved.longitude };
    const label = resolved.label || resolved.name;
    if (suggestFor === 'pickup') {
      setPickupManual(true);
      setPickup(coords);
      setPickupAddress(label);
      setPicking('drop');
    } else {
      setDrop(coords);
      setDropAddress(label);
    }
    setSuggestions([]);
    setSuggestFor(null);
    setTravelSeconds(null);
    setSelectedPlace({
      kind: suggestFor === 'pickup' ? 'pickup' : 'drop',
      name: resolved.name || label,
      street: resolved.street,
      cell: resolved.cell,
      sector: resolved.sector,
      district: resolved.district,
      summary: resolved.summary,
      latitude: coords.latitude,
      longitude: coords.longitude,
      color: suggestFor === 'pickup' ? Colors.primary : '#FF8A00',
      icon: suggestFor === 'pickup' ? 'dot-circle' : 'map-marker-alt',
    });
    if (suggestFor === 'pickup') {
      setPickupPlace({
        name: resolved.name || label,
        label,
        cell: resolved.cell,
        sector: resolved.sector,
        district: resolved.district,
      });
    } else {
      setDropPlace({
        name: resolved.name || label,
        label,
        cell: resolved.cell,
        sector: resolved.sector,
        district: resolved.district,
      });
    }
    animateRegion(mapRef, { ...coords, latitudeDelta: STREET_DELTA, longitudeDelta: STREET_DELTA });
    const from = suggestFor === 'pickup' ? coords : pickupRef.current;
    const to = suggestFor === 'drop' ? coords : dropRef.current;
    if (from && to) {
      planMotoTrip(from, to);
    }
  };

  const resolveTypedDestination = async () => {
    Keyboard.dismiss();
    if (!dropAddress.trim() && !drop) {
      Alert.alert(t('error'), t('missingPlaces'));
      return;
    }
    setResolving(true);
    try {
      let from = pickup;
      let to = drop;

      if (!from && pickupAddress && pickupAddress.length > 2) {
        const p = await resolvePlace(pickupAddress);
        if (p) {
          from = { latitude: p.latitude, longitude: p.longitude };
          setPickup(from);
          setPickupManual(true);
          setPickupAddress(p.label || p.name);
          setPickupPlace({
            name: p.name || p.label,
            label: p.label || p.name,
            cell: p.cell,
            sector: p.sector,
            district: p.district,
          });
        }
      }

      if (!to) {
        const d = await resolvePlace(dropAddress);
        if (!d) {
          Alert.alert(t('error'), t('placeNotFound'));
          return;
        }
        to = { latitude: d.latitude, longitude: d.longitude };
        setDrop(to);
        setDropAddress(d.label || d.name);
        setDropPlace({
          name: d.name || d.label,
          label: d.label || d.name,
          cell: d.cell,
          sector: d.sector,
          district: d.district,
        });
      }

      if (!from || !to) {
        Alert.alert(t('error'), t('missingPlaces'));
        return;
      }

      await planMotoTrip(from, to);
    } finally {
      setResolving(false);
    }
  };

  const onBook = async () => {
    if (bookLock.current || booking) return;
    if (!pickup || !drop || !roadFare) return;
    const rider = previewRider || selectedRider;
    if (!rider?.rider_id) {
      Alert.alert(t('error'), t('selectRiderFirst'));
      return;
    }
    bookLock.current = true;
    setBooking(true);
    try {
      const payload = {
        pickup_lat: pickup.latitude,
        pickup_lng: pickup.longitude,
        dropoff_lat: drop.latitude,
        dropoff_lng: drop.longitude,
        pickup_address: pickupAddress,
        dropoff_address: dropAddress || t('destination'),
        pickup_place: pickupPlace || undefined,
        dropoff_place: dropPlace || undefined,
        route_coordinates: routeCoords.length > 1 ? routeCoords : undefined,
        payment_method: 'cash',
        rider_id: rider.rider_id,
      };
      const { data } = await rideApi.book(payload);
      const rideId = data?.data?.ride?.id;
      if (!rideId) {
        Alert.alert(t('error'), localizedError(t, data?.message || t('error')));
        return;
      }
      // Waiting-for-approval screen (green) — matches mockup
      navigation.replace('TrackRide', { rideId });
    } catch (err) {
      const status = err?.response?.status;
      const payload = err?.response?.data;
      const msg = payload?.message || err.message;
      // If API returned an existing ride under a weird shape, try resume
      const resumeId = payload?.data?.ride?.id;
      if (resumeId) {
        navigation.replace('TrackRide', { rideId: resumeId });
        return;
      }
      Alert.alert(
        status === 409 ? t('chooseAnotherRider') || 'Choose another rider' : t('error'),
        localizedError(t, msg)
      );
      // Rider may have gone busy/offline — refresh nearby list for another request
      if (pickup) {
        riderApi
          .nearby(pickup.latitude, pickup.longitude, null, 80)
          .then(({ data }) => {
            setLiveRiders(data.data.riders || []);
            setSelectedRider(null);
            setPreviewRider(null);
          })
          .catch(() => {});
      }
    } finally {
      bookLock.current = false;
      setBooking(false);
    }
  };

  const liveMinutes = minutesFromSeconds(travelSeconds || estimate?.etaSeconds || 0);
  const showLiveMinutes = travelSeconds != null || estimate?.etaSeconds;
  const fareKm = Number(roadFare?.km || 0);
  const farePrice = roadFare?.price;

  const swapEnds = () => {
    const nextPickup = drop;
    const nextDrop = pickup;
    const nextPickupAddr = dropAddress;
    const nextDropAddr = pickupAddress;
    const nextPickupPlace = dropPlace;
    const nextDropPlace = pickupPlace;
    setPickup(nextPickup);
    setDrop(nextDrop);
    pickupRef.current = nextPickup;
    dropRef.current = nextDrop;
    setPickupAddress(nextPickupAddr);
    setDropAddress(nextDropAddr);
    setPickupPlace(nextPickupPlace);
    setDropPlace(nextDropPlace);
    setPickupManual(true);
    setSuggestions([]);
    setSuggestFor(null);
    if (nextPickup && nextDrop) planMotoTrip(nextPickup, nextDrop);
  };

  const firstName = (user?.full_name || '').trim().split(/\s+/)[0] || t('friend');
  const hour = new Date().getHours();
  const greet =
    hour < 12
      ? t('greetMorning', { name: firstName })
      : hour < 18
        ? t('greetAfternoon', { name: firstName })
        : t('greetEvening', { name: firstName });

  const mapRegion = pickup
    ? { ...pickup, latitudeDelta: STREET_DELTA, longitudeDelta: STREET_DELTA }
    : drop
      ? { ...drop, latitudeDelta: STREET_DELTA, longitudeDelta: STREET_DELTA }
      : RWANDA_OVERVIEW;

  const searching = suggestions.length > 0;
  const sheetH = isDesktop
    ? undefined
    : Math.max(
        previewRider ? 380 : searching ? 260 : 280,
        Math.round(winH * (previewRider ? 0.5 : searching ? 0.34 : 0.38))
      );

  const searchCard = (
    <View style={styles.searchCard}>
      <View style={styles.searchHead}>
        <Text style={styles.searchEyebrow}>{t('whereGoing')}</Text>
        <TouchableOpacity
          style={styles.searchToggle}
          onPress={() => {
            Keyboard.dismiss();
            setSearchOpen(false);
            setSuggestions([]);
          }}
          hitSlop={10}
          accessibilityLabel={t('hideDestination')}
        >
          <FontAwesome5 name="chevron-up" size={12} color={Colors.muted} />
        </TouchableOpacity>
      </View>
      <View style={styles.searchRow}>
        <View style={styles.searchFields}>
          <View style={[styles.field, picking === 'pickup' && styles.fieldActive]}>
            <View style={styles.dotGreen} />
            <View style={styles.fieldTextCol}>
              <Text style={styles.fieldLabel}>{t('fromLabel')}</Text>
              <TextInput
                style={styles.input}
                value={pickupAddress}
                onChangeText={(v) => onTypePlace('pickup', v)}
                onFocus={() => {
                  setSuggestFor('pickup');
                  setPicking('pickup');
                  setSearchOpen(true);
                }}
                placeholder={t('yourLiveLocation')}
                placeholderTextColor={Colors.muted}
                returnKeyType="search"
              />
            </View>
            <TouchableOpacity onPress={detectMyLocation} disabled={detecting} hitSlop={8}>
              {detecting ? (
                <ActivityIndicator color={BOOK_GREEN} />
              ) : (
                <FontAwesome5 name="location-arrow" size={14} color={BOOK_GREEN} />
              )}
            </TouchableOpacity>
          </View>
          <View style={styles.fieldDivider} />
          <View style={[styles.field, picking === 'drop' && styles.fieldActive]}>
            <View style={styles.pinRed}>
              <FontAwesome5 name="map-marker-alt" size={11} color="#fff" />
            </View>
            <View style={styles.fieldTextCol}>
              <Text style={styles.fieldLabel}>{t('toLabel')}</Text>
              <TextInput
                style={styles.input}
                value={dropAddress}
                onChangeText={(v) => onTypePlace('drop', v)}
                onFocus={() => {
                  setSuggestFor('drop');
                  setPicking('drop');
                  setSearchOpen(true);
                }}
                placeholder={t('destinationPlaceholder')}
                placeholderTextColor={Colors.muted}
                returnKeyType="search"
                onSubmitEditing={resolveTypedDestination}
              />
            </View>
            {dropAddress ? (
              <TouchableOpacity
                onPress={() => {
                  setDrop(null);
                  setDropAddress('');
                  setDropPlace(null);
                  setEstimate(null);
                  setRouteCoords([]);
                  setRoadFare(null);
                  setLiveRiders([]);
                  setSearchOpen(true);
                }}
                hitSlop={8}
              >
                <FontAwesome5 name="times-circle" size={15} color={Colors.muted} />
              </TouchableOpacity>
            ) : null}
          </View>
        </View>
        <TouchableOpacity
          style={styles.swapBtn}
          onPress={swapEnds}
          accessibilityLabel={t('swapLocations')}
          hitSlop={6}
        >
          <FontAwesome5 name="exchange-alt" size={13} color={BOOK_GREEN} style={{ transform: [{ rotate: '90deg' }] }} />
        </TouchableOpacity>
      </View>

      {searching ? (
        <View style={styles.suggestWrap}>
          {suggestions.map((item, idx) => (
            <TouchableOpacity
              key={item.place_id || `${item.name}-${idx}`}
              style={styles.suggestItem}
              onPress={() => {
                chooseSuggestion(item);
                Keyboard.dismiss();
                if (suggestFor === 'drop' || picking === 'drop') setSearchOpen(false);
              }}
            >
              <FontAwesome5
                name={suggestFor === 'pickup' ? 'dot-circle' : 'map-marker-alt'}
                size={13}
                color={suggestFor === 'pickup' ? BOOK_GREEN : DROP_RED}
                style={styles.suggestIcon}
              />
              <View style={{ flex: 1 }}>
                <Text style={styles.suggestName} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={styles.suggestMeta} numberOfLines={1}>
                  {item.description || `${item.sector || ''} · ${item.area || ''}`}
                </Text>
              </View>
            </TouchableOpacity>
          ))}
        </View>
      ) : null}
    </View>
  );

  const collapsedTrip = (
    <TouchableOpacity
      style={styles.collapsedTrip}
      onPress={() => setSearchOpen(true)}
      activeOpacity={0.9}
      accessibilityLabel={t('showDestination')}
    >
      <View style={styles.collapsedDots}>
        <View style={styles.dotGreenSm} />
        <View style={styles.collapsedLine} />
        <View style={styles.pinRedSm}>
          <FontAwesome5 name="map-marker-alt" size={8} color="#fff" />
        </View>
      </View>
      <View style={styles.collapsedTextCol}>
        <Text style={styles.collapsedFrom} numberOfLines={1}>
          {pickupAddress || t('yourLiveLocation')}
        </Text>
        <Text style={styles.collapsedTo} numberOfLines={1}>
          {dropAddress || t('destinationPlaceholder')}
        </Text>
      </View>
      <View style={styles.collapsedEdit}>
        <FontAwesome5 name="pen" size={11} color={BOOK_GREEN} />
        <Text style={styles.collapsedEditText}>{t('editTrip')}</Text>
      </View>
    </TouchableOpacity>
  );

  return (
    <View style={[styles.root, isDesktop && styles.rootDesktop]}>
      <View style={[styles.mapPane, isDesktop && styles.mapPaneDesktop]}>
        <MapView
          ref={mapRef}
          style={StyleSheet.absoluteFill}
          initialRegion={mapRegion}
          onPress={onMapPress}
          onLongPress={onMapPress}
          onPoiClick={onMapPress}
          showsUserLocation={gpsReady}
          showsMyLocationButton={false}
          followsUserLocation={gpsReady && !drop && !pickupManual}
        >
          <PoiLayer
            places={nearby}
            onSelect={(p) => {
              setMapPoi(p);
              setSelectedPlace(p);
            }}
          />
          {pickup && pickupManual ? (
            <Marker coordinate={pickup} title={t('pickup')} pinColor={BOOK_GREEN} kind="pickup" label="A" />
          ) : null}
          {drop && (
            <Marker coordinate={drop} title={t('destination')} pinColor={DROP_RED} kind="drop" label="B" />
          )}
          {routeCoords.length > 1 ? (
            <>
                    <Polyline coordinates={routeCoords} strokeColor="#ffffff" strokeWidth={12} />
                    <Polyline coordinates={routeCoords} strokeColor={BOOK_GREEN} strokeWidth={7} />
            </>
          ) : null}
          {liveRiders
            .filter(
              (r) =>
                Number.isFinite(Number(r.current_lat)) && Number.isFinite(Number(r.current_lng))
            )
            .slice(0, 12)
            .map((r) => (
              <Marker
                key={r.rider_id}
                coordinate={{
                  latitude: Number(r.current_lat),
                  longitude: Number(r.current_lng),
                }}
                title={r.full_name}
                description={`★ ${Number(r.rating_avg || 0).toFixed(1)} · ${r.plate_number || ''}`}
                pinColor={selectedRider?.rider_id === r.rider_id ? BOOK_GREEN : '#22C55E'}
                kind="rider"
                label="▶"
                tracksViewChanges={false}
                onPress={() => pickRider(r)}
              />
            ))}
        </MapView>

        {!isDesktop ? (
          <View style={[styles.topChrome, { top: insets.top + 6, pointerEvents: 'box-none' }]}>
            <View style={styles.phoneNavRow}>
              <TouchableOpacity
                style={styles.backChip}
                onPress={() => {
                  if (navigation.canGoBack?.()) navigation.goBack();
                  else navigation.navigate('Main', { screen: 'Home' });
                }}
                activeOpacity={0.88}
                hitSlop={6}
              >
                <FontAwesome5 name="arrow-left" size={14} color={Colors.onSurface} />
              </TouchableOpacity>
              <Text style={styles.greetText} numberOfLines={1}>
                {greet}
              </Text>
              <TouchableOpacity
                style={styles.backChip}
                onPress={() => {
                  if (searchOpen) {
                    Keyboard.dismiss();
                    setSuggestions([]);
                  }
                  setSearchOpen((v) => !v);
                }}
                activeOpacity={0.88}
                accessibilityLabel={searchOpen ? t('hideDestination') : t('showDestination')}
              >
                <FontAwesome5
                  name={searchOpen ? 'eye-slash' : 'search-location'}
                  size={13}
                  color={BOOK_GREEN}
                />
              </TouchableOpacity>
            </View>
            {searchOpen ? searchCard : collapsedTrip}
            {!gpsReady ? (
              <View style={styles.gpsWait}>
                <ActivityIndicator color="#fff" size="small" />
                <Text style={styles.gpsWaitText}>{t('waitingGps')}</Text>
              </View>
            ) : null}
            {mapPoi ? (
              <PlaceDetailsCard
                place={mapPoi}
                t={t}
                onClose={() => setMapPoi(null)}
                onGo={() => {
                  setDrop({ latitude: Number(mapPoi.latitude), longitude: Number(mapPoi.longitude) });
                  setDropAddress(mapPoi.label || mapPoi.name);
                  setDropPlace(mapPoi);
                  setMapPoi(null);
                  setSearchOpen(false);
                }}
              />
            ) : null}
            {showLiveMinutes && !previewRider ? (
              <View style={styles.etaBanner}>
                <Text style={styles.etaBannerMin}>{liveMinutes}</Text>
                <Text style={styles.etaBannerLabel}>{t('minutesFromYouShort')}</Text>
              </View>
            ) : null}
          </View>
        ) : (
          <View style={[styles.mapChrome, { top: insets.top + 8, pointerEvents: 'box-none' }]}>
            {!gpsReady ? (
              <View style={styles.gpsWait}>
                <ActivityIndicator color="#fff" size="small" />
                <Text style={styles.gpsWaitText}>{t('waitingGps')}</Text>
              </View>
            ) : null}
            {mapPoi ? (
              <PlaceDetailsCard
                place={mapPoi}
                t={t}
                onClose={() => setMapPoi(null)}
                onGo={() => {
                  setDrop({ latitude: Number(mapPoi.latitude), longitude: Number(mapPoi.longitude) });
                  setDropAddress(mapPoi.label || mapPoi.name);
                  setDropPlace(mapPoi);
                  setMapPoi(null);
                }}
              />
            ) : pickupPlace || dropPlace ? (
              <TripRoutePopup t={t} fromPlace={pickupPlace} toPlace={dropPlace} live={gpsReady} />
            ) : selectedPlace ? (
              <LocationChip place={selectedPlace} onClose={() => setSelectedPlace(null)} />
            ) : null}
            {showLiveMinutes ? (
              <View style={styles.etaBanner}>
                <Text style={styles.etaBannerMin}>{liveMinutes}</Text>
                <Text style={styles.etaBannerLabel}>{t('minutesFromYouShort')}</Text>
              </View>
            ) : null}
          </View>
        )}

        <TouchableOpacity
          style={[
            styles.gpsBtn,
            isDesktop ? styles.gpsBtnDesktop : { bottom: (sheetH || 300) + 14 },
          ]}
          onPress={() => {
            detectMyLocation();
            const region = regionFromCoords(myLoc || pickup, STREET_DELTA);
            if (region) animateRegion(mapRef, region);
          }}
          disabled={detecting}
        >
          {detecting ? (
            <ActivityIndicator color={BOOK_GREEN} />
          ) : (
            <FontAwesome5 name="crosshairs" size={16} color={BOOK_GREEN} />
          )}
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[
          styles.sheet,
          isDesktop && styles.sheetDesktop,
          !isDesktop && {
            height: sheetH,
            paddingBottom: Math.max(insets.bottom, 12),
          },
          isDesktop && { paddingBottom: Math.max(insets.bottom, 16) },
        ]}
      >
        {!isDesktop ? <View style={styles.handle} /> : null}

        {isDesktop ? (
          <>
            <Text style={styles.greetTextDesktop}>{greet} 👋</Text>
            {searchCard}
          </>
        ) : null}

        <ScrollView
          style={styles.sheetScroll}
          contentContainerStyle={styles.sheetScrollContent}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="always"
        >
          {previewRider ? (
            <RiderPreviewPanel
              rider={previewRider}
              fare={farePrice}
              t={t}
              loading={booking}
              onClose={() => {
                setPreviewRider(null);
                setSelectedRider(null);
              }}
              onRequest={onBook}
            />
          ) : (
            <>
              <View style={styles.sheetHead}>
                <Text style={styles.sheetTitle}>{t('nearbyRidersTitle')}</Text>
                {liveRiders.length > 1 ? (
                  <TouchableOpacity onPress={resolveTypedDestination}>
                    <Text style={styles.seeAll}>{t('seeAll')}</Text>
                  </TouchableOpacity>
                ) : null}
              </View>

              {roadFare ? (
                <View style={styles.fareChip}>
                  <Text style={styles.fareChipLabel}>{t('estimatedFare')}</Text>
                  <Text style={styles.fareChipVal}>{Number(farePrice).toLocaleString()} RWF</Text>
                  <Text style={styles.fareChipMeta}>
                    {fareKm} km · {t('paymentCash')}
                    {showLiveMinutes ? ` · ${liveMinutes} min` : ''}
                  </Text>
                </View>
              ) : null}

              {liveRiders.length > 0 ? (
                liveRiders.slice(0, 8).map((r) => (
                  <NearbyRiderCard
                    key={r.rider_id}
                    rider={r}
                    t={t}
                    fare={farePrice}
                    selected={selectedRider?.rider_id === r.rider_id}
                    onPress={pickRider}
                  />
                ))
              ) : estimate ? (
                <Text style={styles.emptyRiders}>{t('noRidersNearby')}</Text>
              ) : (
                <Text style={styles.emptyRiders}>{t('bookSub')}</Text>
              )}
            </>
          )}
        </ScrollView>

        {!previewRider ? (
          <View style={styles.sheetFooter}>
            {!roadFare ? (
              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={resolveTypedDestination}
                disabled={loading || resolving}
              >
                {loading || resolving ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.primaryBtnText}>{t('calculatePrice')}</Text>
                )}
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={[
                  styles.primaryBtn,
                  !(previewRider || selectedRider) && { opacity: 0.55 },
                ]}
                onPress={() => {
                  if (selectedRider) {
                    setPreviewRider(selectedRider);
                  } else {
                    Alert.alert(t('book'), t('selectRiderFirst'));
                  }
                }}
                disabled={!(previewRider || selectedRider)}
              >
                <Text style={styles.primaryBtnText}>
                  {selectedRider ? t('requestThisRider').toUpperCase() : t('selectRiderFirstShort')}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#EEF1F4' },
  rootDesktop: {
    flexDirection: 'row',
    ...(Platform.OS === 'web' ? { minHeight: '100%' } : null),
  },
  mapPane: { ...StyleSheet.absoluteFillObject },
  mapPaneDesktop: {
    position: 'relative',
    flex: 1,
    minWidth: 0,
    minHeight: 0,
  },
  topChrome: {
    position: 'absolute',
    left: 14,
    right: 14,
    zIndex: 8,
  },
  mapChrome: {
    position: 'absolute',
    left: 14,
    right: 14,
    zIndex: 6,
  },
  phoneNavRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    marginBottom: 10,
  },
  backChip: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: 'rgba(26,29,38,0.08)',
    ...(Platform.OS === 'web'
      ? { boxShadow: '0 4px 14px rgba(12,14,22,0.1)' }
      : {
          shadowColor: '#0C0E16',
          shadowOpacity: 0.1,
          shadowRadius: 8,
          shadowOffset: { width: 0, height: 3 },
          elevation: 4,
        }),
  },
  greetRow: {
    marginBottom: 10,
    paddingHorizontal: 4,
  },
  greetText: {
    flex: 1,
    fontSize: 17,
    fontWeight: '800',
    color: Colors.onSurface,
    letterSpacing: -0.3,
    textShadowColor: 'rgba(255,255,255,0.9)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 4,
  },
  greetTextDesktop: {
    fontSize: 22,
    fontWeight: '800',
    color: Colors.onSurface,
    marginBottom: 12,
    letterSpacing: -0.3,
  },
  searchCard: {
    backgroundColor: '#fff',
    borderRadius: 20,
    paddingHorizontal: 14,
    paddingTop: 12,
    paddingBottom: 10,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: 'rgba(26,29,38,0.06)',
    ...(Platform.OS === 'web'
      ? { boxShadow: '0 10px 28px rgba(12,14,22,0.12)' }
      : {
          shadowColor: '#0C0E16',
          shadowOpacity: 0.12,
          shadowRadius: 16,
          shadowOffset: { width: 0, height: 6 },
          elevation: 6,
        }),
  },
  searchHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 8,
    paddingHorizontal: 2,
  },
  searchEyebrow: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.muted,
  },
  searchToggle: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F3F4F6',
  },
  collapsedTrip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#fff',
    borderRadius: 18,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: 'rgba(26,29,38,0.06)',
    ...(Platform.OS === 'web'
      ? { boxShadow: '0 8px 20px rgba(12,14,22,0.1)' }
      : {
          shadowColor: '#0C0E16',
          shadowOpacity: 0.1,
          shadowRadius: 12,
          shadowOffset: { width: 0, height: 4 },
          elevation: 5,
        }),
  },
  collapsedDots: { alignItems: 'center', width: 16 },
  dotGreenSm: {
    width: 9,
    height: 9,
    borderRadius: 5,
    backgroundColor: BOOK_GREEN,
  },
  collapsedLine: {
    width: 2,
    height: 10,
    backgroundColor: 'rgba(26,29,38,0.15)',
    marginVertical: 2,
    borderRadius: 1,
  },
  pinRedSm: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: DROP_RED,
    alignItems: 'center',
    justifyContent: 'center',
  },
  collapsedTextCol: { flex: 1, minWidth: 0 },
  collapsedFrom: { fontSize: 12, fontWeight: '600', color: Colors.muted },
  collapsedTo: { fontSize: 14, fontWeight: '800', color: Colors.onSurface, marginTop: 2 },
  collapsedEdit: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#F0FDF4',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  collapsedEditText: { fontSize: 11, fontWeight: '800', color: BOOK_GREEN },
  searchRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  searchFields: { flex: 1, minWidth: 0 },
  field: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 6,
    paddingHorizontal: 4,
    borderRadius: 12,
  },
  fieldActive: { backgroundColor: '#F0FDF4' },
  fieldTextCol: { flex: 1, minWidth: 0 },
  fieldLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: Colors.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  fieldDivider: {
    height: 1,
    backgroundColor: 'rgba(26,29,38,0.06)',
    marginLeft: 28,
    marginVertical: 2,
  },
  dotGreen: {
    width: 12,
    height: 12,
    borderRadius: 6,
    backgroundColor: BOOK_GREEN,
  },
  pinRed: {
    width: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: DROP_RED,
    alignItems: 'center',
    justifyContent: 'center',
  },
  input: {
    paddingVertical: Platform.OS === 'web' ? 2 : 0,
    color: Colors.onSurface,
    fontSize: 15,
    fontWeight: '700',
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : null),
  },
  swapBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F0FDF4',
    borderWidth: 1,
    borderColor: 'rgba(22,163,74,0.25)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  suggestWrap: {
    marginTop: 8,
    borderTopWidth: 1,
    borderTopColor: 'rgba(26,29,38,0.06)',
    maxHeight: 180,
    overflow: 'hidden',
  },
  suggestItem: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    paddingVertical: 10,
    paddingHorizontal: 4,
    borderBottomWidth: 1,
    borderBottomColor: 'rgba(26,29,38,0.04)',
  },
  suggestIcon: { marginTop: 3 },
  suggestName: { fontWeight: '800', color: Colors.onSurface, fontSize: 14 },
  suggestMeta: { color: Colors.muted, fontSize: 12, marginTop: 2 },
  gpsBtnDesktop: {
    bottom: 24,
    right: 20,
  },
  sheetDesktop: {
    position: 'relative',
    width: 420,
    maxWidth: '42%',
    height: '100%',
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
    borderLeftWidth: 1,
    borderLeftColor: 'rgba(26,29,38,0.06)',
    paddingTop: 20,
    ...(Platform.OS === 'web' ? { boxShadow: '-8px 0 28px rgba(26,29,38,0.08)' } : null),
  },
  etaBanner: {
    marginTop: 6,
    alignSelf: 'center',
    backgroundColor: BOOK_GREEN,
    borderRadius: 14,
    paddingVertical: 6,
    paddingHorizontal: 14,
    alignItems: 'center',
    minWidth: 88,
  },
  etaBannerMin: { color: '#fff', fontSize: 20, fontWeight: '800', lineHeight: 22 },
  etaBannerLabel: { color: 'rgba(255,255,255,0.92)', fontWeight: '700', fontSize: 10 },
  gpsWait: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(26,29,38,0.78)',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 6,
    marginBottom: 8,
    marginTop: 6,
  },
  gpsWaitText: { color: '#fff', fontWeight: '700', fontSize: 11 },
  gpsBtn: {
    position: 'absolute',
    right: 16,
    bottom: '48%',
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: 'rgba(26,29,38,0.08)',
    zIndex: 6,
    alignItems: 'center',
    justifyContent: 'center',
    ...(Platform.OS === 'web'
      ? { boxShadow: '0 4px 14px rgba(12,14,22,0.12)' }
      : {
          shadowColor: '#0C0E16',
          shadowOpacity: 0.12,
          shadowRadius: 8,
          shadowOffset: { width: 0, height: 3 },
          elevation: 4,
        }),
  },
  handle: {
    alignSelf: 'center',
    width: 40,
    height: 4,
    borderRadius: 99,
    backgroundColor: '#D1D5DB',
    marginBottom: 10,
  },
  sheet: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: '#fff',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 16,
    paddingTop: 10,
    ...(Platform.OS === 'web'
      ? { boxShadow: '0 -8px 32px rgba(12,14,22,0.1)' }
      : {
          shadowColor: '#0C0E16',
          shadowOpacity: 0.1,
          shadowRadius: 16,
          shadowOffset: { width: 0, height: -4 },
          elevation: 10,
        }),
  },
  sheetScroll: { flex: 1 },
  sheetScrollContent: { paddingBottom: 8, flexGrow: 1 },
  sheetHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  sheetTitle: { fontSize: 17, fontWeight: '800', color: Colors.onSurface },
  seeAll: { fontSize: 13, fontWeight: '700', color: BOOK_GREEN },
  fareChip: {
    backgroundColor: '#F0FDF4',
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: 'rgba(22,163,74,0.18)',
  },
  fareChipLabel: { fontSize: 11, fontWeight: '700', color: Colors.muted },
  fareChipVal: { fontSize: 20, fontWeight: '800', color: Colors.onSurface, marginTop: 2 },
  fareChipMeta: { fontSize: 12, color: Colors.muted, marginTop: 2, fontWeight: '600' },
  emptyRiders: { color: Colors.muted, fontSize: 13, lineHeight: 19, marginTop: 4 },
  sheetFooter: {
    paddingTop: 8,
  },
  primaryBtn: {
    backgroundColor: BOOK_GREEN,
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: { color: '#fff', fontWeight: '800', fontSize: 14, letterSpacing: 0.4 },
});
