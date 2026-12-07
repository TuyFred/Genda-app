import React, { useState } from 'react';
import { View, Text, Image, StyleSheet, TouchableOpacity, Platform } from 'react-native';
import { FontAwesome5 } from '@expo/vector-icons';
import { Colors } from '../constants/brand';
import { formatEtaLabel } from '../utils/eta';
import { mediaUrl } from '../utils/media';
import { AcceptBurst, GendaButton, hapticSuccess } from '../ui';

const GREEN = '#16A34A';

export default function RiderPreviewPanel({ rider, fare, onRequest, onClose, t, loading }) {
  const [avatarBroken, setAvatarBroken] = useState(false);
  const [burst, setBurst] = useState(0);
  if (!rider) return null;
  const moto = [rider.brand, rider.model].filter(Boolean).join(' ') || t('moto');
  const etaLabel = formatEtaLabel(rider.etaSeconds || 0, t);
  const rides = rider.total_rides != null ? Number(rider.total_rides) : null;
  const reviews = Number(rider.rating_count || 0);
  const avatar = !avatarBroken && rider.avatar_url ? mediaUrl(rider.avatar_url) : null;

  return (
    <View style={styles.panel}>
      <View style={styles.head}>
        <TouchableOpacity onPress={onClose} hitSlop={12} style={styles.iconBtn}>
          <FontAwesome5 name="arrow-left" size={14} color={Colors.onSurface} />
        </TouchableOpacity>
        <Text style={styles.title}>{t('riderDetails')}</Text>
        <View style={styles.iconBtn}>
          <FontAwesome5 name="heart" size={14} color={Colors.muted} />
        </View>
      </View>

      <View style={styles.row}>
        {avatar ? (
          <Image
            source={{ uri: avatar }}
            style={styles.avatar}
            onError={() => setAvatarBroken(true)}
          />
        ) : (
          <View style={[styles.avatar, styles.avatarFallback]}>
            <Text style={styles.avatarLetter}>{(rider.full_name || '?').charAt(0)}</Text>
          </View>
        )}
        <View style={{ flex: 1 }}>
          <Text style={styles.name}>{rider.full_name}</Text>
          <Text style={styles.meta}>
            {Number(rider.rating_avg || 0).toFixed(1)} ★
            {reviews > 0 ? ` · ${reviews}` : ''}
            {rides != null ? ` · ${rides} ${t('rides').toLowerCase()}` : ''}
          </Text>
        </View>
      </View>

      <View style={styles.stats}>
        <View style={styles.stat}>
          <FontAwesome5 name="motorcycle" size={15} color={GREEN} />
          <Text style={styles.statVal} numberOfLines={2}>
            {moto}
          </Text>
        </View>
        {rider.distanceKm != null ? (
          <View style={styles.stat}>
            <FontAwesome5 name="route" size={15} color={GREEN} />
            <Text style={styles.statVal}>{Number(rider.distanceKm).toFixed(1)} km</Text>
          </View>
        ) : null}
        {etaLabel ? (
          <View style={styles.stat}>
            <FontAwesome5 name="clock" size={15} color={GREEN} />
            <Text style={styles.statVal}>{etaLabel}</Text>
          </View>
        ) : null}
      </View>

      <View style={styles.fareBox}>
        <View>
          <Text style={styles.fareLabel}>{t('estimatedFare')}</Text>
          <Text style={styles.fareVal}>
            {fare != null ? `${Number(fare).toLocaleString()} RWF` : '—'}
          </Text>
        </View>
        <View style={styles.payPill}>
          <Text style={styles.payText}>{t('paymentCash')}</Text>
          <FontAwesome5 name="chevron-down" size={10} color={GREEN} />
        </View>
      </View>

      <View style={styles.btnWrap}>
        <AcceptBurst trigger={burst} />
        <GendaButton
          title={t('requestThisRider').toUpperCase()}
          loading={loading}
          haptic="medium"
          onPress={() => {
            setBurst((n) => n + 1);
            hapticSuccess();
            onRequest?.();
          }}
          style={styles.btn}
          textStyle={styles.btnText}
        />
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  panel: {
    backgroundColor: '#fff',
    borderRadius: 8,
    paddingBottom: 4,
  },
  head: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  title: { fontWeight: '800', fontSize: 17, color: Colors.onSurface },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: '#F3F4F6',
    alignItems: 'center',
    justifyContent: 'center',
  },
  row: { flexDirection: 'row', gap: 14, marginTop: 8, alignItems: 'center' },
  avatar: { width: 72, height: 72, borderRadius: 36, backgroundColor: '#DCFCE7' },
  avatarFallback: { alignItems: 'center', justifyContent: 'center' },
  avatarLetter: { fontWeight: '800', fontSize: 26, color: GREEN },
  name: { fontWeight: '800', fontSize: 22, color: Colors.onSurface, letterSpacing: -0.3 },
  meta: { fontSize: 14, color: Colors.muted, fontWeight: '600', marginTop: 4 },
  stats: {
    flexDirection: 'row',
    gap: 8,
    marginTop: 18,
  },
  stat: {
    flex: 1,
    alignItems: 'center',
    gap: 8,
    backgroundColor: '#F0FDF4',
    paddingHorizontal: 8,
    paddingVertical: 12,
    borderRadius: 14,
  },
  statVal: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.onSurface,
    textAlign: 'center',
  },
  fareBox: {
    marginTop: 16,
    padding: 14,
    borderRadius: 14,
    backgroundColor: '#F8FAFC',
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  fareLabel: { fontSize: 12, color: Colors.muted, fontWeight: '600' },
  fareVal: { fontSize: 22, fontWeight: '800', color: Colors.onSurface, marginTop: 2 },
  payPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: 'rgba(22,163,74,0.25)',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  payText: { fontWeight: '700', color: GREEN, fontSize: 13 },
  btnWrap: {
    marginTop: 16,
    position: 'relative',
    overflow: 'visible',
  },
  btn: {
    backgroundColor: GREEN,
    borderRadius: 16,
    height: 54,
    ...(Platform.OS === 'web'
      ? { boxShadow: '0 8px 20px rgba(22,163,74,0.28)' }
      : {
          shadowColor: GREEN,
          shadowOpacity: 0.25,
          shadowRadius: 10,
          shadowOffset: { width: 0, height: 4 },
          elevation: 4,
        }),
  },
  btnText: { color: '#fff', fontWeight: '800', fontSize: 14, letterSpacing: 0.6 },
});
