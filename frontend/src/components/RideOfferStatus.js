import React from 'react';
import { View, Text, Image, StyleSheet, TouchableOpacity, Platform, useWindowDimensions, ActivityIndicator } from 'react-native';
import { FontAwesome5 } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '../constants/brand';

const GREEN = '#16A34A';
const GREEN_DEEP = '#15803D';
const ORANGE = '#EA580C';
const RED = '#DC2626';

function Avatar({ uri, name, size = 88 }) {
  if (uri) {
    return <Image source={{ uri }} style={{ width: size, height: size, borderRadius: size / 2 }} />;
  }
  return (
    <View style={[styles.avatarFallback, { width: size, height: size, borderRadius: size / 2 }]}>
      <Text style={[styles.avatarLetter, { fontSize: size * 0.36 }]}>{(name || '?').charAt(0)}</Text>
    </View>
  );
}

function CountdownRing({ seconds, total = 600 }) {
  const mm = String(Math.floor(Math.max(0, seconds) / 60)).padStart(2, '0');
  const ss = String(Math.max(0, seconds) % 60).padStart(2, '0');
  const pct = Math.max(0, Math.min(1, seconds / Math.max(1, total)));
  const deg = Math.round(pct * 360);
  return (
    <View style={styles.ringWrap}>
      <View
        style={[
          styles.ringOuter,
          Platform.OS === 'web'
            ? {
                backgroundImage: `conic-gradient(#fff ${deg}deg, rgba(255,255,255,0.22) ${deg}deg)`,
                borderWidth: 0,
                padding: 10,
              }
            : { borderColor: 'rgba(255,255,255,0.35)' },
        ]}
      >
        <View style={styles.ringInner}>
          <Text style={styles.ringTime}>
            {mm}:{ss}
          </Text>
        </View>
      </View>
    </View>
  );
}

