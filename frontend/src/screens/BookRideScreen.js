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
  Linking,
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
import { KIGALI_CENTER, STREET_DELTA } from '../constants/theme';
import { useWebLayout } from '../hooks/useWebLayout';
import { useLanguage } from '../context/LanguageContext';
import {
  autocompletePlaces,
  localAutocomplete,
  resolvePlace,
  reverseGeocodeCoords,
  reverseGeocodeDetails,
} from '../utils/places';
import {
  ensurePhoneGps,
  getPhoneGps,
  watchPhoneGps,
  coordFromMapEvent,
  regionFromCoords,
} from '../utils/gps';
import { minutesFromSeconds } from '../utils/eta';
import { useAuth } from '../context/AuthContext';
import { formatPlaceLabel } from '../utils/placeAddress';
import LocationChip from '../components/LocationChip';
import TripRoutePopup from '../components/TripRoutePopup';
import { FARE_BASE, FARE_RATE_PER_KM, haversineKm, resolvePassengerFare } from '../utils/fare';
import { hapticError, hapticMedium, hapticSuccess } from '../ui';
import { fetchMotoRoute } from '../utils/roadLine';
import { scrollInputIntoView } from '../utils/formScroll';
import { isFiniteCoord, toLatLng } from '../utils/safeCoords';

