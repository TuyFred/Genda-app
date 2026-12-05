import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Switch,
  Alert,
  FlatList,
  Linking,
  RefreshControl,
  ActivityIndicator,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { getPhoneGps } from '../utils/gps';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import { useRideEvent } from '../context/RideEventContext';
import { riderApi, rideApi, deliveryApi } from '../services/api';
import { getSocket } from '../services/socket';
import AppHeader from '../components/AppHeader';
import { Colors } from '../constants/brand';
import { openWhatsAppSupport } from '../utils/whatsapp';
import { useLanguage } from '../context/LanguageContext';
import { rideStatusLabel, rideStatusColor } from '../utils/rideStatus';
import { telLink, displayRwandaPhone } from '../utils/phone';
import { localizedError } from '../utils/errors';
import { confirmAction } from '../utils/confirm';
import {
  canRiderGoOnDuty,
  riderIsOnline,
  riderSubscriptionOk,
  riderDutyBlockReason,
  riderDocsReady,
  riderHasFreshGps,
} from '../utils/riderDuty';
import { useToast } from '../context/ToastContext';
import { useWebLayout } from '../hooks/useWebLayout';
import WebPageFrame from '../components/web/WebPageFrame';

function offerSecondsLeft(expiresAt) {
  if (!expiresAt) return null;
  const ms = new Date(expiresAt).getTime() - Date.now();
  if (!Number.isFinite(ms)) return null;
  return Math.max(0, Math.floor(ms / 1000));
}

