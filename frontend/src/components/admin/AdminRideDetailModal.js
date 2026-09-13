import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  Platform,
  useWindowDimensions,
} from 'react-native';
import { FontAwesome5 } from '@expo/vector-icons';
import MapView, { Marker, Polyline } from '../MapView';
import { Colors } from '../../constants/brand';
import { adminApi } from '../../services/api';
import { rideStatusLabel, rideStatusColor } from '../../utils/rideStatus';
import { STREET_DELTA, RWANDA_OVERVIEW } from '../../constants/theme';

const GREEN = '#16A34A';
const RED = '#EF4444';
const BLUE = '#2563EB';

function parseRoute(raw) {
  if (!raw) return [];
  if (Array.isArray(raw)) return raw.filter((p) => Number.isFinite(Number(p?.latitude ?? p?.lat)));
  try {
    const parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((p) => ({
        latitude: Number(p.latitude ?? p.lat),
        longitude: Number(p.longitude ?? p.lng),
      }))
      .filter((p) => Number.isFinite(p.latitude) && Number.isFinite(p.longitude));
  } catch {
    return [];
  }
}

export default function AdminRideDetailModal({ visible, rideId, t, onClose }) {
  const mapRef = useRef(null);
  const { height } = useWindowDimensions();
  const [loading, setLoading] = useState(true);
  const [detail, setDetail] = useState(null);

  useEffect(() => {
    if (!visible || !rideId) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      setDetail(null);
      try {
        const { data } = await adminApi.rideDetail(rideId);
        if (!cancelled) setDetail(data.data);
      } catch {
        if (!cancelled) setDetail(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [visible, rideId]);

  const ride = detail?.ride;
  const route = useMemo(() => {
    const fromApi = parseRoute(detail?.route_coordinates);
    if (fromApi.length > 1) return fromApi;
    return parseRoute(ride?.route_coordinates);
  }, [detail, ride]);

  const trail = useMemo(() => {
    const moves = detail?.movements || [];
    return moves
      .map((m) => ({
        latitude: Number(m.lat),
        longitude: Number(m.lng),
      }))
      .filter((p) => Number.isFinite(p.latitude) && Number.isFinite(p.longitude));
  }, [detail]);

  const line = route.length > 1 ? route : trail;
  const pickup =
    ride && Number.isFinite(Number(ride.pickup_lat))
      ? { latitude: Number(ride.pickup_lat), longitude: Number(ride.pickup_lng) }
      : null;
  const drop =
    ride && Number.isFinite(Number(ride.dropoff_lat))
      ? { latitude: Number(ride.dropoff_lat), longitude: Number(ride.dropoff_lng) }
      : null;

  useEffect(() => {
    if (!visible || !mapRef.current?.fitToCoordinates) return;
    const pts = [...line, pickup, drop].filter(Boolean);
    if (pts.length < 2) return;
    const tmr = setTimeout(() => {
      mapRef.current?.fitToCoordinates(pts, {
        edgePadding: { top: 40, right: 40, bottom: 40, left: 40 },
        animated: true,
      });
    }, 350);
    return () => clearTimeout(tmr);
  }, [visible, line, pickup, drop]);

  const mapH = Math.min(320, Math.max(220, height * 0.34));

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <View style={styles.head}>
          <View style={{ flex: 1 }}>
            <Text style={styles.title}>
              {t('tripDetail')} {rideId ? `#${rideId}` : ''}
            </Text>
            {ride ? (
              <Text style={[styles.status, { color: rideStatusColor(ride.status) }]}>
                {rideStatusLabel(ride.status, t)}
              </Text>
            ) : null}
          </View>
          <TouchableOpacity style={styles.closeIcon} onPress={onClose}>
            <FontAwesome5 name="times" size={16} color={Colors.muted} />
          </TouchableOpacity>
        </View>

        {loading ? (
          <ActivityIndicator color={Colors.primary} style={{ marginTop: 40 }} />
        ) : !ride ? (
          <Text style={styles.meta}>{t('noHistory')}</Text>
        ) : (
          <ScrollView contentContainerStyle={{ paddingBottom: 28 }}>
            <View style={[styles.mapWrap, { height: mapH }]}>
              <MapView
                ref={mapRef}
                style={StyleSheet.absoluteFill}
                initialRegion={
                  pickup
                    ? { ...pickup, latitudeDelta: STREET_DELTA * 2, longitudeDelta: STREET_DELTA * 2 }
                    : RWANDA_OVERVIEW
                }
              >
                {pickup ? (
                  <Marker coordinate={pickup} title={t('pickup')} pinColor={GREEN} kind="pickup" label="A" />
                ) : null}
                {drop ? (
                  <Marker coordinate={drop} title={t('destination')} pinColor={RED} kind="drop" label="B" />
                ) : null}
                {line.length > 1 ? (
                  <>
                    <Polyline coordinates={line} strokeColor="#ffffff" strokeWidth={12} />
                    <Polyline
                      coordinates={line}
                      strokeColor={ride.status === 'completed' ? GREEN : BLUE}
                      strokeWidth={7}
                    />
                  </>
                ) : null}
              </MapView>
              <View style={styles.mapBadge}>
                <FontAwesome5 name="route" size={11} color={GREEN} />
                <Text style={styles.mapBadgeText}>
                  {line.length > 1
                    ? t('routePoints', { n: line.length })
                    : t('noRouteRecorded')}
                </Text>
              </View>
            </View>

            <View style={styles.card}>
              <Text style={styles.row}>
                <Text style={styles.label}>{t('passenger')}: </Text>
                {ride.passenger_name || '—'}
                {ride.passenger_phone ? ` · ${ride.passenger_phone}` : ''}
              </Text>
              <Text style={styles.row}>
                <Text style={styles.label}>{t('motoRider')}: </Text>
                {ride.rider_name || t('unassigned')}
                {ride.rider_phone ? ` · ${ride.rider_phone}` : ''}
              </Text>
              <Text style={styles.row}>
                <Text style={styles.label}>{t('plateNumber')}: </Text>
                {ride.plate_number || '—'}
              </Text>
              <Text style={styles.row}>
                <Text style={styles.dotGreen}>● </Text>
                {ride.pickup_address || t('pickup')}
              </Text>
              <Text style={styles.row}>
                <Text style={styles.dotRed}>● </Text>
                {ride.dropoff_address || t('destination')}
              </Text>
              <Text style={styles.row}>
                {ride.distance_km != null ? `${ride.distance_km} km · ` : ''}
                {ride.final_price || ride.estimated_price || 0} RWF
              </Text>
              <Text style={styles.meta}>
                {t('requestedAt')}: {new Date(ride.created_at).toLocaleString()}
              </Text>
              {ride.started_at ? (
                <Text style={styles.meta}>
                  {t('startedAt')}: {new Date(ride.started_at).toLocaleString()}
                </Text>
              ) : null}
              {ride.completed_at ? (
                <Text style={styles.meta}>
                  {t('completedAt')}: {new Date(ride.completed_at).toLocaleString()}
                </Text>
              ) : null}
            </View>

            {(detail.reviews || []).length ? (
              <View style={styles.card}>
                <Text style={styles.section}>{t('reviews')}</Text>
                {detail.reviews.map((rv) => (
                  <Text key={rv.id} style={styles.meta}>
                    ★ {rv.score} {rv.from_name}: {rv.comment || '—'}
                  </Text>
                ))}
              </View>
            ) : null}

            <View style={styles.card}>
              <Text style={styles.section}>
                {t('movements')} ({(detail.movements || []).length})
              </Text>
              {(detail.movements || []).slice(0, 60).map((m) => (
                <Text key={m.id} style={styles.move}>
                  {new Date(m.recorded_at).toLocaleString()} · {Number(m.lat).toFixed(5)},{' '}
                  {Number(m.lng).toFixed(5)}
                  {m.speed_kmh ? ` · ${Number(m.speed_kmh).toFixed(0)} km/h` : ''}
                </Text>
              ))}
              {!detail.movements?.length ? <Text style={styles.meta}>{t('noMovements')}</Text> : null}
            </View>
          </ScrollView>
        )}

        <TouchableOpacity style={styles.closeBtn} onPress={onClose}>
          <Text style={styles.closeText}>{t('close') || 'Close'}</Text>
        </TouchableOpacity>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.background,
    paddingTop: Platform.OS === 'web' ? 24 : 52,
    paddingHorizontal: 16,
  },
  head: { flexDirection: 'row', alignItems: 'flex-start', marginBottom: 12 },
  title: { fontSize: 22, fontWeight: '800', color: Colors.onSurface },
  status: { marginTop: 4, fontWeight: '800', fontSize: 13 },
  closeIcon: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  mapWrap: {
    borderRadius: 18,
    overflow: 'hidden',
    backgroundColor: '#E5E7EB',
    marginBottom: 12,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  mapBadge: {
    position: 'absolute',
    left: 10,
    bottom: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.95)',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  mapBadgeText: { fontSize: 11, fontWeight: '700', color: Colors.onSurface },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 10,
  },
  section: { fontWeight: '800', color: Colors.onSurface, marginBottom: 8 },
  row: { color: Colors.onSurface, fontWeight: '600', marginBottom: 6, lineHeight: 20 },
  label: { color: Colors.muted, fontWeight: '700' },
  meta: { color: Colors.muted, fontSize: 12, marginTop: 3 },
  move: { color: Colors.onSurface, fontSize: 11, marginTop: 3 },
  dotGreen: { color: GREEN },
  dotRed: { color: RED },
  closeBtn: {
    marginBottom: 16,
    height: 48,
    borderRadius: 14,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: { color: '#fff', fontWeight: '800' },
});
