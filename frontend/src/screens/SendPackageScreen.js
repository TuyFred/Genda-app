import React, { useCallback, useEffect, useRef, useState } from 'react';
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
import { FontAwesome5 } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { deliveryApi } from '../services/api';
import NearbyRiderCard from '../components/NearbyRiderCard';
import RiderPreviewPanel from '../components/RiderPreviewPanel';
import { Colors } from '../constants/brand';
import { RWANDA_OVERVIEW, STREET_DELTA } from '../constants/theme';
import { useWebLayout } from '../hooks/useWebLayout';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { autocompletePlaces, resolvePlace, reverseGeocodeCoords } from '../utils/places';
import { getPhoneGps, regionFromCoords } from '../utils/gps';
import { localizedError } from '../utils/errors';
import { normalizeE164, isValidPhone } from '../utils/phone';
import PhoneInputField from '../components/PhoneInputField';

const GREEN = '#16A34A';
const DROP_RED = '#EF4444';

export default function SendPackageScreen({ navigation }) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const insets = useSafeAreaInsets();
  const { height: winH } = useWindowDimensions();
  const { isDesktop } = useWebLayout();
  const mapRef = useRef(null);
  const suggestTimer = useRef(null);

  const [pickupAddress, setPickupAddress] = useState('');
  const [dropAddress, setDropAddress] = useState('');
  const [pickup, setPickup] = useState(null);
  const [drop, setDrop] = useState(null);
  const [picking, setPicking] = useState('pickup');
  const [suggestions, setSuggestions] = useState([]);
  const [suggestFor, setSuggestFor] = useState(null);
  const [recipientName, setRecipientName] = useState('');
  const [recipientPhone, setRecipientPhone] = useState('');
  const [packageDesc, setPackageDesc] = useState('');
  const [weightKg, setWeightKg] = useState('1');
  const [fare, setFare] = useState(null);
  const [distanceKm, setDistanceKm] = useState(null);
  const [routeCoords, setRouteCoords] = useState([]);
  const [liveRiders, setLiveRiders] = useState([]);
  const [previewRider, setPreviewRider] = useState(null);
  const [estimating, setEstimating] = useState(false);
  const [booking, setBooking] = useState(false);
  const [detecting, setDetecting] = useState(false);

  useEffect(() => {
    detectPickup();
  }, []);

  const detectPickup = async () => {
    setDetecting(true);
    try {
      const gps = await getPhoneGps();
      if (!gps.ok) return;
      const coords = gps.coords;
      setPickup(coords);
      const label = await reverseGeocodeCoords(coords.latitude, coords.longitude);
      setPickupAddress(label || t('myLocation'));
      if (mapRef.current?.animateToRegion) {
        mapRef.current.animateToRegion({
          ...coords,
          latitudeDelta: STREET_DELTA,
          longitudeDelta: STREET_DELTA,
        });
      }
    } finally {
      setDetecting(false);
    }
  };

  const onTypePlace = (which, text) => {
    if (which === 'pickup') setPickupAddress(text);
    else setDropAddress(text);
    setSuggestFor(which);
    setPicking(which);
    if (suggestTimer.current) clearTimeout(suggestTimer.current);
    suggestTimer.current = setTimeout(async () => {
      if (!text || text.trim().length < 2) {
        setSuggestions([]);
        return;
      }
      const bias = which === 'pickup' ? pickup : drop || pickup;
      const list = await autocompletePlaces(text, bias);
      setSuggestions(list || []);
    }, 180);
  };

  const chooseSuggestion = async (place) => {
    Keyboard.dismiss();
    const resolved = await resolvePlace(place);
    if (!resolved) return;
    const coords = { latitude: resolved.latitude, longitude: resolved.longitude };
    const label = resolved.label || resolved.name;
    if (suggestFor === 'pickup') {
      setPickup(coords);
      setPickupAddress(label);
      setPicking('drop');
    } else {
      setDrop(coords);
      setDropAddress(label);
    }
    setSuggestions([]);
    setSuggestFor(null);
    if (mapRef.current?.animateToRegion) {
      mapRef.current.animateToRegion({
        ...coords,
        latitudeDelta: STREET_DELTA,
        longitudeDelta: STREET_DELTA,
      });
    }
  };

  const runEstimate = useCallback(async () => {
    if (!pickup || !drop) return;
    setEstimating(true);
    try {
      const { data } = await deliveryApi.estimate({
        pickup_lat: pickup.latitude,
        pickup_lng: pickup.longitude,
        dropoff_lat: drop.latitude,
        dropoff_lng: drop.longitude,
        package_weight_kg: Number(weightKg) || 1,
      });
      const price = data.data?.price;
      setFare(price?.estimatedPrice ?? null);
      setDistanceKm(price?.distanceKm ?? null);
      setLiveRiders(data.data?.nearby_riders || []);
      const route = data.data?.route_coordinates || [];
      setRouteCoords(Array.isArray(route) ? route : []);
      if (route?.length > 1 && mapRef.current?.fitToCoordinates) {
        mapRef.current.fitToCoordinates(route, {
          edgePadding: { top: 120, right: 40, bottom: 280, left: 40 },
          animated: true,
        });
      }
    } catch (err) {
      Alert.alert(t('error'), localizedError(t, err?.response?.data?.message || err.message));
    } finally {
      setEstimating(false);
    }
  }, [pickup, drop, weightKg, t]);

  useEffect(() => {
    if (pickup && drop) runEstimate();
  }, [pickup?.latitude, pickup?.longitude, drop?.latitude, drop?.longitude, weightKg]);

  const onBook = async (rider) => {
    const chosen = rider || previewRider;
    if (!pickup || !drop) {
      Alert.alert(t('checkFields'), t('packageNeedAddresses'));
      return;
    }
    if (!recipientName.trim()) {
      Alert.alert(t('checkFields'), t('missingRecipient'));
      return;
    }
    const phone = normalizeE164(recipientPhone);
    if (!isValidPhone(phone)) {
      Alert.alert(t('checkFields'), t('missingRecipient'));
      return;
    }
    if (!chosen?.rider_id) {
      Alert.alert(t('book'), t('selectRiderFirst'));
      return;
    }
    setBooking(true);
    try {
      const { data } = await deliveryApi.create({
        pickup_lat: pickup.latitude,
        pickup_lng: pickup.longitude,
        dropoff_lat: drop.latitude,
        dropoff_lng: drop.longitude,
        pickup_address: pickupAddress || t('myLocation'),
        dropoff_address: dropAddress,
        recipient_name: recipientName.trim(),
        recipient_phone: phone,
        package_description: packageDesc.trim() || t('packageDefaultDesc'),
        package_weight_kg: Number(weightKg) || 1,
        payment_method: 'cash',
        rider_id: chosen.rider_id,
      });
      const d = data.data?.delivery;
      Alert.alert(
        t('deliveryCreated'),
        `${t('estimatedFare')}: ${d?.estimated_price ?? fare} RWF\n${t('codeLabel')}: ${d?.confirmation_code || '—'}\n${t('waitingForRiderResponse')}`
      );
      navigation.goBack();
    } catch (err) {
      Alert.alert(t('error'), localizedError(t, err?.response?.data?.message || err.message));
    } finally {
      setBooking(false);
    }
  };

  if (user?.role === 'rider') {
    return (
      <View style={[styles.root, { padding: 24, paddingTop: insets.top + 24 }]}>
        <Text style={styles.title}>{t('sendPackage')}</Text>
        <Text style={styles.sub}>{t('ridersOnlyDocs')}</Text>
        <TouchableOpacity style={styles.primaryBtn} onPress={() => navigation.navigate('Main', { screen: 'Duty' })}>
          <Text style={styles.primaryBtnText}>{t('goOnDuty')}</Text>
        </TouchableOpacity>
      </View>
    );
  }

  const searching = suggestions.length > 0;
  const sheetH = isDesktop
    ? undefined
    : Math.max(previewRider ? 400 : 320, Math.round(winH * (previewRider ? 0.52 : 0.42)));
  const mapRegion = pickup
    ? { ...pickup, latitudeDelta: STREET_DELTA, longitudeDelta: STREET_DELTA }
    : RWANDA_OVERVIEW;

  return (
    <View style={[styles.root, isDesktop && styles.rootDesktop]}>
      <View style={[styles.mapPane, isDesktop && styles.mapPaneDesktop]}>
        <MapView ref={mapRef} style={StyleSheet.absoluteFill} initialRegion={mapRegion} showsUserLocation>
          {pickup ? (
            <Marker coordinate={pickup} title={t('pickup')} pinColor={GREEN} kind="pickup" label="A" />
          ) : null}
          {drop ? (
            <Marker coordinate={drop} title={t('destination')} pinColor={DROP_RED} kind="drop" label="B" />
          ) : null}
          {routeCoords.length > 1 ? (
            <>
              <Polyline coordinates={routeCoords} strokeColor="#fff" strokeWidth={8} />
              <Polyline coordinates={routeCoords} strokeColor={GREEN} strokeWidth={5} />
            </>
          ) : null}
          {liveRiders
            .filter((r) => Number.isFinite(Number(r.current_lat)) && Number.isFinite(Number(r.current_lng)))
            .slice(0, 12)
            .map((r) => (
              <Marker
                key={r.rider_id}
                coordinate={{ latitude: Number(r.current_lat), longitude: Number(r.current_lng) }}
                title={r.full_name}
                pinColor={GREEN}
                kind="rider"
                label="▶"
                onPress={() => setPreviewRider(r)}
              />
            ))}
        </MapView>

        {!isDesktop ? (
          <View style={[styles.topChrome, { top: insets.top + 8 }]}>
            <TouchableOpacity style={styles.backChip} onPress={() => navigation.goBack()}>
              <FontAwesome5 name="arrow-left" size={13} color={Colors.onSurface} />
            </TouchableOpacity>
            <View style={styles.searchCard}>
              <Text style={styles.searchEyebrow}>{t('sendPackage')}</Text>
              <View style={[styles.field, picking === 'pickup' && styles.fieldActive]}>
                <View style={styles.dotGreen} />
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>{t('fromLabel')}</Text>
                  <TextInput
                    style={styles.input}
                    value={pickupAddress}
                    onChangeText={(v) => onTypePlace('pickup', v)}
                    onFocus={() => {
                      setSuggestFor('pickup');
                      setPicking('pickup');
                    }}
                    placeholder={t('pickupAddress')}
                    placeholderTextColor={Colors.muted}
                  />
                </View>
                <TouchableOpacity onPress={detectPickup} disabled={detecting}>
                  {detecting ? (
                    <ActivityIndicator color={GREEN} />
                  ) : (
                    <FontAwesome5 name="location-arrow" size={13} color={GREEN} />
                  )}
                </TouchableOpacity>
              </View>
              <View style={styles.fieldDivider} />
              <View style={[styles.field, picking === 'drop' && styles.fieldActive]}>
                <View style={styles.pinRed}>
                  <FontAwesome5 name="map-marker-alt" size={10} color="#fff" />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.fieldLabel}>{t('toLabel')}</Text>
                  <TextInput
                    style={styles.input}
                    value={dropAddress}
                    onChangeText={(v) => onTypePlace('drop', v)}
                    onFocus={() => {
                      setSuggestFor('drop');
                      setPicking('drop');
                    }}
                    placeholder={t('dropoffAddress')}
                    placeholderTextColor={Colors.muted}
                  />
                </View>
              </View>
              {searching ? (
                <View style={styles.suggestWrap}>
                  {suggestions.map((item, idx) => (
                    <TouchableOpacity
                      key={item.place_id || `${item.name}-${idx}`}
                      style={styles.suggestItem}
                      onPress={() => chooseSuggestion(item)}
                    >
                      <Text style={styles.suggestName} numberOfLines={1}>
                        {item.name}
                      </Text>
                      <Text style={styles.suggestMeta} numberOfLines={1}>
                        {item.description || item.sector || ''}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              ) : null}
            </View>
          </View>
        ) : null}

        <TouchableOpacity
          style={[styles.gpsBtn, !isDesktop && { bottom: (sheetH || 320) + 14 }]}
          onPress={() => {
            detectPickup();
            const region = regionFromCoords(pickup, STREET_DELTA);
            if (region && mapRef.current?.animateToRegion) mapRef.current.animateToRegion(region);
          }}
        >
          <FontAwesome5 name="crosshairs" size={16} color={GREEN} />
        </TouchableOpacity>
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={[
          styles.sheet,
          isDesktop && styles.sheetDesktop,
          !isDesktop && { height: sheetH, paddingBottom: Math.max(insets.bottom, 12) },
        ]}
      >
        {!isDesktop ? <View style={styles.handle} /> : null}
        {isDesktop ? (
          <>
            <Text style={styles.title}>{t('sendPackage')}</Text>
            <Text style={styles.sub}>{t('sendPkgSub')}</Text>
            <View style={styles.searchCard}>
              <View style={styles.field}>
                <View style={styles.dotGreen} />
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  value={pickupAddress}
                  onChangeText={(v) => onTypePlace('pickup', v)}
                  placeholder={t('pickupAddress')}
                  placeholderTextColor={Colors.muted}
                />
              </View>
              <View style={styles.fieldDivider} />
              <View style={styles.field}>
                <View style={styles.pinRed}>
                  <FontAwesome5 name="map-marker-alt" size={10} color="#fff" />
                </View>
                <TextInput
                  style={[styles.input, { flex: 1 }]}
                  value={dropAddress}
                  onChangeText={(v) => onTypePlace('drop', v)}
                  placeholder={t('dropoffAddress')}
                  placeholderTextColor={Colors.muted}
                />
              </View>
            </View>
          </>
        ) : null}

        <ScrollView
          style={styles.sheetScroll}
          contentContainerStyle={{ paddingBottom: 8 }}
          keyboardShouldPersistTaps="always"
          showsVerticalScrollIndicator={false}
        >
          {previewRider ? (
            <RiderPreviewPanel
              rider={previewRider}
              fare={fare}
              t={t}
              loading={booking}
              onClose={() => setPreviewRider(null)}
              onRequest={() => onBook(previewRider)}
            />
          ) : (
            <>
              <View style={styles.infoCard}>
                <Text style={styles.infoTitle}>{t('packageDetails')}</Text>
                <Text style={styles.label}>{t('recipientName')}</Text>
                <TextInput
                  style={styles.formInput}
                  value={recipientName}
                  onChangeText={setRecipientName}
                  placeholder={t('recipientName')}
                  placeholderTextColor={Colors.muted}
                />
                <PhoneInputField
                  label={t('recipientPhone')}
                  value={recipientPhone}
                  onChangeE164={setRecipientPhone}
                  t={t}
                />
                <Text style={styles.label}>{t('packageDescription')}</Text>
                <TextInput
                  style={styles.formInput}
                  value={packageDesc}
                  onChangeText={setPackageDesc}
                  placeholder={t('packageDescPlaceholder')}
                  placeholderTextColor={Colors.muted}
                />
                <Text style={styles.label}>{t('packageWeight')}</Text>
                <TextInput
                  style={styles.formInput}
                  value={weightKg}
                  onChangeText={setWeightKg}
                  keyboardType="decimal-pad"
                  placeholder="1"
                  placeholderTextColor={Colors.muted}
                />
              </View>

              {fare != null ? (
                <View style={styles.fareChip}>
                  <Text style={styles.fareChipLabel}>{t('estimatedFare')}</Text>
                  <Text style={styles.fareChipVal}>{Number(fare).toLocaleString()} RWF</Text>
                  <Text style={styles.fareChipMeta}>
                    {distanceKm != null ? `${distanceKm} km · ` : ''}
                    {t('paymentCash')}
                  </Text>
                </View>
              ) : null}

              <View style={styles.sheetHead}>
                <Text style={styles.sheetTitle}>{t('nearbyRidersTitle')}</Text>
                {estimating ? <ActivityIndicator color={GREEN} /> : null}
              </View>
              <Text style={styles.nearbyHint}>{t('packageNearbyHint')}</Text>

              {liveRiders.length > 0 ? (
                liveRiders.slice(0, 8).map((r) => (
                  <NearbyRiderCard
                    key={r.rider_id}
                    rider={r}
                    t={t}
                    fare={fare}
                    onPress={setPreviewRider}
                  />
                ))
              ) : pickup && drop && !estimating ? (
                <Text style={styles.empty}>{t('noRidersNearby')}</Text>
              ) : (
                <Text style={styles.empty}>{t('packageFillAddressesFirst')}</Text>
              )}
            </>
          )}
        </ScrollView>

        {!previewRider ? (
          <View style={styles.sheetFooter}>
            {!fare ? (
              <TouchableOpacity
                style={styles.primaryBtn}
                onPress={runEstimate}
                disabled={!pickup || !drop || estimating}
              >
                {estimating ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.primaryBtnText}>{t('calculatePrice')}</Text>
                )}
              </TouchableOpacity>
            ) : (
              <TouchableOpacity
                style={[styles.primaryBtn, !liveRiders.length && { opacity: 0.55 }]}
                onPress={() => {
                  if (liveRiders[0]) setPreviewRider(liveRiders[0]);
                  else Alert.alert(t('book'), t('noRidersNearby'));
                }}
                disabled={!liveRiders.length}
              >
                <Text style={styles.primaryBtnText}>{t('selectRiderFirstShort')}</Text>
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
  rootDesktop: { flexDirection: 'row', ...(Platform.OS === 'web' ? { minHeight: '100%' } : null) },
  mapPane: { ...StyleSheet.absoluteFillObject },
  mapPaneDesktop: { position: 'relative', flex: 1, minWidth: 0 },
  topChrome: { position: 'absolute', left: 14, right: 14, zIndex: 8 },
  backChip: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
    ...(Platform.OS === 'web' ? { boxShadow: '0 4px 12px rgba(12,14,22,0.12)' } : { elevation: 3 }),
  },
  searchCard: {
    backgroundColor: '#fff',
    borderRadius: 18,
    paddingHorizontal: 12,
    paddingVertical: 10,
    ...(Platform.OS === 'web'
      ? { boxShadow: '0 10px 28px rgba(12,14,22,0.12)' }
      : { elevation: 5 }),
  },
  searchEyebrow: { fontSize: 12, fontWeight: '700', color: Colors.muted, marginBottom: 6 },
  field: { flexDirection: 'row', alignItems: 'center', gap: 10, paddingVertical: 4, borderRadius: 10 },
  fieldActive: { backgroundColor: '#F0FDF4' },
  fieldLabel: { fontSize: 10, fontWeight: '700', color: Colors.muted, textTransform: 'uppercase' },
  fieldDivider: { height: 1, backgroundColor: 'rgba(26,29,38,0.06)', marginLeft: 28, marginVertical: 2 },
  dotGreen: { width: 12, height: 12, borderRadius: 6, backgroundColor: GREEN },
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
  suggestWrap: { marginTop: 6, borderTopWidth: 1, borderTopColor: 'rgba(26,29,38,0.06)' },
  suggestItem: { paddingVertical: 10 },
  suggestName: { fontWeight: '800', color: Colors.onSurface, fontSize: 14 },
  suggestMeta: { color: Colors.muted, fontSize: 12, marginTop: 2 },
  gpsBtn: {
    position: 'absolute',
    right: 16,
    bottom: 24,
    width: 46,
    height: 46,
    borderRadius: 23,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 6,
    ...(Platform.OS === 'web' ? { boxShadow: '0 4px 14px rgba(12,14,22,0.12)' } : { elevation: 4 }),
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
    ...(Platform.OS === 'web' ? { boxShadow: '0 -8px 32px rgba(12,14,22,0.1)' } : { elevation: 10 }),
  },
  sheetDesktop: {
    position: 'relative',
    width: 420,
    maxWidth: '42%',
    height: '100%',
    borderTopLeftRadius: 0,
    borderTopRightRadius: 0,
    paddingTop: 20,
  },
  sheetScroll: { flex: 1 },
  title: { fontSize: 24, fontWeight: '800', color: Colors.onSurface },
  sub: { color: Colors.muted, marginBottom: 12, marginTop: 4, lineHeight: 20 },
  infoCard: {
    backgroundColor: '#F8FAFC',
    borderRadius: 16,
    padding: 14,
    marginBottom: 12,
  },
  infoTitle: { fontWeight: '800', fontSize: 15, color: Colors.onSurface, marginBottom: 10 },
  label: { fontSize: 12, fontWeight: '600', color: Colors.muted, marginBottom: 6, marginTop: 8 },
  formInput: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 11,
    backgroundColor: '#fff',
    color: Colors.onSurface,
    fontSize: 15,
  },
  fareChip: {
    backgroundColor: '#F0FDF4',
    borderRadius: 14,
    padding: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: 'rgba(22,163,74,0.18)',
  },
  fareChipLabel: { fontSize: 11, fontWeight: '700', color: Colors.muted },
  fareChipVal: { fontSize: 22, fontWeight: '800', color: Colors.onSurface, marginTop: 2 },
  fareChipMeta: { fontSize: 12, color: Colors.muted, marginTop: 2, fontWeight: '600' },
  sheetHead: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', marginBottom: 4 },
  sheetTitle: { fontSize: 17, fontWeight: '800', color: Colors.onSurface },
  nearbyHint: { color: Colors.muted, fontSize: 12, marginBottom: 10, fontWeight: '600' },
  empty: { color: Colors.muted, fontSize: 13, lineHeight: 19 },
  sheetFooter: { paddingTop: 8 },
  primaryBtn: {
    backgroundColor: GREEN,
    height: 52,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 8,
  },
  primaryBtnText: { color: '#fff', fontWeight: '800', fontSize: 14, letterSpacing: 0.3 },
});