function formatCountdown(totalSec) {
  if (totalSec == null) return '';
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

export default function RiderDashboardScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const { t } = useLanguage();
  const { showSideNav, contentPad } = useWebLayout();
  const { user, rider, setRider, refreshMe } = useAuth();
  const { showRideEvent } = useRideEvent();
  const { showToast } = useToast();
  const online = riderIsOnline(rider);
  const [rides, setRides] = useState([]);
  const [packageJobs, setPackageJobs] = useState([]);
  const [stats, setStats] = useState(null);
  const [refreshing, setRefreshing] = useState(false);
  const [actionBusy, setActionBusy] = useState(null);
  const actionLock = useRef(false);
  const [nowTick, setNowTick] = useState(Date.now());

  useFocusEffect(
    useCallback(() => {
      refreshMe?.().catch(() => {});
    }, [refreshMe])
  );

  const loadRides = async () => {
    setRefreshing(true);
    try {
      const [{ data }, statsRes, pkgRes] = await Promise.all([
        rideApi.mine({ inbox: 1, limit: 30 }),
        rideApi.stats().catch(() => null),
        deliveryApi.riderInbox().catch(() => null),
      ]);
      setRides(data.data.rides || []);
      if (statsRes?.data?.data?.stats) setStats(statsRes.data.data.stats);
      setPackageJobs(pkgRes?.data?.data?.deliveries || []);
    } catch {
      setRides([]);
      setPackageJobs([]);
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    loadRides();
    const socket = getSocket();
    if (rider?.id) {
      socket.emit('join:rider', rider.id);
      if (online) socket.emit('rider:setOnlineRoom', true);
    }
    const onDuty = (payload) => {
      if (!payload || String(payload.rider_id) !== String(rider?.id)) return;
      const hasCoords = payload.lat != null && payload.lng != null;
      setRider?.((r) =>
        r
          ? {
              ...r,
              is_online: payload.is_online ? 1 : 0,
              current_lat: hasCoords ? payload.lat : r.current_lat,
              current_lng: hasCoords ? payload.lng : r.current_lng,
              ...(hasCoords && payload.is_online
                ? { last_location_at: new Date().toISOString() }
                : null),
            }
          : r
      );
      if (payload.is_online) {
        socket.emit('rider:setOnlineRoom', true);
        loadRides();
      }
    };
    const refreshInbox = () => loadRides();
    socket.on('rider:duty', onDuty);
    socket.on('rider:status', onDuty);
    socket.on('ride:assigned', refreshInbox);
    socket.on('ride:new', refreshInbox);
    socket.on('ride:offer_cancelled', refreshInbox);
    socket.on('ride:updated', refreshInbox);
    socket.on('delivery:new', refreshInbox);
    return () => {
      socket.off('rider:duty', onDuty);
      socket.off('rider:status', onDuty);
      socket.off('ride:assigned', refreshInbox);
      socket.off('ride:new', refreshInbox);
      socket.off('ride:offer_cancelled', refreshInbox);
      socket.off('ride:updated', refreshInbox);
      socket.off('delivery:new', refreshInbox);
    };
  }, [rider?.id, online, setRider]);

  useEffect(() => {
    if (!rider?.id) return undefined;
    loadRides();
    // Fast poll while on duty — sockets often fail on cPanel; REST is the source of truth
    const timer = setInterval(() => loadRides(), online ? 3000 : 15000);
    return () => clearInterval(timer);
  }, [online, rider?.id]);

  useEffect(() => {
    const tick = setInterval(() => setNowTick(Date.now()), 1000);
    return () => clearInterval(tick);
  }, []);

  const pendingRequests = useMemo(
    () => rides.filter((r) => r.status === 'requested'),
    [rides]
  );
  const activeTrips = useMemo(
    () => rides.filter((r) => ['accepted', 'rider_arrived', 'in_progress'].includes(r.status)),
    [rides]
  );
  const pendingPackages = useMemo(
    () => packageJobs.filter((p) => p.status === 'requested'),
    [packageJobs]
  );

  const canGoOnDuty = canRiderGoOnDuty(rider);
  const gpsFresh = riderHasFreshGps(rider);
  const visibleToPassengers = online && gpsFresh;
  const dutyHint =
    riderDutyBlockReason(rider, t) ||
    (online && !gpsFresh
      ? t('onlineHintNoGps')
      : online
        ? t('onlineHintActive')
        : t('onlineHint'));

  const toggleOnline = async (value) => {
    if (value && !canGoOnDuty) {
      if (!rider?.is_verified) {
        Alert.alert(t('pendingVerification'), t('onlineHintPending'), [
          { text: t('uploadDocuments'), onPress: () => navigation.navigate('RiderDocuments') },
          { text: 'OK', style: 'cancel' },
        ]);
      } else if (!riderDocsReady(rider)) {
        Alert.alert(t('pendingVerification'), t('onlineHintDocs'), [
          { text: t('uploadDocuments'), onPress: () => navigation.navigate('RiderDocuments') },
          { text: 'OK', style: 'cancel' },
        ]);
      } else {
        Alert.alert(t('subscriptionExpired'), t('onlineHintExpired'), [
          { text: t('renewNow'), onPress: () => navigation.navigate('RiderSubscribe') },
          { text: 'OK', style: 'cancel' },
        ]);
      }
      return;
    }
    try {
      const gps = await getPhoneGps();
      let lat = gps.ok ? gps.coords.latitude : null;
      let lng = gps.ok ? gps.coords.longitude : null;
      if (value && (lat == null || lng == null)) {
        const storedLat = Number(rider?.current_lat);
        const storedLng = Number(rider?.current_lng);
        if (Number.isFinite(storedLat) && Number.isFinite(storedLng)) {
          lat = storedLat;
          lng = storedLng;
        } else {
          Alert.alert(t('permission'), t('locationNeededOnline'));
          return;
        }
      }
      const { data } = await riderApi.setOnline({ is_online: value, lat, lng });
      getSocket().emit('join:rider', rider?.id);
      getSocket().emit('rider:setOnlineRoom', value);
      if (value && lat != null && lng != null) {
        riderApi.updateLocation({ lat, lng }).catch(() => {});
      }
      const updated = data?.data?.rider;
      setRider?.((r) =>
        updated
          ? {
              ...r,
              ...updated,
              is_online: value ? 1 : 0,
              current_lat: lat != null ? lat : updated.current_lat ?? r?.current_lat,
              current_lng: lng != null ? lng : updated.current_lng ?? r?.current_lng,
              last_location_at:
                value && lat != null ? new Date().toISOString() : updated.last_location_at,
            }
          : r
            ? {
                ...r,
                is_online: value ? 1 : 0,
                current_lat: lat != null ? lat : r.current_lat,
                current_lng: lng != null ? lng : r.current_lng,
                last_location_at: value && lat != null ? new Date().toISOString() : r.last_location_at,
              }
            : r
      );
      if (value && data?.data?.needs_gps) {
        Alert.alert(t('permission'), t('onlineHintNoGps'));
      } else {
        showToast(value ? data?.message || t('youOnline') : data?.message || t('youOffline'), 'success');
      }
      await refreshMe?.().catch(() => {});
    } catch (err) {
      if (err?.response?.status === 401) {
        Alert.alert(t('sessionExpiredTitle'), t('sessionExpiredBody'));
        return;
      }
      Alert.alert(t('error'), err?.response?.data?.message || err.message);
    }
  };

  const runAction = async (rideId, fn, successMsg, { goTrack } = {}) => {
    if (actionLock.current) return;
    actionLock.current = true;
    setActionBusy(rideId);
    try {
      await fn();
      if (successMsg) showToast(successMsg, 'success');
      await loadRides();
      if (goTrack) navigation.navigate('TrackRide', { rideId });
    } catch (err) {
      const msg = localizedError(t, err?.response?.data?.message || err.message);
      showToast(msg || t('error'), 'error');
      Alert.alert(t('error'), msg || t('error'));
    } finally {
      actionLock.current = false;
      setActionBusy(null);
    }
  };

  const acceptRide = (item) =>
    runAction(item.id, () => rideApi.respond(item.id, 'accept'), t('rideAcceptedTitle'), {
      goTrack: true,
    });
  const declineRide = (item) => {
    if (actionLock.current) return;
    confirmAction({
      title: t('reject'),
      message: t('declineRequestConfirm'),
      confirmLabel: t('reject'),
      cancelLabel: t('keepTrip'),
    }).then((yes) => {
      if (!yes) return;
      runAction(item.id, () => rideApi.respond(item.id, 'reject'), t('rideDeclinedTitle'));
    });
  };

  const done = Number(stats?.completed_trips ?? stats?.total_rides ?? rider?.total_rides ?? 0);
  const earnings = stats?.total_earnings ?? stats?.total_fare_rwf ?? rider?.total_earnings ?? 0;
  const exp = rider?.subscription_expires_at ? new Date(rider.subscription_expires_at) : null;
  const freeOk = Number(rider?.admin_free_access) === 1 && exp && exp.getTime() >= Date.now();
  const subExpired = rider?.is_verified && !freeOk && !riderSubscriptionOk(rider);

  const renderPendingCard = (item) => {
    const left = offerSecondsLeft(item.offer_expires_at);
    void nowTick;
    return (
      <View key={`req-${item.id}`} style={[styles.rideCard, styles.requestCard]}>
        <View style={styles.requestBadge}>
          <Text style={styles.requestBadgeText}>{t('newRideRequestTitle')}</Text>
          {left != null ? (
            <Text style={styles.countdown}>
              {t('riderResponseCountdown', {
                n: Math.floor(left / 60),
                s: String(left % 60).padStart(2, '0'),
              })}
            </Text>
          ) : (
            <Text style={styles.countdown}>{t('respondWithin10Min')}</Text>
          )}
        </View>
        <View style={styles.rideTop}>
          <View>
            <Text style={styles.youGet}>{t('youReceive')}</Text>
            <Text style={styles.price}>{item.estimated_price} RWF</Text>
          </View>
          <Text style={[styles.status, { color: Colors.secondary }]}>
            {formatCountdown(left) || rideStatusLabel(item.status, t)}
          </Text>
        </View>
        <Text style={styles.meta}>
          {item.distance_km} km · {t('passengerPaysThis')}
        </Text>
        <Text style={styles.addr}>
          {item.pickup_address || t('pickup')} → {item.dropoff_address || t('destination')}
        </Text>
        {(item.passenger_name || item.passenger_phone) && (
          <View style={styles.contactBox}>
            <Text style={styles.contactTitle}>{t('passengerWhoRequested')}</Text>
            <Text style={styles.contactName}>{item.passenger_name || t('passenger')}</Text>
            {item.passenger_phone ? (
              <Text style={styles.contactPhone}>{displayRwandaPhone(item.passenger_phone)}</Text>
            ) : null}
          </View>
        )}
        <View style={styles.actionRow}>
          <TouchableOpacity
            style={[styles.bigBtn, styles.acceptBtn, actionBusy === item.id && { opacity: 0.6 }]}
            disabled={!!actionBusy}
            onPress={() => acceptRide(item)}
          >
            {actionBusy === item.id ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.bigBtnText}>{t('accept')}</Text>
            )}
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.bigBtn, styles.declineBtn, actionBusy === item.id && { opacity: 0.6 }]}
            disabled={!!actionBusy}
            onPress={() => declineRide(item)}
          >
            {actionBusy === item.id ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.bigBtnText}>{t('reject')}</Text>
            )}
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  return (
    <View style={styles.root}>
      <AppHeader navigation={navigation} title={t('incomingRequests')} />
      <WebPageFrame maxWidth={980}>
        <FlatList
          data={activeTrips}
          keyExtractor={(i) => String(i.id)}
          contentContainerStyle={{
            paddingTop: showSideNav ? 88 : 110,
            paddingHorizontal: contentPad,
            paddingBottom: insets.bottom + 28,
            maxWidth: 980,
            width: '100%',
            alignSelf: 'center',
          }}
          refreshControl={<RefreshControl refreshing={refreshing} onRefresh={loadRides} />}
          ListHeaderComponent={
            <>
              {!rider?.is_verified ? (
                <View style={styles.waitingBanner}>
                  <Text style={styles.waitingTitle}>{t('pendingVerification')}</Text>
                  <Text style={styles.waitingBody}>{t('riderPendingWait')}</Text>
                  <TouchableOpacity
                    style={styles.bannerBtn}
                    onPress={() => navigation.navigate('RiderDocuments')}
                  >
                    <Text style={styles.bannerBtnText}>{t('uploadDocuments')}</Text>
                  </TouchableOpacity>
                </View>
              ) : null}

              {subExpired ? (
                <View style={styles.waitingBanner}>
                  <Text style={styles.waitingTitle}>{t('subscriptionExpired')}</Text>
                  <Text style={styles.waitingBody}>{t('subscriptionRenewPrompt')}</Text>
                  <TouchableOpacity
                    style={styles.bannerBtn}
                    onPress={() => navigation.navigate('RiderSubscribe')}
                  >
                    <Text style={styles.bannerBtnText}>{t('renewNow')}</Text>
                  </TouchableOpacity>
                </View>
              ) : null}

              {/* Compact on-duty strip — not the main focus */}
              <View style={styles.dutyBar}>
                <View style={{ flex: 1, paddingRight: 10 }}>
                  <Text style={styles.dutyBarTitle}>
                    {user?.full_name?.split(' ')[0] || t('rider')} ·{' '}
                    {rider?.plate_number || '—'}
                  </Text>
                  <Text style={styles.dutyBarHint}>{dutyHint}</Text>
                  <Text style={styles.dutyBarGps}>
                    {online
                      ? visibleToPassengers
                        ? t('gpsSharingOn')
                        : t('onlineHintNoGps')
                      : t('goOnlineToReceive')}
                  </Text>
                </View>
                <View style={styles.dutySwitchCol}>
                  <Text style={styles.dutySwitchLabel}>
                    {online ? t('youOnline') : t('youOffline')}
                  </Text>
                  <Switch
                    value={online}
                    onValueChange={toggleOnline}
                    disabled={!canGoOnDuty && !online}
                    trackColor={{ true: '#16A34A', false: '#ccc' }}
                    thumbColor="#fff"
                  />
                </View>
              </View>

              <Text style={styles.section}>
                {t('incomingRequests')}
                {pendingRequests.length + pendingPackages.length > 0
                  ? ` (${pendingRequests.length + pendingPackages.length})`
                  : ''}
              </Text>

              {!online ? (
                <Text style={styles.emptyHint}>{t('goOnlineToReceive')}</Text>
              ) : pendingRequests.length === 0 && pendingPackages.length === 0 ? (
                <Text style={styles.emptyHint}>{t('noPendingRequests')}</Text>
              ) : null}

              {pendingRequests.map(renderPendingCard)}

              {pendingPackages.map((item) => (
                <View key={`pkg-${item.id}`} style={[styles.rideCard, styles.requestCard]}>
                  <Text style={styles.requestBadgeText}>{t('packageRequests')}</Text>
                  <Text style={styles.price}>{item.estimated_price} RWF</Text>
                  <Text style={styles.addr}>
                    {item.pickup_address} → {item.dropoff_address}
                  </Text>
                  <View style={styles.actionRow}>
                    <TouchableOpacity
                      style={[styles.bigBtn, styles.acceptBtn]}
                      disabled={!!actionBusy}
                      onPress={() =>
                        runAction(
                          item.id,
                          () => deliveryApi.updateStatus(item.id, { status: 'accepted' }),
                          t('deliveryAccepted')
                        )
                      }
                    >
                      <Text style={styles.bigBtnText}>{t('accept')}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={[styles.bigBtn, styles.declineBtn]}
                      disabled={!!actionBusy}
                      onPress={() =>
                        runAction(item.id, () =>
                          deliveryApi.updateStatus(item.id, { status: 'declined' })
                        )
                      }
                    >
                      <Text style={styles.bigBtnText}>{t('reject')}</Text>
                    </TouchableOpacity>
                  </View>
                </View>
              ))}

              {activeTrips.length > 0 ? (
                <Text style={[styles.section, { marginTop: 8 }]}>{t('activeTrip')}</Text>
              ) : null}
            </>
          }
          ListEmptyComponent={
            activeTrips.length === 0 && pendingRequests.length === 0 ? (
              <View style={styles.statsRow}>
                <Stat label={t('completed')} value={String(done)} />
                <Stat label={t('earnings')} value={`${Number(earnings).toLocaleString()}`} />
              </View>
            ) : null
          }
          ListFooterComponent={
            <>
              {packageJobs
                .filter((p) => p.status !== 'requested')
                .map((item) => (
                  <View key={`pkg-a-${item.id}`} style={styles.rideCard}>
                    <Text style={styles.meta}>{t('packageRequests')}</Text>
                    <Text style={styles.price}>{item.estimated_price} RWF</Text>
                    <Text style={styles.addr}>
                      {item.pickup_address} → {item.dropoff_address}
                    </Text>
                    {item.status === 'accepted' ? (
                      <TouchableOpacity
                        style={styles.smallBtn}
                        onPress={() =>
                          runAction(item.id, () =>
                            deliveryApi.updateStatus(item.id, { status: 'picked_up' })
                          )
                        }
                      >
                        <Text style={styles.smallBtnText}>{t('pickedUp')}</Text>
                      </TouchableOpacity>
                    ) : null}
                    {item.status === 'picked_up' || item.status === 'in_transit' ? (
                      <TouchableOpacity
                        style={styles.smallBtn}
                        onPress={() =>
                          runAction(item.id, () =>
                            deliveryApi.updateStatus(item.id, {
                              status: 'delivered',
                              confirmation_code: item.confirmation_code,
                            })
                          )
                        }
                      >
                        <Text style={styles.smallBtnText}>{t('markDelivered')}</Text>
                      </TouchableOpacity>
                    ) : null}
                  </View>
                ))}

              <View style={styles.statsRow}>
                <Stat label={t('active')} value={String(activeTrips.length)} />
                <Stat label={t('completed')} value={String(done)} />
                <Stat label={t('earnings')} value={`${Number(earnings).toLocaleString()}`} />
              </View>
              <TouchableOpacity style={styles.wa} onPress={() => openWhatsAppSupport()}>
                <Text style={styles.waText}>{t('whatsappSupportHint')}</Text>
              </TouchableOpacity>
            </>
          }
          renderItem={({ item }) => (
            <View style={styles.rideCard}>
              <View style={styles.rideTop}>
                <View>
                  <Text style={styles.youGet}>{t('youReceive')}</Text>
                  <Text style={styles.price}>{item.estimated_price} RWF</Text>
                </View>
                <Text style={[styles.status, { color: rideStatusColor(item.status) }]}>
                  {rideStatusLabel(item.status, t)}
                </Text>
              </View>
              <Text style={styles.addr} numberOfLines={2}>
                {item.pickup_address || t('pickup')} → {item.dropoff_address || t('destination')}
              </Text>
              {(item.passenger_name || item.passenger_phone) && (
                <View style={styles.contactBox}>
                  <Text style={styles.contactTitle}>{t('passengerWhoRequested')}</Text>
                  <Text style={styles.contactName}>{item.passenger_name || t('passenger')}</Text>
                  {item.passenger_phone ? (
                    <>
                      <Text style={styles.contactPhone}>
                        {displayRwandaPhone(item.passenger_phone)}
                      </Text>
                      <TouchableOpacity
                        style={styles.callBtn}
                        onPress={() => {
                          const tel = telLink(item.passenger_phone);
                          if (tel) Linking.openURL(tel);
                        }}
                      >
                        <Text style={styles.callBtnText}>{t('callPassenger')}</Text>
                      </TouchableOpacity>
                    </>
                  ) : null}
                </View>
              )}

              {item.status === 'accepted' && (
                <View style={styles.actionRow}>
                  <TouchableOpacity
                    style={[styles.smallBtn, styles.navBtn]}
                    onPress={() => navigation.navigate('TrackRide', { rideId: item.id })}
                  >
                    <Text style={styles.smallBtnText}>{t('navigatePassenger')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.smallBtn}
                    onPress={() =>
                      runAction(item.id, () => rideApi.updateStatus(item.id, 'rider_arrived'))
                    }
                    disabled={actionBusy === item.id}
                  >
                    <Text style={styles.smallBtnText}>{t('arrived')}</Text>
                  </TouchableOpacity>
                </View>
              )}

              {item.status === 'rider_arrived' && (
                <View style={styles.actionRow}>
                  <TouchableOpacity
                    style={[styles.smallBtn, styles.navBtn]}
                    onPress={() => navigation.navigate('TrackRide', { rideId: item.id })}
                  >
                    <Text style={styles.smallBtnText}>{t('navigateDestination')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.smallBtn}
                    onPress={() =>
                      runAction(item.id, () => rideApi.updateStatus(item.id, 'in_progress'))
                    }
                    disabled={actionBusy === item.id}
                  >
                    <Text style={styles.smallBtnText}>{t('startTrip')}</Text>
                  </TouchableOpacity>
                </View>
              )}

              {item.status === 'in_progress' && (
                <View style={styles.actionRow}>
                  <TouchableOpacity
                    style={[styles.smallBtn, styles.navBtn]}
                    onPress={() => navigation.navigate('TrackRide', { rideId: item.id })}
                  >
                    <Text style={styles.smallBtnText}>{t('navigateDestination')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.smallBtn}
                    onPress={() =>
                      runAction(item.id, async () => {
                        await rideApi.updateStatus(item.id, 'completed');
                        showRideEvent({
                          icon: '🏁',
                          title: t('tripCompleted'),
                          body: t('passengerPayYou', { amount: item.estimated_price }),
                          detail: t('payOutsideAppNote'),
                          primaryLabel: t('continue'),
                        });
                      })
                    }
                    disabled={actionBusy === item.id}
                  >
                    <Text style={styles.smallBtnText}>{t('endTrip')}</Text>
                  </TouchableOpacity>
                </View>
              )}
            </View>
          )}
        />
      </WebPageFrame>
    </View>
  );
}

