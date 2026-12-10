import React, { useEffect, useState, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ActivityIndicator,
  FlatList,
  Alert,
} from 'react-native';
import MapView, { Marker } from '../components/MapView';
import PoiLayer from '../components/PoiLayer';
import PlaceDetailsCard from '../components/PlaceDetailsCard';
import useNearbyPlaces from '../hooks/useNearbyPlaces';
import { FontAwesome5 } from '@expo/vector-icons';
import { getPhoneGps, watchPhoneGps, coordFromMapEvent, regionFromCoords } from '../utils/gps';
import { minutesFromSeconds } from '../utils/eta';
import { riderApi } from '../services/api';
import { getSocket } from '../services/socket';
import { KIGALI_CENTER, STREET_DELTA, MapColors } from '../constants/theme';
import { useWebLayout } from '../hooks/useWebLayout';
import AppHeader from '../components/AppHeader';
import { Colors } from '../constants/brand';
import { useLanguage } from '../context/LanguageContext';
import { reverseGeocodeDetails } from '../utils/places';
import LocationChip from '../components/LocationChip';

export default function HomeMapScreen({ navigation }) {
  const { t } = useLanguage();
  const { isDesktop } = useWebLayout();
  const mapRef = useRef(null);
  const locationRef = useRef(null);
  const filterRef = useRef(null);
  const [location, setLocation] = useState(null);
  const [riders, setRiders] = useState([]);
  const [nearbyHint, setNearbyHint] = useState('');
  const [filter, setFilter] = useState(null);
  const [loading, setLoading] = useState(true);
  const [gpsReady, setGpsReady] = useState(false);
  const [chosen, setChosen] = useState(null);
  const [placeCard, setPlaceCard] = useState(null);
  const skipMapPress = useRef(false);
  const [herePlace, setHerePlace] = useState(null);
  const [mapPoi, setMapPoi] = useState(null);
  const nearby = useNearbyPlaces(location);

  const MOTO_FILTERS = [
    { key: null, label: t('motoAll') },
    { key: 'fuel', label: t('motoFuel') },
    { key: 'electric', label: t('motoElectric') },
    { key: 'new', label: t('motoNew') },
  ];

  useEffect(() => {
    locationRef.current = location;
  }, [location]);

  useEffect(() => {
    filterRef.current = filter;
  }, [filter]);

  useEffect(() => {
    let watch = null;
    let cancelled = false;
    (async () => {
      const first = await getPhoneGps();
      if (cancelled) return;
      if (!first.ok || !first.coords) {
        Alert.alert(t('allowGpsTitle'), t('locationPermissionMap'));
        setLoading(false);
        return;
      }
      setLocation(first.coords);
      locationRef.current = first.coords;
      setGpsReady(true);
      reverseGeocodeDetails(first.coords.latitude, first.coords.longitude).then((place) => {
        if (!cancelled && place) setHerePlace(place);
      });
      if (mapRef.current?.animateToRegion) {
        mapRef.current.animateToRegion({
          ...first.coords,
          latitudeDelta: STREET_DELTA,
          longitudeDelta: STREET_DELTA,
        });
      }
      await loadRiders(first.coords.latitude, first.coords.longitude, filter);
      if (cancelled) return;
      setLoading(false);
      watch = await watchPhoneGps((coords) => {
        setLocation(coords);
        locationRef.current = coords;
      });
      if (cancelled) watch?.remove();
    })();
    return () => {
      cancelled = true;
      watch?.remove();
    };
  }, []);

  useEffect(() => {
    if (location) {
      loadRiders(location.latitude, location.longitude, filter);
    }
  }, [filter]);

  useEffect(() => {
    const socket = getSocket();
    const joinNearby = () => {
      socket.emit('join:nearby');
    };
    joinNearby();
    const onLoc = (p) => {
      if (!p?.rider_id || p.lat == null || p.lng == null) return;
      if (p.is_online === false) {
        setRiders((prev) => prev.filter((r) => String(r.rider_id) !== String(p.rider_id)));
        return;
      }
      setRiders((prev) => {
        const idx = prev.findIndex((r) => String(r.rider_id) === String(p.rider_id));
        const onTrip = !!(p.on_trip || p.duty_status === 'on_trip');
        if (idx < 0) {
          return [
            ...prev,
            {
              rider_id: p.rider_id,
              current_lat: p.lat,
              current_lng: p.lng,
              full_name: p.full_name || p.name,
              on_trip: onTrip,
              bookable: !onTrip,
              duty_status: onTrip ? 'on_trip' : 'available',
              is_online: true,
            },
          ];
        }
        const next = [...prev];
        next[idx] = { ...next[idx], current_lat: p.lat, current_lng: p.lng, is_online: true };
        return next;
      });
    };
    const refreshNearby = () => {
      const loc = locationRef.current;
      if (loc) loadRiders(loc.latitude, loc.longitude, filterRef.current);
    };
    const onStatus = (p) => {
      if (!p?.rider_id) return;
      if (!p.is_online) {
        setRiders((prev) => prev.filter((r) => String(r.rider_id) !== String(p.rider_id)));
        return;
      }
      refreshNearby();
    };
    const onConnect = () => {
      joinNearby();
      refreshNearby();
    };
    socket.on('rider:location', onLoc);
    socket.on('rider:status', onStatus);
    socket.on('connect', onConnect);
    const interval = setInterval(refreshNearby, 8000);
    return () => {
      socket.emit('leave:nearby');
      socket.off('rider:location', onLoc);
      socket.off('rider:status', onStatus);
      socket.off('connect', onConnect);
      clearInterval(interval);
    };
  }, []);

  const loadRiders = async (lat, lng, motoType) => {
    try {
      const { data } = await riderApi.nearby(lat, lng, motoType, 250);
      const payload = data.data || {};
      setRiders(payload.riders || []);
      setNearbyHint(
        payload.message ||
          (payload.online_matchable > 0 && !(payload.riders || []).length
            ? t('motorsOnlineFar')
            : '')
      );
    } catch (err) {
      if (typeof __DEV__ !== 'undefined' && __DEV__) {
        console.log('nearby error', err?.message);
      }
      setNearbyHint(t('connectionFailed') || t('tryAgainWiden') || '');
    }
  };

  const openPlace = async (coords, extra = {}) => {
    if (!coords) return;
    setChosen(coords);
    const details = extra.place || (await reverseGeocodeDetails(coords.latitude, coords.longitude));
    setPlaceCard({
      kind: extra.kind || 'drop',
      name: extra.name || details?.name || t('selectedOnMap'),
      street: extra.street || details?.street,
      cell: extra.cell || details?.cell,
      sector: extra.sector || details?.sector,
      district: extra.district || details?.district,
      summary: extra.summary || details?.summary,
      latitude: coords.latitude,
      longitude: coords.longitude,
      color: extra.color || MapColors.dropoff,
      icon: extra.icon || 'map-marker-alt',
    });
  };

  const onMapPress = (e) => {
    if (skipMapPress.current) return;
    const c = coordFromMapEvent(e);
    openPlace(c, { name: e?.nativeEvent?.name });
  };

  return (
    <View style={styles.container}>
      <AppHeader navigation={navigation} title={t('findMotors')} />
      <MapView
        ref={mapRef}
        style={styles.mapFill}
        initialRegion={
          location
            ? { ...location, latitudeDelta: STREET_DELTA, longitudeDelta: STREET_DELTA }
            : KIGALI_CENTER
        }
        onPress={onMapPress}
        onLongPress={onMapPress}
        onPoiClick={onMapPress}
        showsUserLocation={gpsReady}
        showsMyLocationButton={false}
        followsUserLocation={gpsReady && !chosen}
      >
        {riders
          .filter(
            (r) =>
              r.current_lat != null &&
              r.current_lng != null &&
              Number.isFinite(Number(r.current_lat)) &&
              Number.isFinite(Number(r.current_lng))
          )
          .slice(0, 24)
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
                    : `${t('riderOnlineFree') || 'Online'} · ${r.plate_number || ''}`
                }
                pinColor={busy ? '#D97706' : '#16A34A'}
                kind="rider"
                label={busy ? '…' : '▶'}
                tracksViewChanges={false}
              />
            );
          })}
        <PoiLayer places={nearby} onSelect={setMapPoi} />
        {chosen ? (
          <Marker
            coordinate={chosen}
            title={t('selectedOnMap')}
            pinColor={MapColors.dropoff}
          />
        ) : null}
      </MapView>

      {gpsReady ? (
        <TouchableOpacity
          style={[styles.gpsBtn, isDesktop && styles.gpsBtnDesktop]}
          onPress={() => {
            const region = regionFromCoords(locationRef.current, STREET_DELTA);
            if (region && mapRef.current?.animateToRegion) {
              mapRef.current.animateToRegion(region);
            }
          }}
        >
          <FontAwesome5 name="location-arrow" size={16} color={Colors.primary} />
        </TouchableOpacity>
      ) : (
        <View style={styles.gpsWait}>
          <ActivityIndicator color={Colors.primary} />
          <Text style={styles.gpsWaitText}>{t('waitingGps')}</Text>
        </View>
      )}

      {mapPoi ? (
        <View style={[styles.chosenBar, isDesktop && styles.chosenBarDesktop]}>
          <PlaceDetailsCard
            place={mapPoi}
            t={t}
            onClose={() => setMapPoi(null)}
            onGo={() => {
              setChosen({
                latitude: Number(mapPoi.latitude),
                longitude: Number(mapPoi.longitude),
              });
              setPlaceCard(mapPoi);
              setMapPoi(null);
            }}
          />
        </View>
      ) : placeCard || herePlace ? (
        <View style={[styles.chosenBar, isDesktop && styles.chosenBarDesktop]}>
          <LocationChip
            place={placeCard || herePlace}
            onClose={
              placeCard
                ? () => {
                    setPlaceCard(null);
                    setChosen(null);
                  }
                : undefined
            }
          />
        </View>
      ) : null}

      <View style={[styles.filterRow, isDesktop && styles.filterRowDesktop]}>
        {MOTO_FILTERS.map((f) => (
          <TouchableOpacity
            key={String(f.key)}
            style={[styles.chip, filter === f.key && styles.chipActive]}
            onPress={() => setFilter(f.key)}
          >
            <Text style={[styles.chipText, filter === f.key && styles.chipTextActive]}>
              {f.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={[styles.sheet, isDesktop && styles.sheetDesktop]}>
        {loading ? (
          <ActivityIndicator color={Colors.primary} />
        ) : (
          <>
            <Text style={[styles.sheetTitle, isDesktop && styles.sheetTitleDesktop]}>
              {riders.length
                ? `${riders.filter((r) => !r.on_trip).length} ${t('riderOnlineFree') || 'online'} · ${riders.filter((r) => r.on_trip).length} ${t('riderOnTrip') || 'on trip'}`
                : t('noMotors')}
            </Text>
            {!riders.length && !!nearbyHint ? (
              <Text style={styles.nearbyHint}>{nearbyHint}</Text>
            ) : null}
            <FlatList
              data={riders}
              keyExtractor={(item) => String(item.rider_id)}
              horizontal={!isDesktop}
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={isDesktop ? styles.listDesktop : undefined}
              renderItem={({ item, index }) => {
                const busy = !!item.on_trip || item.duty_status === 'on_trip';
                const freeBefore = riders
                  .slice(0, index)
                  .filter((r) => !r.on_trip && r.duty_status !== 'on_trip').length;
                return (
                  <TouchableOpacity
                    style={[
                      styles.riderCard,
                      !busy && freeBefore === 0 && styles.riderCardFirst,
                      busy && styles.riderCardBusy,
                      isDesktop && styles.riderCardDesktop,
                    ]}
                    onPress={() => {
                      if (busy) return;
                      navigation.navigate('BookRide', {
                        preselectedRider: item,
                        pickup: location,
                      });
                    }}
                    activeOpacity={busy ? 1 : 0.88}
                  >
                    <Text style={[styles.badge, busy && styles.badgeBusy]}>
                      {busy
                        ? t('riderOnTrip') || 'On trip'
                        : freeBefore === 0
                          ? t('arrivesFirst')
                          : t('riderOnlineFree') || 'Online'}
                    </Text>
                    <Text style={styles.riderName}>{item.full_name}</Text>
                    <Text style={styles.riderMeta}>
                      {[item.moto_type, item.plate_number, item.color, item.brand]
                        .filter(Boolean)
                        .join(' · ')}
                    </Text>
                    {!busy ? (
                      <Text style={styles.riderEta}>
                        {t('riderMinutesAway', { n: minutesFromSeconds(item.etaSeconds) })}
                      </Text>
                    ) : (
                      <Text style={styles.riderBusyMeta}>
                        {t('riderBusyHint') || 'Busy with a passenger'}
                      </Text>
                    )}
                    <Text style={styles.riderDist}>
                      {item.distanceKm} km · ★ {item.rating_avg}
                    </Text>
                  </TouchableOpacity>
                );
              }}
              ListEmptyComponent={<Text style={styles.empty}>{t('tryAgainWiden')}</Text>}
            />
            <View style={styles.actions}>
              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={() =>
                  navigation.navigate('BookRide', { pickup: location, drop: chosen || undefined })
                }
              >
                <Text style={styles.primaryBtnText}>{t('bookRide')}</Text>
              </TouchableOpacity>
            </View>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#D6E4F5' },
  containerDesktop: { flexDirection: 'row' },
  mapPane: { ...StyleSheet.absoluteFillObject, backgroundColor: '#D6E4F5' },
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
  filterRow: {
    position: 'absolute',
    top: 108,
    left: 20,
    right: 20,
    flexDirection: 'row',
    gap: 8,
    zIndex: 5,
    flexWrap: 'wrap',
  },
  filterRowDesktop: {
    top: 88,
    right: 420,
    maxWidth: 520,
  },
  gpsBtn: {
    position: 'absolute',
    right: 16,
    bottom: '52%',
    width: 44,
    height: 44,
    borderRadius: 22,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    zIndex: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  gpsBtnDesktop: { bottom: 28, right: 420 },
  chosenBar: {
    position: 'absolute',
    left: 16,
    right: 16,
    bottom: '44%',
    zIndex: 7,
    alignItems: 'center',
  },
  chosenBarDesktop: { bottom: 28, right: 420, left: 20 },
  sheet: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    backgroundColor: Colors.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 20,
    paddingBottom: 32,
    maxHeight: '42%',
    borderTopWidth: 1,
    borderColor: Colors.border,
  },
  sheetDesktop: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 'auto',
    width: 400,
    maxWidth: '42%',
    maxHeight: '100%',
    height: '100%',
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
    borderLeftWidth: 1,
    borderLeftColor: Colors.border,
    paddingTop: 88,
    paddingBottom: 24,
  },
  sheetTitleDesktop: { fontSize: 22, marginBottom: 14 },
  listDesktop: { flexDirection: 'column', paddingBottom: 16, flexGrow: 1 },
  riderCardDesktop: {
    width: '100%',
    marginRight: 0,
    marginBottom: 10,
  },
  gpsWait: {
    position: 'absolute',
    top: 156,
    alignSelf: 'center',
    flexDirection: 'row',
    gap: 8,
    backgroundColor: Colors.surface,
    borderRadius: 999,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    zIndex: 6,
    alignItems: 'center',
  },
  gpsWaitText: { fontWeight: '700', color: Colors.onSurface, fontSize: 12 },
  chosenTitle: { fontWeight: '800', color: Colors.onSurface, marginBottom: 8, fontSize: 13 },
  chosenRow: { flexDirection: 'row', gap: 8 },
  chosenBtn: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.primary,
    paddingVertical: 10,
    alignItems: 'center',
  },
  chosenBtnDrop: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chosenBtnText: { fontWeight: '800', color: Colors.primary, fontSize: 12 },
  chip: {
    backgroundColor: Colors.surface,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 16,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  chipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  chipText: { fontWeight: '600', color: Colors.onSurface, fontSize: 12 },
  chipTextActive: { color: '#fff' },
  sheetTitle: {
    fontSize: 18,
    fontWeight: '600',
    color: Colors.onSurface,
    marginBottom: 12,
  },
  nearbyHint: {
    color: Colors.muted,
    fontSize: 13,
    lineHeight: 18,
    marginBottom: 10,
    marginTop: -4,
  },
  riderCardBusy: {
    borderColor: 'rgba(217,119,6,0.45)',
    backgroundColor: '#FFFBEB',
    opacity: 0.95,
  },
  badgeBusy: { backgroundColor: '#FDE68A', color: '#92400E' },
  riderBusyMeta: { color: '#D97706', fontSize: 12, fontWeight: '700', marginTop: 4 },
  riderCard: {
    width: 160,
    backgroundColor: Colors.background,
    borderRadius: 16,
    padding: 14,
    marginRight: 12,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  riderCardFirst: { borderColor: Colors.primary, borderWidth: 2 },
  badge: {
    fontSize: 10,
    fontWeight: '700',
    color: Colors.primary,
    marginBottom: 4,
    textTransform: 'uppercase',
  },
  riderName: { fontWeight: '700', color: Colors.onSurface, fontSize: 15 },
  riderMeta: { color: Colors.muted, fontSize: 12, marginTop: 4, textTransform: 'capitalize' },
  riderEta: { color: Colors.secondary, fontWeight: '700', marginTop: 8, fontSize: 14 },
  riderDist: { color: Colors.muted, fontSize: 12, marginTop: 4 },
  empty: { color: Colors.muted, paddingVertical: 12 },
  actions: { marginTop: 16, gap: 10 },
  primaryBtn: {
    backgroundColor: Colors.primary,
    height: 52,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  primaryBtnText: { color: '#fff', fontWeight: '700', fontSize: 16 },
  secondaryBtn: {
    borderWidth: 2,
    borderColor: Colors.secondary,
    height: 48,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  secondaryBtnText: { color: Colors.secondary, fontWeight: '700' },
});