/** Full-bleed status for waiting / declined / expired / accepted (mockup screens 3–7). */
export default function RideOfferStatus({
  mode,
  riderName,
  riderAvatar,
  pickup,
  dropoff,
  fare,
  plate,
  moto,
  etaLabel,
  distanceLabel,
  offerSecondsLeft,
  offerTotalSeconds = 600,
  onChooseAnother,
  onCancel,
  cancelBusy = false,
  onTrack,
  onContact,
  t,
}) {
  const name = riderName || t('rider');
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const topPad = Math.max(insets.top + 16, Platform.OS === 'web' ? 40 : 52);
  const bottomPad = Math.max(insets.bottom + 16, 20);

  if (mode === 'waiting') {
    return (
      <View style={[styles.root, { backgroundColor: GREEN, paddingTop: topPad, paddingBottom: bottomPad }]}>
        <Text style={styles.heroTitle}>{t('passengerWaitApproveTitle', { name })}</Text>
        <Text style={styles.heroSub}>{t('requestSentTo', { name })}</Text>
        <View style={styles.heroAvatarRing}>
          <Avatar uri={riderAvatar} name={name} size={96} />
        </View>
        <Text style={styles.heroBody}>{t('passengerWaitApproveBody')}</Text>
        <CountdownRing
          seconds={offerSecondsLeft ?? offerTotalSeconds}
          total={offerTotalSeconds}
        />
        <Text style={styles.waitingLabel}>{t('waitingForRiderResponse')}</Text>
        <Text style={styles.waitingHint}>{t('passengerWaitApproveHint')}</Text>
        <View style={styles.bottomCard}>
          <Text style={styles.tripLine}>
            <Text style={styles.dotGreen}>● </Text>
            {pickup || t('pickup')}
          </Text>
          <Text style={[styles.tripLine, { marginTop: 10 }]}>
            <Text style={styles.dotRed}>● </Text>
            {dropoff || t('destination')}
          </Text>
          {fare != null ? (
            <Text style={styles.fareWait}>
              {Number(fare).toLocaleString()} RWF · {t('paymentCash') || 'Cash'}
            </Text>
          ) : null}
          <TouchableOpacity
            style={[styles.cancelOutline, cancelBusy && { opacity: 0.7 }]}
            onPress={onCancel}
            disabled={cancelBusy}
            activeOpacity={0.88}
          >
            {cancelBusy ? (
              <ActivityIndicator color={GREEN_DEEP} />
            ) : (
              <Text style={styles.cancelOutlineText}>{t('cancelRequest').toUpperCase()}</Text>
            )}
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  if (mode === 'declined' || mode === 'expired') {
    const isDeclined = mode === 'declined';
    const bg = isDeclined ? RED : ORANGE;
    return (
      <View style={[styles.root, { backgroundColor: bg, paddingTop: topPad, paddingBottom: bottomPad }]}>
        <View style={[styles.failHero, { minHeight: Math.min(height * 0.42, 360) }]}>
          <View style={styles.iconBubble}>
            <FontAwesome5 name={isDeclined ? 'times' : 'clock'} size={40} color={bg} />
          </View>
          <Text style={styles.heroTitle}>
            {isDeclined ? t('rideDeclinedTitle') : t('noResponseTitle')}
          </Text>
          <Text style={styles.heroBody}>
            {isDeclined ? t('rideDeclinedBody', { name }) : t('noResponseBody', { name })}
          </Text>
        </View>
        <View style={styles.bottomCard}>
          <TouchableOpacity style={styles.primaryOutline} onPress={onChooseAnother} activeOpacity={0.88}>
            <Text style={[styles.primaryOutlineText, { color: GREEN }]}>
              {t('chooseAnotherRider').toUpperCase()}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.cancelOutline, { marginTop: 12 }, cancelBusy && { opacity: 0.7 }]}
            onPress={onCancel}
            disabled={cancelBusy}
            activeOpacity={0.88}
          >
            {cancelBusy ? (
              <ActivityIndicator color={GREEN_DEEP} />
            ) : (
              <Text style={styles.cancelOutlineText}>{t('cancelRide').toUpperCase()}</Text>
            )}
          </TouchableOpacity>
        </View>
      </View>
    );
  }

  if (mode === 'accepted') {
    const fareText = fare != null ? `${Number(fare).toLocaleString()} RWF` : '';
    return (
      <View style={[styles.root, { backgroundColor: GREEN, paddingTop: topPad, paddingBottom: bottomPad }]}>
        <Text style={styles.heroTitle}>{t('rideAcceptedParty')}</Text>
        <Text style={styles.heroSub}>{t('riderOnTheWay', { name })}</Text>
        <View style={styles.heroAvatarRing}>
          <Avatar uri={riderAvatar} name={name} size={112} />
        </View>
        <View style={styles.bottomCard}>
          <View style={styles.acceptedRow}>
            <View style={styles.motoBadge}>
              <FontAwesome5 name="motorcycle" size={24} color={GREEN_DEEP} />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.motoName}>{moto || t('moto')}</Text>
              {plate ? <Text style={styles.plate}>{plate}</Text> : null}
            </View>
          </View>
          <View style={styles.statsRow}>
            <Text style={styles.statText}>
              {[etaLabel, distanceLabel].filter(Boolean).join(' / ') || '—'}
            </Text>
            <Text style={[styles.statText, { textAlign: 'right' }]}>
              {fareText}
              {fareText ? ` / ${t('paymentCash')}` : ''}
            </Text>
          </View>
          <TouchableOpacity style={styles.primaryFill} onPress={onTrack} activeOpacity={0.9}>
            <Text style={styles.primaryFillText}>{t('trackRide').toUpperCase()}</Text>
          </TouchableOpacity>
          {onContact ? (
            <TouchableOpacity style={[styles.primaryOutline, { marginTop: 12 }]} onPress={onContact} activeOpacity={0.88}>
              <Text style={[styles.primaryOutlineText, { color: GREEN }]}>
                {t('contactRider').toUpperCase()}
              </Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    );
  }

  return null;
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    paddingHorizontal: 18,
  },
  failHero: {
    flexGrow: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  heroTitle: {
    color: '#fff',
    fontSize: 28,
    fontWeight: '800',
    textAlign: 'center',
    letterSpacing: -0.4,
  },
  heroSub: {
    color: 'rgba(255,255,255,0.94)',
    fontSize: 17,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 10,
  },
  heroBody: {
    color: 'rgba(255,255,255,0.94)',
    fontSize: 15,
    lineHeight: 22,
    textAlign: 'center',
    marginTop: 14,
    paddingHorizontal: 10,
  },
  heroAvatarRing: {
    alignSelf: 'center',
    marginTop: 26,
    padding: 5,
    borderRadius: 999,
    backgroundColor: 'rgba(255,255,255,0.95)',
    ...(Platform.OS === 'web'
      ? { boxShadow: '0 8px 28px rgba(12,14,22,0.18)' }
      : {
          shadowColor: '#0C0E16',
          shadowOpacity: 0.18,
          shadowRadius: 14,
          shadowOffset: { width: 0, height: 4 },
          elevation: 6,
        }),
  },
  avatarFallback: {
    backgroundColor: '#DCFCE7',
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLetter: { fontWeight: '800', color: GREEN },
  waitingLabel: {
    color: 'rgba(255,255,255,0.92)',
    textAlign: 'center',
    marginTop: 14,
    fontWeight: '700',
    fontSize: 16,
  },
  waitingHint: {
    color: 'rgba(255,255,255,0.8)',
    textAlign: 'center',
    marginTop: 8,
    fontWeight: '600',
    fontSize: 13,
    paddingHorizontal: 12,
  },
  fareWait: {
    marginTop: 14,
    fontSize: 15,
    fontWeight: '800',
    color: GREEN_DEEP,
    textAlign: 'center',
  },
  ringWrap: { alignItems: 'center', marginTop: 22 },
  ringOuter: {
    width: 160,
    height: 160,
    borderRadius: 80,
    borderWidth: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ringInner: {
    width: 124,
    height: 124,
    borderRadius: 62,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.55)',
  },
  ringTime: { color: '#fff', fontSize: 34, fontWeight: '800', letterSpacing: 1 },
  iconBubble: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 22,
    ...(Platform.OS === 'web'
      ? { boxShadow: '0 8px 24px rgba(12,14,22,0.16)' }
      : {
          shadowColor: '#0C0E16',
          shadowOpacity: 0.16,
          shadowRadius: 12,
          shadowOffset: { width: 0, height: 4 },
          elevation: 5,
        }),
  },
  bottomCard: {
    marginTop: 'auto',
    backgroundColor: '#fff',
    borderRadius: 24,
    padding: 20,
    ...(Platform.OS === 'web'
      ? { boxShadow: '0 -10px 32px rgba(12,14,22,0.14)' }
      : {
          shadowColor: '#0C0E16',
          shadowOpacity: 0.14,
          shadowRadius: 18,
          shadowOffset: { width: 0, height: -4 },
          elevation: 10,
        }),
  },
  tripLine: { fontSize: 14, fontWeight: '600', color: Colors.onSurface },
  dotGreen: { color: GREEN },
  dotRed: { color: RED },
  cancelOutline: {
    marginTop: 18,
    borderWidth: 1.5,
    borderColor: RED,
    borderRadius: 16,
    paddingVertical: 15,
    alignItems: 'center',
    backgroundColor: '#fff',
  },
  cancelOutlineText: { color: RED, fontWeight: '800', fontSize: 13, letterSpacing: 0.5 },
  primaryOutline: {
    borderWidth: 1.5,
    borderColor: GREEN,
    borderRadius: 16,
    paddingVertical: 15,
    alignItems: 'center',
    backgroundColor: '#fff',
  },
  primaryOutlineText: { fontWeight: '800', fontSize: 13, letterSpacing: 0.5 },
  primaryFill: {
    marginTop: 16,
    backgroundColor: GREEN,
    borderRadius: 16,
    paddingVertical: 16,
    alignItems: 'center',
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
  primaryFillText: { color: '#fff', fontWeight: '800', fontSize: 14, letterSpacing: 0.5 },
  acceptedRow: { flexDirection: 'row', alignItems: 'center', gap: 14 },
  motoBadge: {
    width: 60,
    height: 60,
    borderRadius: 16,
    backgroundColor: '#F0FDF4',
    alignItems: 'center',
    justifyContent: 'center',
  },
  motoName: { fontWeight: '800', fontSize: 16, color: Colors.onSurface },
  plate: { marginTop: 3, fontWeight: '800', fontSize: 20, color: Colors.onSurface, letterSpacing: 0.5 },
  statsRow: {
    marginTop: 16,
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
    paddingBottom: 4,
  },
  statText: { fontSize: 14, fontWeight: '700', color: Colors.muted, flex: 1 },
});