function Stat({ label, value }) {
  return (
    <View style={styles.stat}>
      <Text style={styles.statValue}>{value}</Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.background },
  waitingBanner: {
    backgroundColor: '#FFF7ED',
    borderRadius: 18,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1.5,
    borderColor: '#F59E0B',
  },
  waitingTitle: { fontWeight: '800', color: '#9A3412', fontSize: 16 },
  waitingBody: { color: '#1A1D26', marginTop: 6, fontSize: 14, lineHeight: 21, fontWeight: '600' },
  bannerBtn: {
    marginTop: 12,
    alignSelf: 'flex-start',
    backgroundColor: Colors.primary,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 8,
  },
  bannerBtnText: { color: '#fff', fontWeight: '800', fontSize: 13 },
  dutyBar: {
    backgroundColor: Colors.primaryDeep,
    borderRadius: 18,
    padding: 14,
    marginBottom: 16,
    flexDirection: 'row',
    alignItems: 'center',
  },
  dutyBarTitle: { color: '#fff', fontWeight: '800', fontSize: 15 },
  dutyBarHint: { color: 'rgba(255,255,255,0.92)', fontSize: 12, marginTop: 4, fontWeight: '600' },
  dutyBarGps: { color: 'rgba(255,255,255,0.7)', fontSize: 11, marginTop: 4, fontWeight: '600' },
  dutySwitchCol: { alignItems: 'center', gap: 4 },
  dutySwitchLabel: { color: '#fff', fontSize: 11, fontWeight: '800', textAlign: 'center' },
  section: { fontSize: 18, fontWeight: '800', color: Colors.onSurface, marginBottom: 10 },
  emptyHint: {
    color: Colors.muted,
    textAlign: 'center',
    marginBottom: 14,
    fontWeight: '600',
    lineHeight: 20,
  },
  rideCard: {
    backgroundColor: Colors.surface,
    borderRadius: 18,
    padding: 16,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  requestCard: {
    borderColor: Colors.secondary,
    borderWidth: 2,
    backgroundColor: '#FFFBF5',
  },
  requestBadge: { marginBottom: 10 },
  requestBadgeText: {
    fontWeight: '800',
    color: Colors.secondary,
    fontSize: 13,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  countdown: { color: Colors.muted, fontWeight: '700', fontSize: 12, marginTop: 4 },
  rideTop: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  youGet: { color: Colors.muted, fontSize: 11, fontWeight: '700', marginBottom: 2 },
  price: { fontSize: 22, fontWeight: '800', color: Colors.onSurface },
  status: { fontWeight: '700', fontSize: 12 },
  meta: { color: Colors.muted, marginTop: 6, fontSize: 13 },
  addr: { color: Colors.onSurface, marginTop: 8, fontSize: 14, fontWeight: '600', lineHeight: 20 },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginTop: 8 },
  bigBtn: {
    flex: 1,
    minWidth: 120,
    marginTop: 12,
    paddingVertical: 14,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  acceptBtn: { backgroundColor: '#16A34A' },
  declineBtn: { backgroundColor: Colors.danger },
  bigBtnText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  smallBtn: {
    marginTop: 12,
    alignSelf: 'flex-start',
    backgroundColor: Colors.primary,
    paddingHorizontal: 14,
    paddingVertical: 8,
    borderRadius: 10,
  },
  navBtn: { backgroundColor: Colors.secondary },
  smallBtnText: { color: '#fff', fontWeight: '700', fontSize: 13 },
  contactBox: {
    marginTop: 12,
    backgroundColor: Colors.primarySoft || '#E8F5EF',
    borderRadius: 12,
    padding: 12,
  },
  contactTitle: {
    fontSize: 11,
    fontWeight: '800',
    color: Colors.primary,
    letterSpacing: 0.5,
    textTransform: 'uppercase',
  },
  contactName: { fontSize: 16, fontWeight: '800', color: Colors.onSurface, marginTop: 4 },
  contactPhone: {
    marginTop: 6,
    fontSize: 20,
    fontWeight: '800',
    color: Colors.onSurface,
  },
  callBtn: {
    marginTop: 10,
    backgroundColor: Colors.primary,
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: 'center',
  },
  callBtnText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  statsRow: { flexDirection: 'row', gap: 10, marginTop: 16, marginBottom: 12 },
  stat: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderRadius: 16,
    paddingVertical: 14,
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  statValue: { fontSize: 16, fontWeight: '800', color: Colors.primary },
  statLabel: { color: Colors.muted, fontSize: 11, marginTop: 2, fontWeight: '600' },
  wa: {
    backgroundColor: Colors.whatsapp,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    marginBottom: 8,
  },
  waText: { color: '#fff', fontWeight: '800', fontSize: 13, textAlign: 'center', paddingHorizontal: 8 },
});
