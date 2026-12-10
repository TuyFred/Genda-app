import React, { useEffect, useRef, useState } from 'react';
import {
  Modal,
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  ScrollView,
  Platform,
  useWindowDimensions,
  ActivityIndicator,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '../constants/brand';
import GendaLogo from './GendaLogo';
import { useLanguage } from '../context/LanguageContext';
import { confirmAction } from '../utils/confirm';
import { blurActiveWebElement } from '../utils/webA11y';

const GREEN = '#16A34A';

function secondsLeft(expiresAt) {
  if (!expiresAt) return null;
  const ms = new Date(expiresAt).getTime() - Date.now();
  if (!Number.isFinite(ms)) return null;
  return Math.max(0, Math.floor(ms / 1000));
}

function formatMmSs(totalSec) {
  const s = Math.max(0, totalSec || 0);
  const mm = String(Math.floor(s / 60)).padStart(2, '0');
  const ss = String(s % 60).padStart(2, '0');
  return `${mm}:${ss}`;
}

export default function RideEventModal({ event, onDismiss }) {
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const { height } = useWindowDimensions();
  const [busy, setBusy] = useState(null);
  const [tick, setTick] = useState(Date.now());
  const actionLock = useRef(false);

  useEffect(() => {
    if (event) blurActiveWebElement();
  }, [event?.id]);

  useEffect(() => {
    if (!event?.offer_expires_at) return undefined;
    const id = setInterval(() => setTick(Date.now()), 1000);
    return () => clearInterval(id);
  }, [event?.offer_expires_at, event?.id]);

  if (!event) return null;

  const {
    layout,
    icon = '🛵',
    title,
    body,
    detail,
    primaryLabel,
    onPrimary,
    secondaryLabel,
    onSecondary,
    accent = Colors.primary,
    passenger_name,
    pickup_address,
    dropoff_address,
    estimated_price,
    distance_km,
    offer_expires_at,
  } = event;

  const left = secondsLeft(offer_expires_at);
  void tick;

  const runPrimary = async () => {
    if (actionLock.current || busy) return;
    actionLock.current = true;
    setBusy('primary');
    try {
      await onPrimary?.();
      onDismiss?.();
    } catch {
      /* parent shows error */
    } finally {
      actionLock.current = false;
      setBusy(null);
    }
  };

  const runSecondary = async () => {
    if (actionLock.current || busy) return;
    const yes = await confirmAction({
      title: secondaryLabel || t('reject'),
      message: t('declineRequestConfirm'),
      confirmLabel: secondaryLabel || t('reject'),
      cancelLabel: t('keepTrip'),
    });
    if (!yes || actionLock.current) return;
    actionLock.current = true;
    setBusy('secondary');
    try {
      await onSecondary?.();
      onDismiss?.();
    } catch {
      /* parent shows error */
    } finally {
      actionLock.current = false;
      setBusy(null);
    }
  };

  // Full-bleed rider request (matches passenger waiting green mockup)
  if (layout === 'riderRequest') {
    const topPad = Math.max(insets.top + 16, Platform.OS === 'web' ? 40 : 52);
    const bottomPad = Math.max(insets.bottom + 16, 20);
    const name = passenger_name || t('passenger');
    return (
      <Modal visible transparent animationType="slide" onRequestClose={onDismiss}>
        <View style={[styles.offerRoot, { paddingTop: topPad, paddingBottom: bottomPad, minHeight: height }]}>
          <GendaLogo size={44} style={{ marginBottom: 8 }} />
          <Text style={styles.offerHero}>{t('newRideRequestTitle')}</Text>
          <View style={styles.offerAvatar}>
            <Text style={styles.offerAvatarLetter}>{(name || '?').charAt(0).toUpperCase()}</Text>
          </View>
          <Text style={styles.offerName}>{name}</Text>
          <Text style={styles.offerFare}>
            {estimated_price != null ? `${Number(estimated_price).toLocaleString()} RWF` : ''}
            {distance_km != null ? ` · ${distance_km} km` : ''}
          </Text>
          {left != null ? (
            <View style={styles.offerTimer}>
              <Text style={styles.offerTimerText}>{formatMmSs(left)}</Text>
              <Text style={styles.offerTimerHint}>{t('respondWithin2Min')}</Text>
            </View>
          ) : (
            <Text style={styles.offerTimerHint}>{t('respondWithin2Min')}</Text>
          )}
          <View style={styles.offerCard}>
            <Text style={styles.tripLine}>
              <Text style={styles.dotGreen}>● </Text>
              {pickup_address || t('pickup')}
            </Text>
            <Text style={[styles.tripLine, { marginTop: 10 }]}>
              <Text style={styles.dotRed}>● </Text>
              {dropoff_address || t('destination')}
            </Text>
            <TouchableOpacity
              style={[styles.acceptFill, busy && { opacity: 0.7 }]}
              onPress={runPrimary}
              disabled={!!busy}
              activeOpacity={0.9}
            >
              {busy === 'primary' ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.acceptFillText}>{(primaryLabel || t('accept')).toUpperCase()}</Text>
              )}
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.declineOutline, busy && { opacity: 0.7 }]}
              onPress={runSecondary}
              disabled={!!busy}
              activeOpacity={0.88}
            >
              {busy === 'secondary' ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.declineOutlineText}>{(secondaryLabel || t('reject')).toUpperCase()}</Text>
              )}
            </TouchableOpacity>
          </View>
        </View>
      </Modal>
    );
  }

  return (
    <Modal visible transparent animationType="fade" onRequestClose={onDismiss}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <View style={[styles.iconWrap, { backgroundColor: `${accent}22` }]}>
            <Text style={styles.icon}>{icon}</Text>
          </View>
          <GendaLogo size={40} style={styles.logo} />
          <Text style={styles.title}>{title}</Text>
          <ScrollView style={styles.bodyScroll} contentContainerStyle={styles.bodyScrollInner}>
            <Text style={styles.body}>{body}</Text>
            {detail ? <Text style={styles.detail}>{detail}</Text> : null}
          </ScrollView>
          {primaryLabel ? (
            <TouchableOpacity
              style={[styles.btn, { backgroundColor: accent }]}
              onPress={runPrimary}
              activeOpacity={0.85}
              disabled={!!busy}
            >
              {busy === 'primary' ? (
                <ActivityIndicator color="#fff" />
              ) : (
                <Text style={styles.btnText}>{primaryLabel}</Text>
              )}
            </TouchableOpacity>
          ) : null}
          {secondaryLabel ? (
            <TouchableOpacity
              style={styles.secondaryBtn}
              onPress={runSecondary}
              activeOpacity={0.85}
              disabled={!!busy}
            >
              <Text style={styles.secondaryText}>{secondaryLabel}</Text>
            </TouchableOpacity>
          ) : null}
          {!primaryLabel && !secondaryLabel ? (
            <TouchableOpacity style={[styles.btn, { backgroundColor: accent }]} onPress={onDismiss}>
              <Text style={styles.btnText}>{t('continue')}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  offerRoot: {
    flex: 1,
    backgroundColor: GREEN,
    paddingHorizontal: 22,
    alignItems: 'center',
  },
  offerHero: {
    color: '#fff',
    fontSize: 26,
    fontWeight: '800',
    textAlign: 'center',
    marginTop: 8,
  },
  offerAvatar: {
    width: 96,
    height: 96,
    borderRadius: 48,
    backgroundColor: 'rgba(255,255,255,0.22)',
    borderWidth: 4,
    borderColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 18,
  },
  offerAvatarLetter: { color: '#fff', fontSize: 36, fontWeight: '800' },
  offerName: { color: '#fff', fontSize: 20, fontWeight: '800', marginTop: 12 },
  offerFare: { color: 'rgba(255,255,255,0.95)', fontSize: 16, fontWeight: '700', marginTop: 6 },
  offerTimer: { alignItems: 'center', marginTop: 16 },
  offerTimerText: { color: '#fff', fontSize: 40, fontWeight: '800', letterSpacing: 1 },
  offerTimerHint: { color: 'rgba(255,255,255,0.9)', fontWeight: '700', marginTop: 6, textAlign: 'center' },
  offerCard: {
    marginTop: 'auto',
    width: '100%',
    backgroundColor: '#fff',
    borderRadius: 24,
    padding: 18,
  },
  tripLine: { color: '#1A1D26', fontSize: 14, fontWeight: '700', lineHeight: 20 },
  dotGreen: { color: GREEN },
  dotRed: { color: '#DC2626' },
  acceptFill: {
    marginTop: 18,
    backgroundColor: GREEN,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  acceptFillText: { color: '#fff', fontWeight: '800', fontSize: 15, letterSpacing: 0.4 },
  declineOutline: {
    marginTop: 12,
    backgroundColor: '#fff',
    borderWidth: 2,
    borderColor: '#DC2626',
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  declineOutlineText: { color: '#DC2626', fontWeight: '800', fontSize: 15, letterSpacing: 0.4 },
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(26,29,38,0.62)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 20,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    maxHeight: '88%',
    backgroundColor: Colors.surface,
    borderRadius: 24,
    padding: 24,
    alignItems: 'center',
  },
  iconWrap: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  icon: { fontSize: 34 },
  logo: { marginBottom: 6 },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: Colors.onSurface,
    textAlign: 'center',
    marginTop: 4,
  },
  bodyScroll: { maxHeight: 220, width: '100%', marginTop: 10 },
  bodyScrollInner: { paddingHorizontal: 4 },
  body: {
    fontSize: 15,
    lineHeight: 22,
    color: Colors.muted,
    textAlign: 'center',
  },
  detail: {
    marginTop: 10,
    fontSize: 14,
    lineHeight: 20,
    color: Colors.onSurface,
    textAlign: 'center',
    fontWeight: '700',
  },
  btn: {
    marginTop: 18,
    borderRadius: 14,
    paddingVertical: 14,
    width: '100%',
    alignItems: 'center',
  },
  btnText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  secondaryBtn: {
    marginTop: 10,
    paddingVertical: 10,
    width: '100%',
    alignItems: 'center',
  },
  secondaryText: { color: Colors.primary, fontWeight: '800', fontSize: 15 },
});
