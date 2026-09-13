import React, { useEffect, useState } from 'react';
import {
  Modal,
  View,
  Text,
  TouchableOpacity,
  ScrollView,
  StyleSheet,
  ActivityIndicator,
  TextInput,
} from 'react-native';
import { Colors } from '../../constants/brand';
import { adminApi } from '../../services/api';
import { ADMIN_PAGE_SIZE } from '../../constants/admin';
import { rideStatusLabel, rideStatusColor } from '../../utils/rideStatus';
import AdminPager from './AdminPager';
import AdminRideDetailModal from './AdminRideDetailModal';

const FOLDERS = [
  { key: 'all', icon: 'folder-open' },
  { key: 'completed', icon: 'check-circle' },
  { key: 'incomplete', icon: 'times-circle' },
];

export default function AdminHistoryModal({ visible, userId, t, onClose }) {
  const [loading, setLoading] = useState(true);
  const [status, setStatus] = useState('all');
  const [page, setPage] = useState(1);
  const [search, setSearch] = useState('');
  const [data, setData] = useState(null);
  const [rideDetailId, setRideDetailId] = useState(null);

  const load = async (nextPage = page, nextStatus = status) => {
    if (!userId) return;
    setLoading(true);
    try {
      const apiStatus =
        nextStatus === 'incomplete'
          ? 'incomplete'
          : nextStatus === 'completed'
            ? 'completed'
            : nextStatus;
      const { data: res } = await adminApi.userHistory(userId, {
        page: nextPage,
        limit: ADMIN_PAGE_SIZE,
        status: apiStatus,
        q: search.trim() || undefined,
      });
      setData(res.data);
    } catch {
      setData(null);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (visible && userId) {
      setPage(1);
      setStatus('all');
      setSearch('');
      setRideDetailId(null);
      load(1, 'all');
    }
  }, [visible, userId]);

  useEffect(() => {
    if (!visible || !userId) return undefined;
    const id = setTimeout(() => {
      setPage(1);
      load(1, status);
    }, 280);
    return () => clearTimeout(id);
  }, [search]);

  const user = data?.user;
  const trips = data?.trips || [];

  return (
    <Modal visible={visible} animationType="slide" onRequestClose={onClose}>
      <View style={styles.root}>
        <Text style={styles.title}>{t('userHistory')}</Text>
        {user ? (
          <Text style={styles.sub}>
            {user.full_name} · {user.role} · {user.phone}
          </Text>
        ) : null}

        <View style={styles.folderRow}>
          {FOLDERS.map((f) => (
            <TouchableOpacity
              key={f.key}
              style={[styles.folder, status === f.key && styles.folderOn]}
              onPress={() => {
                setStatus(f.key);
                setPage(1);
                load(1, f.key);
              }}
            >
              <Text style={[styles.folderTitle, status === f.key && styles.folderTitleOn]}>
                {f.key === 'all'
                  ? t('allTripsFolder')
                  : f.key === 'completed'
                    ? t('completedTripsFolder')
                    : t('incompleteTripsFolder')}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <TextInput
          style={styles.search}
          value={search}
          onChangeText={setSearch}
          placeholder={t('searchTripsHint')}
          placeholderTextColor={Colors.muted}
          onSubmitEditing={() => {
            setPage(1);
            load(1, status);
          }}
        />

        {loading ? (
          <ActivityIndicator color={Colors.primary} style={{ marginTop: 24 }} />
        ) : (
          <ScrollView contentContainerStyle={{ paddingBottom: 40 }}>
            <Text style={styles.section}>{t('rideHistory')}</Text>
            {trips.map((trip) => (
              <TouchableOpacity
                key={trip.id}
                style={styles.card}
                onPress={() => setRideDetailId(trip.id)}
              >
                <Text style={[styles.cardTitle, { color: rideStatusColor(trip.status) }]}>
                  #{trip.id} · {rideStatusLabel(trip.status, t)}
                </Text>
                <Text style={styles.meta}>
                  {trip.passenger_name} → {trip.rider_name || t('unassigned')}
                </Text>
                <Text style={styles.meta}>
                  {trip.pickup_address} → {trip.dropoff_address}
                </Text>
                <Text style={styles.meta}>
                  {trip.final_price || trip.estimated_price || 0} RWF · {trip.movement_count || 0}{' '}
                  {t('movements')}
                  {trip.review_avg ? ` · ★ ${Number(trip.review_avg).toFixed(1)}` : ''}
                </Text>
                <Text style={styles.openRoute}>{t('viewRouteHistory')}</Text>
              </TouchableOpacity>
            ))}
            {!trips.length ? <Text style={styles.meta}>{t('noHistory')}</Text> : null}
            <AdminPager
              page={data?.page || 1}
              pages={data?.pages || 1}
              total={data?.total || 0}
              limit={ADMIN_PAGE_SIZE}
              label={t('trips')}
              onChange={(p) => {
                setPage(p);
                load(p, status);
              }}
            />

            <Text style={styles.section}>{t('reviews')}</Text>
            {(data?.reviews || []).map((r) => (
              <View key={r.id} style={styles.card}>
                <Text style={styles.cardTitle}>
                  ★ {r.score} · {r.from_name} → {r.to_name}
                </Text>
                {r.comment ? <Text style={styles.meta}>{r.comment}</Text> : null}
              </View>
            ))}
            {!data?.reviews?.length ? <Text style={styles.meta}>{t('noReviews')}</Text> : null}
          </ScrollView>
        )}

        <TouchableOpacity style={styles.close} onPress={onClose}>
          <Text style={styles.closeText}>{t('close') || 'Close'}</Text>
        </TouchableOpacity>
      </View>

      <AdminRideDetailModal
        visible={!!rideDetailId}
        rideId={rideDetailId}
        t={t}
        onClose={() => setRideDetailId(null)}
      />
    </Modal>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.background, paddingTop: 56, paddingHorizontal: 16 },
  title: { fontSize: 22, fontWeight: '800', color: Colors.onSurface },
  sub: { color: Colors.muted, marginTop: 4, fontWeight: '600' },
  folderRow: { flexDirection: 'row', gap: 8, marginTop: 14, marginBottom: 10 },
  folder: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderRadius: 14,
    paddingVertical: 12,
    paddingHorizontal: 8,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
  },
  folderOn: { backgroundColor: Colors.primarySoft, borderColor: Colors.primary },
  folderTitle: { fontWeight: '800', fontSize: 11, color: Colors.muted, textAlign: 'center' },
  folderTitleOn: { color: Colors.primary },
  search: {
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    height: 42,
    color: Colors.onSurface,
    marginBottom: 8,
  },
  section: { fontWeight: '800', color: Colors.onSurface, marginTop: 8, marginBottom: 8 },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: 14,
    padding: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 8,
  },
  cardTitle: { fontWeight: '800', color: Colors.onSurface },
  meta: { color: Colors.muted, fontSize: 12, marginTop: 3 },
  openRoute: { marginTop: 8, color: Colors.primary, fontWeight: '800', fontSize: 12 },
  close: {
    marginTop: 8,
    marginBottom: 18,
    height: 48,
    borderRadius: 14,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  closeText: { color: '#fff', fontWeight: '800' },
});