const BOOK_GREEN = '#16A34A';
const ROUTE_BLUE = '#2563EB';
const PICKUP_BLUE = '#2563EB';
const DROP_RED = '#EF4444';
const MOTO_AMBER = '#EAB308';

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
  const suggestSeq = useRef(0);
  const routeGen = useRef(0);
  const pickingRef = useRef(picking);
  const pickupRef = useRef(pickup);
  const sheetScrollRef = useRef(null);
  const pickupInputRef = useRef(null);
  const dropInputRef = useRef(null);
  const focusedInputRef = useRef(null);
  const [kbHeight, setKbHeight] = useState(0);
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
    const showEvt = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvt = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvt, (e) => {
      const h = e?.endCoordinates?.height || 0;
      setKbHeight(h);
      if (focusedInputRef.current) {
        scrollInputIntoView(sheetScrollRef, focusedInputRef.current, {
          keyboardHeight: h,
          topGap: 16,
          aboveKeyboard: 240,
        });
      }
    });
    const hide = Keyboard.addListener(hideEvt, () => setKbHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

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
    const joinNearby = () => socket.emit('join:nearby');
    joinNearby();
    let refreshBusy = false;
    const refresh = async () => {
      if (refreshBusy) return;
      refreshBusy = true;
      try {
        // Wide radius so On-duty motors stay visible across Kigali / nearby districts
        const { data } = await riderApi.nearby(pickup.latitude, pickup.longitude, null, 250);
        const list = data?.data?.riders || [];
        setLiveRiders(list.length ? list : estimate?.nearby_riders || []);
      } catch (err) {
        if (typeof __DEV__ !== 'undefined' && __DEV__) {
          console.warn('nearby refresh', err?.message || err);
        }
      } finally {
        refreshBusy = false;
      }
    };
    refresh();

    const onLoc = (p) => {
      if (!p?.rider_id || p.lat == null || p.lng == null) return;
      if (p.is_online === false) {
        setLiveRiders((prev) => prev.filter((r) => String(r.rider_id) !== String(p.rider_id)));
        return;
      }
      setLiveRiders((prev) => {
        const idx = prev.findIndex((r) => String(r.rider_id) === String(p.rider_id));
        const onTrip = !!(p.on_trip || p.duty_status === 'on_trip');
        if (idx < 0) {
          // New online motor — show immediately (don't wait for poll)
          return [
            ...prev,
            {
              rider_id: p.rider_id,
              current_lat: p.lat,
              current_lng: p.lng,
              full_name: p.full_name || p.name,
              phone: p.phone,
              plate_number: p.plate_number,
              on_trip: onTrip,
              bookable: !onTrip,
              duty_status: onTrip ? 'on_trip' : 'available',
              is_online: true,
            },
          ];
        }
        const next = [...prev];
        next[idx] = {
          ...next[idx],
          current_lat: p.lat,
          current_lng: p.lng,
          is_online: true,
          ...(p.on_trip != null
            ? { on_trip: onTrip, bookable: !onTrip, duty_status: onTrip ? 'on_trip' : 'available' }
            : {}),
        };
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
    const onConnect = () => {
      joinNearby();
      refresh();
    };
    socket.on('rider:location', onLoc);
    socket.on('rider:status', onStatus);
    socket.on('connect', onConnect);
    const interval = setInterval(refresh, 8000);
    return () => {
      socket.emit('leave:nearby');
      socket.off('rider:location', onLoc);
      socket.off('rider:status', onStatus);
      socket.off('connect', onConnect);
      clearInterval(interval);
    };
  }, [pickup?.latitude, pickup?.longitude, estimate?.nearby_riders]);

  const pickRider = (r) => {
    if (!r) return;
    if (r.on_trip || r.duty_status === 'on_trip' || r.bookable === false) {
      Alert.alert(
        t('riderOnTrip') || 'On trip',
        t('riderBusyHint') || 'This motor is online but already with a passenger. Pick a green Online motor.'
      );
      return;
    }
    setSelectedRider(r);
    setPreviewRider(r);
  };

  const bookableRiders = liveRiders.filter(
    (r) => r && !r.on_trip && r.duty_status !== 'on_trip' && r.bookable !== false
  );

  const promptEnableGps = () => {
    Alert.alert(t('allowGpsTitle'), t('gpsDeniedBody'), [
      { text: t('openGpsSettings'), onPress: () => Linking.openSettings?.().catch(() => {}) },
      { text: t('enableGpsCta'), onPress: () => detectMyLocation() },
      { text: 'OK', style: 'cancel' },
    ]);
  };

  const detectMyLocation = async () => {
    setDetecting(true);
    try {
      const gate = await ensurePhoneGps();
      if (!gate.ok) {
        setGpsReady(false);
        promptEnableGps();
        return;
      }
      const gps = await getPhoneGps();
      if (!gps.ok || !gps.coords) {
        setGpsReady(false);
        promptEnableGps();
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
      animateRegion(mapRef, {
        ...gps.coords,
        latitudeDelta: STREET_DELTA,
        longitudeDelta: STREET_DELTA,
      });
      if (dropRef.current) {
        planMotoTrip(gps.coords, dropRef.current);
      } else {
        setPicking('drop');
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
    setTravelSeconds(null);
    setRouteCoords([]);
    // Instant RURA-aligned fare (short ≤2 km = 500 RWF; Kigali 59.28/km)
    const quickKm = haversineKm(from, to);
    if (quickKm > 0) {
      setRoadFare(
        resolvePassengerFare({
          km: quickKm,
          perKm: FARE_RATE_PER_KM,
          baseFare: FARE_BASE,
          from,
          to,
        })
      );
    } else {
      setRoadFare(null);
    }
    let priced = quickKm > 0;
    try {
      const road = await fetchMotoRoute(from, to);
      if (gen !== routeGen.current) return;
      if (road?.polyline?.length > 1) {
        setRouteCoords(road.polyline);
        fitCoords(mapRef, road.polyline, {
          edgePadding: { top: 72, right: 36, bottom: 140, left: 36 },
          animated: true,
        });
        setTravelSeconds(road.durationSeconds);
        setRoadFare(
          resolvePassengerFare({
            km: road.distanceKm,
            perKm: FARE_RATE_PER_KM,
            baseFare: FARE_BASE,
            from,
            to,
          })
        );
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
          edgePadding: { top: 72, right: 36, bottom: 140, left: 36 },
          animated: true,
        });
      }
      // Passenger fare: RURA Apr 2026 (Kigali 59.28/km · intercity 41.58/km · short 500 RWF)
      if (data.data?.estimatedPrice != null || data.data?.distanceKm || road?.distanceKm) {
        const km = Number(data.data.roadDistanceKm || data.data.distanceKm || road?.distanceKm || 0);
        setTravelSeconds(data.data.etaSeconds || road?.durationSeconds || null);
        setRoadFare(
          resolvePassengerFare({
            km,
            perKm: data.data?.perKm,
            baseFare: data.data?.baseFare,
            minimumFare: data.data?.minimumFare,
            maxFare: data.data?.maxFare,
            serverPrice: data.data?.estimatedPrice ?? data.data?.fare_to_pay_rider,
            intercity: data.data?.intercity,
            from,
            to,
          })
        );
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
    if (!coords) return;
    const name = e?.nativeEvent?.name;
    // Auto-pin: first tap fills pickup if missing, otherwise active field (usually destination)
    const mode = !pickupRef.current ? 'pickup' : pickingRef.current || 'drop';
    applyMapPoint(coords, mode, { name });
    if (mode === 'drop') {
      setSearchOpen(false);
      setPicking('drop');
    }
  };

  const onTypePlace = (field, text) => {
    if (field === 'pickup') setPickupAddress(text);
    else setDropAddress(text);
    setSuggestFor(field);
    const q = String(text || '').trim();
    if (q.length < 2) {
      setSuggestions([]);
      if (suggestTimer.current) clearTimeout(suggestTimer.current);
      return;
    }
    // Instant local Rwanda hits while live Photon/Nominatim loads
    const instant = localAutocomplete(q);
    if (instant.length) setSuggestions(instant);
    if (suggestTimer.current) clearTimeout(suggestTimer.current);
    const seq = ++suggestSeq.current;
    suggestTimer.current = setTimeout(async () => {
      const bias = pickupRef.current || dropRef.current || myLoc;
      const list = await autocompletePlaces(text, bias);
      if (seq !== suggestSeq.current) return;
      setSuggestions(list);
    }, 220);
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
    if (!pickup) {
      Alert.alert(t('error'), t('setPickupFirst') || 'Set your pickup location first.');
      return;
    }
    if (!drop) {
      Alert.alert(t('error'), t('missingPlaces') || 'Set your destination first.');
      return;
    }
    if (!roadFare) {
      Alert.alert(t('error'), t('calculatePrice') || 'Calculate the fare first.');
      return;
    }
    const from = toLatLng(pickup);
    const to = toLatLng(drop);
    if (!from || !to) {
      Alert.alert(t('error'), t('missingPlaces') || 'Set a valid pickup and destination on the map.');
      return;
    }
    const rider =
      previewRider ||
      selectedRider ||
      bookableRiders[0] ||
      liveRiders.find((r) => r?.bookable !== false && !r?.on_trip);
    if (!rider?.rider_id || rider.on_trip || rider.bookable === false) {
      Alert.alert(t('error'), t('selectRiderFirst') || 'Pick an online free motor first.');
      return;
    }
    if (!previewRider && rider) {
      setPreviewRider(rider);
      setSelectedRider(rider);
    }
    bookLock.current = true;
    setBooking(true);
    hapticMedium();
    try {
      const payload = {
        pickup_lat: from.latitude,
        pickup_lng: from.longitude,
        dropoff_lat: to.latitude,
        dropoff_lng: to.longitude,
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
        hapticError();
        Alert.alert(t('error'), localizedError(t, data?.message || t('error')));
        return;
      }
      hapticSuccess();
      // Waiting-for-approval screen (green) — matches mockup
      navigation.replace('TrackRide', { rideId });
    } catch (err) {
      hapticError();
      const status = err?.response?.status;
      const payload = err?.response?.data;
      const msg = payload?.message || err.message || t('error');
      // If API returned an existing ride under a weird shape, try resume
      const resumeId = payload?.data?.ride?.id;
      if (resumeId) {
        navigation.replace('TrackRide', { rideId: resumeId });
        return;
      }
      const title =
        status === 409
          ? t('chooseAnotherRider') || 'Choose another rider'
          : status === 400
            ? t('error')
            : status === 429
              ? t('pleaseWait') || 'Please wait'
              : t('error');
      Alert.alert(title, localizedError(t, msg));
      // Rider may have gone busy/offline — refresh nearby list for another request
      const refreshAt = toLatLng(pickup);
      if (refreshAt) {
        riderApi
          .nearby(refreshAt.latitude, refreshAt.longitude, null, 80)
          .then(({ data }) => {
            const list = (data.data?.riders || []).filter((r) =>
              isFiniteCoord(r.current_lat, r.current_lng)
            );
            setLiveRiders(list);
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
      : KIGALI_CENTER;

  const searching = suggestions.length > 0;
  // Keep sheet compact so the map stays clearly visible (mockup-style)
  const sheetH = isDesktop
    ? undefined
    : Math.min(
        previewRider ? Math.round(winH * 0.52) : searching ? Math.round(winH * 0.34) : Math.round(winH * 0.36),
        previewRider ? 420 : searching ? 300 : 320
      );

  const searchCard = (
    <View style={styles.searchCard}>
      <View style={styles.searchHead}>
        <Text style={styles.searchEyebrow}>{t('whereWantToGo') || t('whereGoing')}</Text>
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
                ref={pickupInputRef}
                style={styles.input}
                value={pickupAddress}
                onChangeText={(v) => onTypePlace('pickup', v)}
                onFocus={() => {
                  focusedInputRef.current = pickupInputRef;
                  setSuggestFor('pickup');
                  setPicking('pickup');
                  setSearchOpen(true);
                  scrollInputIntoView(sheetScrollRef, pickupInputRef, {
                    keyboardHeight: kbHeight,
                    topGap: 16,
                    aboveKeyboard: 260,
                  });
                }}
                placeholder={t('yourLiveLocation')}
                placeholderTextColor={Colors.muted}
                returnKeyType="next"
                accessibilityLabel={t('fromLabel')}
              />
            </View>
            <TouchableOpacity
              style={styles.locBtn}
              onPress={detectMyLocation}
              disabled={detecting}
              hitSlop={8}
            >
              {detecting ? (
                <ActivityIndicator color={BOOK_GREEN} />
              ) : (
                <FontAwesome5 name="location-arrow" size={14} color={BOOK_GREEN} />
              )}
            </TouchableOpacity>
          </View>
          <View style={styles.fieldDivider} />
          <View
            style={[
              styles.field,
              styles.fieldDrop,
              picking === 'drop' && styles.fieldActive,
              picking === 'drop' && styles.fieldDropActive,
            ]}
          >
            <View style={styles.pinRed}>
              <FontAwesome5 name="map-marker-alt" size={12} color="#fff" />
            </View>
            <View style={styles.fieldTextCol}>
              <Text style={[styles.fieldLabel, styles.fieldLabelDrop]}>{t('toLabel')}</Text>
              <TextInput
                ref={dropInputRef}
                style={[styles.input, styles.inputDrop]}
                value={dropAddress}
                onChangeText={(v) => onTypePlace('drop', v)}
                onFocus={() => {
                  focusedInputRef.current = dropInputRef;
                  setSuggestFor('drop');
                  setPicking('drop');
                  setSearchOpen(true);
                  scrollInputIntoView(sheetScrollRef, dropInputRef, {
                    keyboardHeight: kbHeight,
                    topGap: 16,
                    aboveKeyboard: 260,
                  });
                }}
                placeholder={t('destinationPlaceholder')}
                placeholderTextColor={Colors.muted}
                returnKeyType="search"
                onSubmitEditing={resolveTypedDestination}
                accessibilityLabel={t('toLabel')}
              />
            </View>
            {dropAddress ? (
              <TouchableOpacity
                style={styles.locBtn}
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
                <FontAwesome5 name="times-circle" size={16} color={Colors.muted} />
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
          style={styles.mapFill}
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
          {isFiniteCoord(pickup?.latitude, pickup?.longitude) ? (
            <Marker
              coordinate={pickup}
              title={t('pickup')}
              pinColor={PICKUP_BLUE}
              kind="pickup"
              label="A"
            />
          ) : null}
          {isFiniteCoord(drop?.latitude, drop?.longitude) ? (
            <Marker coordinate={drop} title={t('destination')} pinColor={DROP_RED} kind="drop" label="B" />
          ) : null}
          {routeCoords.length > 1 ? (
            <>
              <Polyline coordinates={routeCoords} strokeColor="#ffffff" strokeWidth={12} />
              <Polyline coordinates={routeCoords} strokeColor={ROUTE_BLUE} strokeWidth={7} />
            </>
          ) : null}
          {liveRiders
            .filter((r) => isFiniteCoord(r.current_lat, r.current_lng))
            .slice(0, 16)
            .map((r) => {
              const busy = !!r.on_trip || r.duty_status === 'on_trip';
              return (
                <Marker
                  key={r.rider_id}
                  coordinate={{
                    latitude: Number(r.current_lat),
                    longitude: Number(r.current_lng),
                  }}
                  title={r.full_name}
                  description={
                    busy
                      ? t('riderOnTrip') || 'On trip'
                      : `★ ${Number(r.rating_avg || 0).toFixed(1)} · ${r.plate_number || ''}`
                  }
                  pinColor={
                    busy
                      ? '#D97706'
                      : selectedRider?.rider_id === r.rider_id
                        ? BOOK_GREEN
                        : '#16A34A'
                  }
                  kind="rider"
                  label={busy ? '…' : '▶'}
                  tracksViewChanges={false}
                  onPress={() => pickRider(r)}
                />
              );
            })}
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
                {t('whereGoing')}
              </Text>
              {roadFare ? (
                <View style={styles.liveChip}>
                  <Text style={styles.liveChipText}>LIVE</Text>
                </View>
              ) : (
                <View style={{ width: 40 }} />
              )}
            </View>
            {searchOpen ? searchCard : collapsedTrip}
            {!gpsReady ? (
              <TouchableOpacity
                style={styles.gpsWait}
                onPress={detectMyLocation}
                activeOpacity={0.88}
                disabled={detecting}
              >
                {detecting ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <FontAwesome5 name="location-arrow" size={12} color="#fff" />
                )}
                <Text style={styles.gpsWaitText}>
                  {detecting ? t('waitingGps') : t('enableGpsBanner')}
                </Text>
                {!detecting ? (
                  <Text style={styles.gpsWaitCta}>{t('enableGpsCta')}</Text>
                ) : null}
              </TouchableOpacity>
            ) : picking === 'drop' && !drop ? (
              <View style={styles.mapHint}>
                <FontAwesome5 name="hand-pointer" size={11} color={Colors.onSurface} />
                <Text style={styles.mapHintText}>{t('tapMapSetDestination')}</Text>
              </View>
            ) : null}
            {mapPoi ? (
              <PlaceDetailsCard
                place={mapPoi}
                t={t}
                onClose={() => setMapPoi(null)}
                onPickup={() => {
                  const coords = {
                    latitude: Number(mapPoi.latitude),
                    longitude: Number(mapPoi.longitude),
                  };
                  setPickup(coords);
                  setPickupAddress(mapPoi.label || mapPoi.name);
                  setPickupPlace(mapPoi);
                  setPickupManual(true);
                  setMapPoi(null);
                  setSearchOpen(false);
                  setPicking('drop');
                }}
                onGo={() => {
                  const coords = {
                    latitude: Number(mapPoi.latitude),
                    longitude: Number(mapPoi.longitude),
                  };
                  setDrop(coords);
                  setDropAddress(mapPoi.label || mapPoi.name);
                  setDropPlace(mapPoi);
                  setMapPoi(null);
                  setSearchOpen(false);
                  if (pickup) {
                    planMotoTrip(pickup, coords);
                  }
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
              <TouchableOpacity
                style={styles.gpsWait}
                onPress={detectMyLocation}
                activeOpacity={0.88}
                disabled={detecting}
              >
                {detecting ? (
                  <ActivityIndicator color="#fff" size="small" />
                ) : (
                  <FontAwesome5 name="location-arrow" size={12} color="#fff" />
                )}
                <Text style={styles.gpsWaitText}>
                  {detecting ? t('waitingGps') : t('enableGpsBanner')}
                </Text>
                {!detecting ? (
                  <Text style={styles.gpsWaitCta}>{t('enableGpsCta')}</Text>
                ) : null}
              </TouchableOpacity>
            ) : null}
            {mapPoi ? (
              <PlaceDetailsCard
                place={mapPoi}
                t={t}
                onClose={() => setMapPoi(null)}
                onPickup={() => {
                  const coords = {
                    latitude: Number(mapPoi.latitude),
                    longitude: Number(mapPoi.longitude),
                  };
                  setPickup(coords);
                  setPickupAddress(mapPoi.label || mapPoi.name);
                  setPickupPlace(mapPoi);
                  setPickupManual(true);
                  setMapPoi(null);
                  setPicking('drop');
                }}
                onGo={() => {
                  const coords = {
                    latitude: Number(mapPoi.latitude),
                    longitude: Number(mapPoi.longitude),
                  };
                  setDrop(coords);
                  setDropAddress(mapPoi.label || mapPoi.name);
                  setDropPlace(mapPoi);
                  setMapPoi(null);
                  if (pickup) {
                    planMotoTrip(pickup, coords);
                  }
                }}
              />
            ) : pickupPlace || dropPlace ? (
              <TripRoutePopup t={t} fromPlace={pickupPlace} toPlace={dropPlace} live={gpsReady} />
            ) : selectedPlace ? (
              <LocationChip place={selectedPlace} onClose={() => setSelectedPlace(null)} />
            ) : null}
            {showLiveMinutes && !roadFare ? (
              <View style={styles.etaBanner}>
                <Text style={styles.etaBannerMin}>{liveMinutes}</Text>
                <Text style={styles.etaBannerLabel}>{t('minutesFromYouShort')}</Text>
              </View>
            ) : null}
            {roadFare ? (
              <View style={styles.mapStatRow}>
                <View style={styles.mapStatChip}>
                  <FontAwesome5 name="clock" size={13} color="#fff" solid />
                  <Text style={styles.mapStatText}>{liveMinutes} min</Text>
                </View>
                <View style={styles.mapStatChip}>
                  <FontAwesome5 name="route" size={13} color="#fff" solid />
                  <Text style={styles.mapStatText}>{fareKm ? `${fareKm} km` : '—'}</Text>
                </View>
              </View>
            ) : null}
          </View>
        )}

        <TouchableOpacity
          style={[
            styles.gpsBtn,
            !gpsReady && styles.gpsBtnNeed,
            isDesktop ? styles.gpsBtnDesktop : { bottom: roadFare ? 72 : 16 },
          ]}
          onPress={() => {
            detectMyLocation();
          }}
          disabled={detecting}
          accessibilityLabel={gpsReady ? t('trackingMyGps') : t('enableGpsCta')}
        >
          {detecting ? (
            <ActivityIndicator color={gpsReady ? Colors.primary : '#fff'} />
          ) : (
            <FontAwesome5
              name="crosshairs"
              size={16}
              color={gpsReady ? Colors.primary : '#fff'}
            />
          )}
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? insets.top : 0}
        style={[
          styles.sheet,
          isDesktop && styles.sheetDesktop,
          !isDesktop && {
            height: sheetH,
            paddingBottom: Math.max(insets.bottom, 12) + (kbHeight > 0 ? Math.min(kbHeight, 120) : 0),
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
          ref={sheetScrollRef}
          style={styles.sheetScroll}
          contentContainerStyle={[
            styles.sheetScrollContent,
            { paddingBottom: 8 + (kbHeight > 0 ? kbHeight + 24 : 0) },
          ]}
          showsVerticalScrollIndicator={false}
          keyboardShouldPersistTaps="always"
          keyboardDismissMode="interactive"
          automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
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
              {(pickupAddress || dropAddress) ? (
                <View style={styles.tripSummary}>
                  <View style={styles.tripLine}>
                    <View style={[styles.tripDot, { backgroundColor: PICKUP_BLUE }]} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.tripValue} numberOfLines={1}>
                        {pickupAddress || t('yourLiveLocation')}
                      </Text>
                    </View>
                  </View>
                  <View style={styles.tripConnector} />
                  <View style={styles.tripLine}>
                    <View style={[styles.tripDot, { backgroundColor: DROP_RED }]} />
                    <View style={{ flex: 1 }}>
                      <Text style={styles.tripValue} numberOfLines={1}>
                        {dropAddress || t('destinationPlaceholder')}
                      </Text>
                    </View>
                  </View>
                  {roadFare ? (
                    <View style={styles.motoFareBlock}>
                      <View style={styles.motoFareRow}>
                        <View style={styles.motoFareLeft}>
                          <FontAwesome5 name="motorcycle" size={16} color={Colors.onSurface} solid />
                          <View style={{ flex: 1 }}>
                            <Text style={styles.motoFareTitle}>{t('ordinaryMoto')}</Text>
                            <Text style={styles.motoFareMeta}>
                              {showLiveMinutes ? `${liveMinutes} min` : '—'} ·{' '}
                              {fareKm ? `${Number(fareKm).toFixed(1)} km` : '—'} · 1
                            </Text>
                          </View>
                        </View>
                        <Text style={styles.motoFarePrice}>
                          {Number(farePrice).toLocaleString()} RWF
                        </Text>
                      </View>
                    </View>
                  ) : null}
                </View>
              ) : null}

              {roadFare && liveRiders.length > 0 ? (
                <View style={styles.sheetHead}>
                  <Text style={styles.sheetTitle}>{t('nearbyRidersTitle')}</Text>
                  <Text style={styles.sheetSub}>
                    {(t('onlineVsTripHint') ||
                      '{{online}} online · {{busy}} on trip')
                      .replace('{{online}}', String(bookableRiders.length))
                      .replace(
                        '{{busy}}',
                        String(liveRiders.length - bookableRiders.length)
                      )}
                  </Text>
                </View>
              ) : null}

              {liveRiders.length > 0 ? (
                <>
                  {bookableRiders.length ? (
                    <Text style={styles.listSection}>{t('riderOnlineFree') || 'Online'}</Text>
                  ) : null}
                  {bookableRiders.slice(0, 6).map((r) => (
                    <NearbyRiderCard
                      key={r.rider_id}
                      rider={r}
                      t={t}
                      fare={farePrice}
                      selected={selectedRider?.rider_id === r.rider_id}
                      onPress={pickRider}
                    />
                  ))}
                  {liveRiders.some((r) => r.on_trip || r.duty_status === 'on_trip') ? (
                    <Text style={styles.listSection}>{t('riderOnTrip') || 'On trip'}</Text>
                  ) : null}
                  {liveRiders
                    .filter((r) => r.on_trip || r.duty_status === 'on_trip')
                    .slice(0, 4)
                    .map((r) => (
                      <NearbyRiderCard
                        key={`busy-${r.rider_id}`}
                        rider={r}
                        t={t}
                        fare={null}
                        selected={false}
                        onPress={pickRider}
                      />
                    ))}
                </>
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
                style={styles.primaryBtn}
                onPress={() => {
                  const pick = selectedRider || bookableRiders[0];
                  if (pick && !pick.on_trip && pick.bookable !== false) {
                    setSelectedRider(pick);
                    setPreviewRider(pick);
                  } else {
                    Alert.alert(t('book'), t('selectRiderFirst'));
                  }
                }}
                disabled={!selectedRider && !bookableRiders[0]}
              >
                <Text style={styles.primaryBtnText}>{t('bookMotoCta')}</Text>
              </TouchableOpacity>
            )}
          </View>
        ) : null}
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#D6E4F5' },
  rootDesktop: {
    flexDirection: 'row',
    ...(Platform.OS === 'web' ? { minHeight: '100%' } : null),
  },
  mapPane: {
    flex: 1,
    minHeight: 260,
    width: '100%',
    backgroundColor: '#D6E4F5',
    overflow: 'hidden',
  },
  mapFill: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
  },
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
    borderRadius: 22,
    paddingHorizontal: 14,
    paddingTop: 14,
    paddingBottom: 12,
    marginBottom: 8,
    borderWidth: 1,
    borderColor: 'rgba(26,29,38,0.08)',
    ...(Platform.OS === 'web'
      ? { boxShadow: '0 12px 32px rgba(12,14,22,0.14)' }
      : {
          shadowColor: '#0C0E16',
          shadowOpacity: 0.14,
          shadowRadius: 18,
          shadowOffset: { width: 0, height: 7 },
          elevation: 7,
        }),
  },
  searchHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
    paddingHorizontal: 2,
  },
  searchEyebrow: {
    fontSize: 15,
    fontWeight: '800',
    color: Colors.onSurface,
    letterSpacing: -0.2,
    flex: 1,
    paddingRight: 8,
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
    paddingVertical: 10,
    paddingHorizontal: 8,
    borderRadius: 14,
    minHeight: 58,
  },
  fieldDrop: {
    backgroundColor: '#FFF8F7',
    borderWidth: 1,
    borderColor: 'rgba(239,68,68,0.18)',
    marginTop: 2,
  },
  fieldDropActive: {
    borderColor: DROP_RED,
    backgroundColor: '#FFF1F0',
  },
  fieldActive: { backgroundColor: Colors.primarySoft },
  fieldTextCol: { flex: 1, minWidth: 0 },
  fieldLabel: {
    fontSize: 11,
    fontWeight: '800',
    color: Colors.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  fieldLabelDrop: { color: DROP_RED },
  fieldDivider: {
    height: 1,
    backgroundColor: 'rgba(26,29,38,0.08)',
    marginLeft: 30,
    marginVertical: 4,
  },
  dotGreen: {
    width: 14,
    height: 14,
    borderRadius: 7,
    backgroundColor: BOOK_GREEN,
  },
  pinRed: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: DROP_RED,
    alignItems: 'center',
    justifyContent: 'center',
  },
  locBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#F0FDF4',
  },
  input: {
    paddingVertical: Platform.OS === 'web' ? 4 : 2,
    color: Colors.onSurface,
    fontSize: 16,
    fontWeight: '700',
    minHeight: 28,
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : null),
  },
  inputDrop: {
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  swapBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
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
    backgroundColor: Colors.primary,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    marginBottom: 8,
    marginTop: 6,
    maxWidth: '94%',
  },
  gpsWaitText: { color: '#fff', fontWeight: '700', fontSize: 11, flexShrink: 1 },
  gpsWaitCta: {
    color: '#fff',
    fontWeight: '800',
    fontSize: 11,
    textDecorationLine: 'underline',
  },
  mapHint: {
    alignSelf: 'center',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(255,255,255,0.94)',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
    marginTop: 6,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  mapHintText: { color: Colors.onSurface, fontWeight: '700', fontSize: 11 },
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
  gpsBtnNeed: {
    backgroundColor: Colors.primary,
    borderColor: Colors.primaryDeep,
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
    backgroundColor: '#fff',
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingHorizontal: 16,
    paddingTop: 10,
    zIndex: 8,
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
  sheetTitle: { fontSize: 15, fontWeight: '800', color: Colors.onSurface },
  sheetSub: { fontSize: 12, fontWeight: '600', color: Colors.muted, marginTop: 2 },
  listSection: {
    fontSize: 12,
    fontWeight: '800',
    color: Colors.muted,
    marginBottom: 6,
    marginTop: 4,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  seeAll: { fontSize: 13, fontWeight: '700', color: BOOK_GREEN },
  liveChip: {
    minWidth: 40,
    paddingHorizontal: 8,
    height: 28,
    borderRadius: 999,
    backgroundColor: '#16A34A',
    alignItems: 'center',
    justifyContent: 'center',
  },
  liveChipText: { color: '#fff', fontWeight: '800', fontSize: 10, letterSpacing: 0.4 },
  tripSummary: {
    backgroundColor: '#FFFFFF',
    borderRadius: 16,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 8,
  },
  tripLine: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  tripDot: { width: 10, height: 10, borderRadius: 5 },
  tripConnector: {
    width: 2,
    height: 12,
    marginLeft: 4,
    backgroundColor: '#CBD5E1',
    borderRadius: 1,
  },
  tripLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: Colors.muted,
    textTransform: 'uppercase',
    letterSpacing: 0.3,
  },
  tripValue: { fontSize: 14, fontWeight: '700', color: Colors.onSurface },
  motoFareBlock: { marginTop: 8, gap: 6 },
  motoFareRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: Colors.primary,
    backgroundColor: '#F8FBFF',
  },
  motoFareLeft: { flexDirection: 'row', alignItems: 'center', gap: 10, flex: 1, paddingRight: 8 },
  motoFareTitle: { fontSize: 14, fontWeight: '800', color: Colors.onSurface },
  motoFareMeta: { fontSize: 12, fontWeight: '600', color: Colors.muted, marginTop: 2 },
  motoFarePrice: { fontSize: 17, fontWeight: '800', color: Colors.onSurface },
  motoFareHint: { fontSize: 11, fontWeight: '600', color: Colors.muted, lineHeight: 15, paddingHorizontal: 2 },
  fareBig: {
    marginTop: 4,
    fontSize: 20,
    fontWeight: '800',
    color: Colors.onSurface,
  },
  fareParen: { fontSize: 12, fontWeight: '600', color: Colors.muted },
  mapStatRow: {
    position: 'absolute',
    left: 12,
    right: 12,
    bottom: 18,
    flexDirection: 'row',
    justifyContent: 'space-between',
    zIndex: 6,
    pointerEvents: 'none',
  },
  mapStatChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: 'rgba(15,23,42,0.88)',
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 12,
    minWidth: 92,
  },
  mapStatText: { color: '#fff', fontWeight: '800', fontSize: 14 },
  fareChip: {
    backgroundColor: '#EFF6FF',
    borderRadius: 14,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: 'rgba(37,99,235,0.18)',
  },
  fareChipLabel: { fontSize: 11, fontWeight: '700', color: Colors.muted },
  fareChipVal: { fontSize: 20, fontWeight: '800', color: Colors.onSurface, marginTop: 2 },
  fareChipMeta: { fontSize: 12, color: Colors.muted, marginTop: 2, fontWeight: '600' },
  emptyRiders: { color: Colors.muted, fontSize: 13, lineHeight: 19, marginTop: 4 },
  sheetFooter: {
    paddingTop: 8,
  },
  primaryBtn: {
    backgroundColor: Colors.primary,
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: { color: '#fff', fontWeight: '800', fontSize: 15, letterSpacing: 0.3 },
});
