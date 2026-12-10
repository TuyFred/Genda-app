import React, { useState } from 'react';
import { View, Text, Image, StyleSheet, TouchableOpacity, Platform } from 'react-native';
import { FontAwesome5 } from '@expo/vector-icons';
import { Colors } from '../constants/brand';
import { formatEtaLabel } from '../utils/eta';
import { mediaUrl } from '../utils/media';

const GREEN = '#16A34A';
const AMBER = '#D97706';

export default function NearbyRiderCard({
  rider,
  selected,
  onPress,
  t,
  fare,
  compact,
}) {
  const [avatarBroken, setAvatarBroken] = useState(false);
  if (!rider) return null;
  const onTrip = !!rider.on_trip || rider.duty_status === 'on_trip' || rider.bookable === false;
  const bookable = !onTrip && rider.bookable !== false;
  const moto = [rider.brand, rider.model].filter(Boolean).join(' ') || t('moto');
  const etaLabel = formatEtaLabel(rider.etaSeconds || 0, t);
  const dist =
    rider.distanceKm != null ? `${Number(rider.distanceKm).toFixed(1)} km` : null;
  const reviews = Number(rider.rating_count || 0);
  const avatar = !avatarBroken && rider.avatar_url ? mediaUrl(rider.avatar_url) : null;

  return (
    <TouchableOpacity
      style={[
        styles.card,
        selected && bookable && styles.cardOn,
        onTrip && styles.cardBusy,
        compact && styles.cardCompact,
      ]}
      onPress={() => {
        if (!bookable) return;
        onPress?.(rider);
      }}
      activeOpacity={bookable ? 0.88 : 1}
      disabled={!bookable}
    >
      {avatar ? (
        <Image
          source={{ uri: avatar }}
          style={[styles.avatar, onTrip && styles.avatarBusy]}
          onError={() => setAvatarBroken(true)}
        />
      ) : (
        <View style={[styles.avatar, styles.avatarFallback, onTrip && styles.avatarBusy]}>
          <Text style={[styles.avatarLetter, onTrip && styles.avatarLetterBusy]}>
            {(rider.full_name || '?').charAt(0)}
          </Text>
        </View>
      )}
      <View style={styles.body}>
        <View style={styles.nameRow}>
          <Text style={styles.name} numberOfLines={1}>
            {rider.full_name}
          </Text>
          <View style={[styles.statusPill, onTrip ? styles.statusBusy : styles.statusFree]}>
            <View style={[styles.statusDot, onTrip ? styles.dotBusy : styles.dotFree]} />
            <Text style={[styles.statusText, onTrip ? styles.statusTextBusy : styles.statusTextFree]}>
              {onTrip ? t('riderOnTrip') || 'On trip' : t('riderOnlineFree') || 'Online'}
            </Text>
          </View>
        </View>
        <View style={styles.metaRow}>
          {!onTrip ? (
            <View style={styles.etaPill}>
              <FontAwesome5 name="clock" size={10} color={GREEN} />
              <Text style={styles.etaText}>
                {t('nearbyEtaLabel')} {etaLabel}
              </Text>
            </View>
          ) : (
            <Text style={styles.busyHint}>{t('riderBusyHint') || 'Busy with a passenger'}</Text>
          )}
          {dist ? (
            <Text style={styles.sub}>
              {' · '}
              {dist} {t('away')}
            </Text>
          ) : null}
        </View>
        <View style={styles.motoRow}>
          <FontAwesome5 name="motorcycle" size={11} color={Colors.muted} />
          <Text style={styles.moto} numberOfLines={1}>
            {' '}
            {moto}
            {rider.plate_number ? ` · ${rider.plate_number}` : ''}
          </Text>
        </View>
        <View style={styles.ratingRow}>
          <FontAwesome5 name="star" solid size={10} color="#F59E0B" />
          <Text style={styles.ratingText}>{Number(rider.rating_avg || 0).toFixed(1)}</Text>
          {reviews > 0 ? <Text style={styles.reviewCount}>({reviews})</Text> : null}
        </View>
      </View>
      <View style={styles.right}>
        {fare != null && bookable ? (
          <Text style={styles.fare}>{Number(fare).toLocaleString()} RWF</Text>
        ) : null}
        {selected && bookable ? (
          <View style={styles.check}>
            <FontAwesome5 name="check" size={10} color="#fff" />
          </View>
        ) : null}
      </View>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderRadius: 16,
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: 'rgba(26,29,38,0.06)',
    marginBottom: 10,
    ...(Platform.OS === 'web'
      ? { boxShadow: '0 2px 10px rgba(12,14,22,0.04)' }
      : {
          shadowColor: '#0C0E16',
          shadowOpacity: 0.05,
          shadowRadius: 8,
          shadowOffset: { width: 0, height: 2 },
          elevation: 2,
        }),
  },
  cardCompact: { paddingVertical: 10 },
  cardOn: {
    borderColor: GREEN,
    backgroundColor: '#F0FDF4',
  },
  cardBusy: {
    borderColor: 'rgba(217,119,6,0.35)',
    backgroundColor: '#FFFBEB',
    opacity: 0.92,
  },
  avatar: {
    width: 52,
    height: 52,
    borderRadius: 26,
    backgroundColor: '#DCFCE7',
  },
  avatarBusy: { backgroundColor: '#FEF3C7' },
  avatarFallback: { alignItems: 'center', justifyContent: 'center' },
  avatarLetter: { fontWeight: '800', color: GREEN, fontSize: 18 },
  avatarLetterBusy: { color: AMBER },
  body: { flex: 1, minWidth: 0 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  name: { fontWeight: '800', fontSize: 15, color: Colors.onSurface, flexShrink: 1 },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 2,
    borderRadius: 8,
  },
  statusFree: { backgroundColor: '#DCFCE7' },
  statusBusy: { backgroundColor: '#FDE68A' },
  statusDot: { width: 6, height: 6, borderRadius: 3 },
  dotFree: { backgroundColor: GREEN },
  dotBusy: { backgroundColor: AMBER },
  statusText: { fontSize: 10, fontWeight: '800' },
  statusTextFree: { color: GREEN },
  statusTextBusy: { color: AMBER },
  ratingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    marginTop: 3,
  },
  ratingText: { fontSize: 11, fontWeight: '800', color: Colors.onSurface },
  reviewCount: { fontSize: 10, fontWeight: '700', color: Colors.muted },
  metaRow: { flexDirection: 'row', alignItems: 'center', marginTop: 3, flexWrap: 'wrap' },
  etaPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: '#F0FDF4',
    borderRadius: 8,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  etaText: { fontSize: 11, fontWeight: '800', color: GREEN },
  busyHint: { fontSize: 11, fontWeight: '700', color: AMBER },
  motoRow: { flexDirection: 'row', alignItems: 'center', marginTop: 2 },
  sub: { fontSize: 12, color: Colors.muted, fontWeight: '600' },
  moto: { fontSize: 11, color: Colors.muted, flexShrink: 1 },
  right: { alignItems: 'flex-end', gap: 6, minWidth: 72 },
  fare: { fontWeight: '800', fontSize: 15, color: Colors.onSurface },
  check: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: GREEN,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
