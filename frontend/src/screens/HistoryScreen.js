import React, { useEffect, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  FlatList,
  TouchableOpacity,
  RefreshControl,
  TextInput,
  ScrollView,
  Linking,
  Platform,
} from 'react-native';
import { FontAwesome5 } from '@expo/vector-icons';
import { rideApi } from '../services/api';
import AppHeader from '../components/AppHeader';
import AdminPager from '../components/admin/AdminPager';
import DateFilterBar from '../components/DateFilterBar';
import { Colors } from '../constants/brand';
import { Radius, elevation } from '../constants/theme';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { telLink, displayRwandaPhone } from '../utils/phone';
import { rideStatusLabel, rideStatusColor } from '../utils/rideStatus';
import ReportExportBar from '../components/ReportExportBar';
import WebPageFrame from '../components/web/WebPageFrame';
import { useWebLayout } from '../hooks/useWebLayout';

function formatRwf(n) {
  const v = Math.round(Number(n) || 0);
  return `${v.toLocaleString()} RWF`;
}

function formatWhen(iso, lang) {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString(lang === 'rw' ? 'rw-RW' : 'en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return new Date(iso).toLocaleString();
  }
}

function initialOf(name) {
  const s = String(name || '').trim();
  return s ? s.charAt(0).toUpperCase() : '?';
}

function StatusPill({ status, t }) {
  const color = rideStatusColor(status);
  return (
    <View style={[styles.statusPill, { backgroundColor: `${color}18`, borderColor: `${color}44` }]}>
      <View style={[styles.statusDot, { backgroundColor: color }]} />
      <Text style={[styles.statusPillText, { color }]} numberOfLines={1}>
        {rideStatusLabel(status, t)}
      </Text>
    </View>
  );
}

function MetricTile({ icon, label, value, accent }) {
  return (
    <View style={[styles.metricTile, accent && styles.metricTileAccent]}>
      <View style={[styles.metricIcon, accent && styles.metricIconAccent]}>
        <FontAwesome5 name={icon} size={14} color={accent ? '#15803D' : Colors.primary} solid />
      </View>
      <Text style={[styles.metricValue, accent && styles.metricValueAccent]} numberOfLines={1}>
        {value}
      </Text>
      <Text style={styles.metricLabel} numberOfLines={1}>
        {label}
      </Text>
    </View>
  );
}

function TripCard({ item, isRider, t, lang, onOpen, onCall }) {
  const fare = item.final_price || item.estimated_price;
  const personName = isRider ? item.passenger_name : item.rider_name;
  const personPhone = isRider ? item.passenger_phone : item.rider_phone;
  const personLabel = isRider ? t('passenger') : t('rider');
  const plateBits = [item.plate_number, item.color, item.brand, item.model, item.moto_type].filter(Boolean);

  return (
    <TouchableOpacity style={styles.tripCard} onPress={onOpen} activeOpacity={0.88}>
      <View style={styles.tripTop}>
        <StatusPill status={item.status} t={t} />
        <Text style={styles.tripWhen}>{formatWhen(item.created_at, lang)}</Text>
      </View>

      <View style={styles.tripFareRow}>
        <View style={{ flex: 1 }}>
          <Text style={styles.fareCaption}>
            {isRider ? t('historyFareEarned') : t('historyFarePaid')}
          </Text>
          <Text style={styles.fareAmount}>{formatRwf(fare)}</Text>
        </View>
        <View style={styles.distBadge}>
          <FontAwesome5 name="route" size={13} color={Colors.primary} solid />
          <Text style={styles.distText}>{Number(item.distance_km || 0).toFixed(1)} km</Text>
        </View>
      </View>

      <View style={styles.routeBlock}>
        <View style={styles.routeRail}>
          <View style={[styles.routeDot, styles.routeDotPickup]} />
          <View style={styles.routeLine} />
          <View style={[styles.routeDot, styles.routeDotDrop]} />
        </View>
        <View style={styles.routeCopy}>
          <View style={styles.routeStop}>
            <Text style={styles.routeLabel}>{t('historyFrom')}</Text>
            <Text style={styles.routeAddr} numberOfLines={2}>
              {item.pickup_address || t('historyPickup')}
            </Text>
          </View>
          <View style={[styles.routeStop, { marginTop: 12 }]}>
            <Text style={styles.routeLabel}>{t('historyTo')}</Text>
            <Text style={styles.routeAddr} numberOfLines={2}>
              {item.dropoff_address || t('historyDrop')}
            </Text>
          </View>
        </View>
      </View>

      {(personName || personPhone || plateBits.length > 0) && (
        <View style={styles.personRow}>
          <View style={styles.avatar}>
            <Text style={styles.avatarText}>{initialOf(personName || personLabel)}</Text>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.personLabel}>{personLabel}</Text>
            <Text style={styles.personName} numberOfLines={1}>
              {personName || '—'}
            </Text>
            {!isRider && plateBits.length ? (
              <Text style={styles.personMeta} numberOfLines={1}>
                {plateBits.join(' · ')}
              </Text>
            ) : null}
          </View>
          {personPhone ? (
            <TouchableOpacity
              style={styles.callBtn}
              onPress={(e) => {
                e?.stopPropagation?.();
                onCall(personPhone);
              }}
              accessibilityRole="button"
              accessibilityLabel={t('call') || 'Call'}
            >
              <FontAwesome5 name="phone" size={16} color={Colors.primary} solid />
            </TouchableOpacity>
          ) : null}
        </View>
      )}

      {item.arrived_confirmed != null ? (
        <View style={styles.arriveRow}>
          <FontAwesome5
            name={Number(item.arrived_confirmed) === 1 ? 'check-circle' : 'times-circle'}
            size={14}
            color={Number(item.arrived_confirmed) === 1 ? '#16A34A' : Colors.muted}
            solid
          />
          <Text style={styles.arriveText}>
            {Number(item.arrived_confirmed) === 1 ? t('historyArrived') : t('historyNotArrived')}
            {item.arrived_at ? ` · ${formatWhen(item.arrived_at, lang)}` : ''}
          </Text>
        </View>
      ) : null}

      <View style={styles.tripFooter}>
        <Text style={styles.viewRoute}>{t('viewSavedRoute')}</Text>
        <FontAwesome5 name="chevron-right" size={14} color={Colors.primary} solid />
      </View>
    </TouchableOpacity>
  );
}

export default function HistoryScreen({ navigation }) {
  const { t, lang } = useLanguage();
  const { user } = useAuth();
  const { isDesktop } = useWebLayout();
  const isRider = user?.role === 'rider';

  const [rides, setRides] = useState([]);
  const [stats, setStats] = useState(null);
  const [places, setPlaces] = useState([]);
  const [passengers, setPassengers] = useState([]);
  const [refreshing, setRefreshing] = useState(false);
  const [q, setQ] = useState('');
  const [search, setSearch] = useState('');
  const [period, setPeriod] = useState('all');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [view, setView] = useState('trips');
  const [loadError, setLoadError] = useState('');

  const load = async (nextPage = page) => {
    setRefreshing(true);
    try {
      const params = { page: nextPage, limit: 5 };
      if (q.trim()) params.q = q.trim();
      if (dateFrom) params.from = dateFrom;
      if (dateTo) params.to = dateTo;
      if (!dateFrom && !dateTo && period !== 'all') params.period = period;
      const [{ data: rideData }, { data: statsData }] = await Promise.all([
        rideApi.mine(params),
        rideApi.stats().catch(() => ({ data: { data: {} } })),
      ]);
      const list = rideData?.data?.rides || [];
      setRides(
        list.slice().sort((a, b) => {
          const ta = new Date(a.created_at || 0).getTime();
          const tb = new Date(b.created_at || 0).getTime();
          return tb - ta;
        })
      );
      setPage(rideData?.data?.page || nextPage);
      setPages(rideData?.data?.pages || 1);
      setTotal(rideData?.data?.total || list.length);
      setStats(statsData?.data?.stats || null);
      setPlaces(statsData?.data?.places || []);
      setPassengers(statsData?.data?.passengers || []);
      setLoadError('');
    } catch {
      setLoadError(t('historyLoadFailed') || t('connectionFailed') || t('error'));
    } finally {
      setRefreshing(false);
    }
  };

  useEffect(() => {
    const unsub = navigation.addListener('focus', () => load(page));
    return unsub;
  }, [navigation]);

  useEffect(() => {
    const id = setTimeout(() => {
      setQ(search.trim());
      setPage((p) => (p === 1 ? p : 1));
    }, 280);
    return () => clearTimeout(id);
  }, [search]);

  useEffect(() => {
    load(page);
  }, [period, q, page, dateFrom, dateTo]);

  const exportQuery = useMemo(() => {
    const parts = [
      dateFrom ? `from=${encodeURIComponent(dateFrom)}` : '',
      dateTo ? `to=${encodeURIComponent(dateTo)}` : '',
      !dateFrom && !dateTo && period !== 'all' ? `period=${encodeURIComponent(period)}` : '',
    ].filter(Boolean);
    return parts.length ? `?${parts.join('&')}` : '';
  }, [dateFrom, dateTo, period]);

  const callPhone = (phone) => {
    const tel = telLink(phone);
    if (tel) Linking.openURL(tel);
  };

  const tabs = [
    { key: 'trips', label: t('myTrips'), icon: 'motorcycle' },
    { key: 'places', label: t('myPlaces'), icon: 'map-marker-alt' },
    { key: 'stats', label: t('myStats'), icon: 'chart-bar' },
  ];

  const summary = stats ? (
    <View style={styles.metricsRow}>
      {isRider ? (
        <>
          <MetricTile
            icon="money-bill-wave"
            label={t('earnings') || 'Earnings'}
            value={formatRwf(stats.total_fare_rwf ?? stats.total_earnings)}
            accent
          />
          <MetricTile
            icon="check-circle"
            label={t('completed')}
            value={String(stats.completed_trips ?? 0)}
          />
          <MetricTile
            icon="star"
            label={t('rating') || 'Rating'}
            value={Number(stats.rating_avg || 0).toFixed(1)}
          />
        </>
      ) : (
        <>
          <MetricTile icon="motorcycle" label={t('totalTrips')} value={String(stats.total_trips ?? 0)} />
          <MetricTile
            icon="check-circle"
            label={t('completed')}
            value={String(stats.completed_trips ?? 0)}
          />
          <MetricTile
            icon="route"
            label={t('totalDistance')}
            value={`${Number(stats.total_distance_km || 0).toFixed(1)} km`}
          />
        </>
      )}
    </View>
  ) : null;

  const listHeader = (
    <View style={[styles.top, isDesktop && styles.topDesktop]}>
      <View style={styles.hero}>
        <Text style={styles.heroTitle}>
          {isRider ? t('riderTripHistory') || t('rideHistory') : t('rideHistory')}
        </Text>
        <Text style={styles.heroSub}>
          {isRider ? t('riderHistoryHint') : t('passengerHistoryHint')}
        </Text>
      </View>

      {summary}

      <View style={styles.searchWrap}>
        <FontAwesome5 name="search" size={16} color={Colors.muted} solid />
        <TextInput
          style={styles.search}
          placeholder={
            isRider
              ? t('riderSearchHint') || 'Search passenger, phone, or place…'
              : t('autoSearchHint')
          }
          placeholderTextColor={Colors.muted}
          value={search}
          onChangeText={setSearch}
          returnKeyType="search"
        />
        {search ? (
          <TouchableOpacity onPress={() => setSearch('')} hitSlop={8}>
            <FontAwesome5 name="times-circle" size={16} color={Colors.muted} solid />
          </TouchableOpacity>
        ) : null}
      </View>

      <DateFilterBar
        t={t}
        period={period}
        onPeriod={(p) => {
          setPeriod(p);
          setPage(1);
        }}
        from={dateFrom}
        to={dateTo}
        onFrom={(v) => {
          setDateFrom(v);
          setPage(1);
        }}
        onTo={(v) => {
          setDateTo(v);
          setPage(1);
        }}
        lang={lang}
      />

      <ReportExportBar path={`/rides/mine/export${exportQuery}`} filename="genda-my-trips" />

      <View style={styles.segment}>
        {tabs.map((tab) => {
          const on = view === tab.key;
          return (
            <TouchableOpacity
              key={tab.key}
              style={[styles.segmentBtn, on && styles.segmentBtnOn]}
              onPress={() => setView(tab.key)}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
            >
              <FontAwesome5
                name={tab.icon}
                size={14}
                color={on ? Colors.primary : Colors.muted}
                solid
              />
              <Text style={[styles.segmentText, on && styles.segmentTextOn]} numberOfLines={1}>
                {tab.label}
              </Text>
            </TouchableOpacity>
          );
        })}
      </View>
    </View>
  );

  const empty = (
    <View style={styles.emptyBox}>
      <View style={styles.emptyIcon}>
        <FontAwesome5
          name={loadError ? 'exclamation-circle' : 'motorcycle'}
          size={22}
          color={loadError ? Colors.danger : Colors.primary}
          solid
        />
      </View>
      <Text style={styles.emptyTitle}>{loadError ? t('error') : t('noRidesYet')}</Text>
      <Text style={styles.emptySub}>
        {loadError
          ? loadError
          : isRider
            ? t('riderHistoryEmpty') || 'When you complete trips, they will show up here with earnings.'
            : t('passengerHistoryEmpty') || 'Book a moto and your trips will appear here.'}
      </Text>
    </View>
  );

  return (
    <View style={styles.container}>
      <AppHeader navigation={navigation} title={t('rideHistory')} />
      <WebPageFrame maxWidth={920}>
        {view === 'stats' && stats ? (
          <ScrollView
            contentContainerStyle={styles.pad}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(page)} />}
          >
            {listHeader}
            <Text style={styles.sectionTitle}>{t('myStats')}</Text>
            <View style={styles.statGrid}>
              <StatCard label={t('totalTrips')} value={stats.total_trips} />
              <StatCard label={t('completed')} value={stats.completed_trips} />
              <StatCard label={t('cancelled')} value={stats.cancelled_trips} />
              <StatCard
                label={t('totalDistance')}
                value={`${Number(stats.total_distance_km || 0).toFixed(1)} km`}
              />
              {isRider ? (
                <>
                  <StatCard
                    label={t('earnings') || 'Earnings'}
                    value={formatRwf(stats.total_fare_rwf ?? stats.total_earnings)}
                    highlight
                  />
                  <StatCard
                    label={t('rating') || 'Rating'}
                    value={Number(stats.rating_avg || 0).toFixed(1)}
                  />
                </>
              ) : (
                <>
                  <StatCard label={t('tripsThisWeek')} value={stats.trips_this_week} />
                  <StatCard label={t('tripsThisMonth')} value={stats.trips_this_month} />
                </>
              )}
              <StatCard label={t('placesVisited')} value={stats.places_visited} wide />
              <StatCard
                label={t('favoriteDestination')}
                value={stats.favorite_destination || '—'}
                wide
              />
            </View>

            {isRider && passengers.length ? (
              <>
                <Text style={[styles.sectionTitle, { marginTop: 8 }]}>{t('myPassengers')}</Text>
                {passengers.map((p) => (
                  <TouchableOpacity
                    key={p.id}
                    style={styles.contactCard}
                    onPress={() => callPhone(p.phone)}
                  >
                    <View style={styles.avatar}>
                      <Text style={styles.avatarText}>{initialOf(p.full_name)}</Text>
                    </View>
                    <View style={{ flex: 1 }}>
                      <Text style={styles.personName}>{p.full_name}</Text>
                      <Text style={styles.personMeta}>
                        {p.phone ? displayRwandaPhone(p.phone) : '—'} · {p.trips} {t('tripsCount')}
                      </Text>
                    </View>
                    <FontAwesome5 name="phone" size={16} color={Colors.primary} solid />
                  </TouchableOpacity>
                ))}
              </>
            ) : null}
          </ScrollView>
        ) : view === 'places' ? (
          <FlatList
            data={places}
            keyExtractor={(item, i) => `${item.place}-${i}`}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(page)} />}
            ListHeaderComponent={listHeader}
            contentContainerStyle={styles.pad}
            ListEmptyComponent={empty}
            renderItem={({ item, index }) => {
              const max = Math.max(...places.map((p) => Number(p.trips) || 0), 1);
              const pct = Math.round(((Number(item.trips) || 0) / max) * 100);
              return (
                <View style={styles.placeCard}>
                  <View style={styles.placeRank}>
                    <Text style={styles.placeRankText}>{index + 1}</Text>
                  </View>
                  <View style={{ flex: 1 }}>
                    <Text style={styles.placeName} numberOfLines={2}>
                      {item.place}
                    </Text>
                    <View style={styles.placeBarTrack}>
                      <View style={[styles.placeBarFill, { width: `${pct}%` }]} />
                    </View>
                    <Text style={styles.placeMeta}>
                      {item.trips} {t('trips')}
                    </Text>
                  </View>
                </View>
              );
            }}
          />
        ) : (
          <FlatList
            data={rides}
            keyExtractor={(item) => String(item.id)}
            refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => load(page)} />}
            ListHeaderComponent={listHeader}
            contentContainerStyle={styles.pad}
            ListEmptyComponent={empty}
            renderItem={({ item }) => (
              <TripCard
                item={item}
                isRider={isRider}
                t={t}
                lang={lang}
                onOpen={() =>
                  navigation.navigate('TrackRide', { rideId: item.id, viewOnly: true })
                }
                onCall={callPhone}
              />
            )}
            ListFooterComponent={
              <AdminPager
                page={page}
                pages={pages}
                total={total}
                limit={5}
                label={t('trips')}
                onChange={setPage}
              />
            }
          />
        )}
      </WebPageFrame>
    </View>
  );
}

function StatCard({ label, value, wide, highlight }) {
  return (
    <View style={[styles.statCard, wide && styles.statCardWide, highlight && styles.statCardHighlight]}>
      <Text style={styles.statCardLabel}>{label}</Text>
      <Text style={[styles.statCardValue, highlight && styles.statCardValueHighlight]} numberOfLines={2}>
        {String(value ?? '—')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  top: { paddingTop: 4 },
  topDesktop: { paddingTop: 0 },
  pad: { paddingHorizontal: 20, paddingTop: 100, paddingBottom: 48 },
  hero: { marginBottom: 14 },
  heroTitle: {
    fontSize: 22,
    fontWeight: '800',
    color: Colors.onSurface,
    letterSpacing: -0.3,
  },
  heroSub: {
    marginTop: 4,
    fontSize: 13,
    lineHeight: 18,
    color: Colors.muted,
    fontWeight: '500',
    maxWidth: 520,
  },
  viewOnlyHint: {
    marginTop: 8,
    fontSize: 12,
    lineHeight: 17,
    color: Colors.primary,
    fontWeight: '700',
    maxWidth: 520,
  },
  metricsRow: {
    flexDirection: 'row',
    gap: 10,
    marginBottom: 14,
  },
  metricTile: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingVertical: 12,
    paddingHorizontal: 10,
    ...elevation(1),
  },
  metricTileAccent: {
    backgroundColor: '#F0FDF4',
    borderColor: '#BBF7D0',
  },
  metricIcon: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  metricIconAccent: { backgroundColor: '#DCFCE7' },
  metricValue: {
    fontSize: 15,
    fontWeight: '800',
    color: Colors.onSurface,
  },
  metricValueAccent: { color: '#15803D' },
  metricLabel: {
    marginTop: 2,
    fontSize: 11,
    fontWeight: '600',
    color: Colors.muted,
  },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 14,
    height: 46,
    marginBottom: 10,
  },
  search: {
    flex: 1,
    fontSize: 14,
    color: Colors.onSurface,
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : null),
  },
  segment: {
    flexDirection: 'row',
    backgroundColor: Colors.surfaceContainer || '#F0F1F6',
    borderRadius: Radius.md,
    padding: 4,
    gap: 4,
    marginTop: 4,
    marginBottom: 6,
  },
  segmentBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingVertical: 10,
    borderRadius: 10,
  },
  segmentBtnOn: {
    backgroundColor: Colors.surface,
    ...elevation(1),
  },
  segmentText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.muted,
  },
  segmentTextOn: { color: Colors.primary },
  tripCard: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    padding: 16,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    ...elevation(1),
  },
  tripTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 12,
  },
  statusPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: Radius.pill,
    borderWidth: 1,
    maxWidth: '62%',
  },
  statusDot: { width: 7, height: 7, borderRadius: 4 },
  statusPillText: { fontSize: 11, fontWeight: '800', letterSpacing: 0.2 },
  tripWhen: { fontSize: 11, fontWeight: '600', color: Colors.muted },
  tripFareRow: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  fareCaption: { fontSize: 11, fontWeight: '600', color: Colors.muted, marginBottom: 2 },
  fareAmount: { fontSize: 22, fontWeight: '800', color: Colors.onSurface, letterSpacing: -0.4 },
  distBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: Colors.primarySoft,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: Radius.pill,
  },
  distText: { fontSize: 12, fontWeight: '800', color: Colors.primary },
  routeBlock: { flexDirection: 'row', gap: 12, marginBottom: 14 },
  routeRail: { width: 14, alignItems: 'center', paddingTop: 4 },
  routeDot: { width: 10, height: 10, borderRadius: 5, borderWidth: 2, borderColor: Colors.surface },
  routeDotPickup: { backgroundColor: Colors.primary },
  routeDotDrop: { backgroundColor: Colors.accent },
  routeLine: {
    flex: 1,
    width: 2,
    backgroundColor: Colors.border,
    marginVertical: 3,
    minHeight: 28,
  },
  routeCopy: { flex: 1, minWidth: 0 },
  routeStop: {},
  routeLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: Colors.muted,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    marginBottom: 2,
  },
  routeAddr: { fontSize: 14, fontWeight: '700', color: Colors.onSurface, lineHeight: 19 },
  personRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: Colors.background,
    borderRadius: Radius.md,
    padding: 10,
    marginBottom: 8,
  },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: { fontWeight: '800', color: Colors.primary, fontSize: 16 },
  personLabel: { fontSize: 10, fontWeight: '700', color: Colors.muted, textTransform: 'uppercase' },
  personName: { fontSize: 14, fontWeight: '800', color: Colors.onSurface },
  personMeta: { fontSize: 12, color: Colors.muted, marginTop: 2, fontWeight: '600' },
  callBtn: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
  },
  arriveRow: { flexDirection: 'row', alignItems: 'center', gap: 6, marginBottom: 6 },
  arriveText: { fontSize: 12, color: Colors.muted, fontWeight: '600', flex: 1 },
  tripFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    paddingTop: 10,
    marginTop: 4,
  },
  viewRoute: { fontSize: 12, fontWeight: '700', color: Colors.primary },
  emptyBox: { alignItems: 'center', paddingVertical: 48, paddingHorizontal: 24 },
  emptyIcon: {
    width: 56,
    height: 56,
    borderRadius: 18,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyTitle: { fontSize: 16, fontWeight: '800', color: Colors.onSurface },
  emptySub: {
    marginTop: 6,
    fontSize: 13,
    color: Colors.muted,
    textAlign: 'center',
    lineHeight: 19,
    maxWidth: 320,
  },
  sectionTitle: {
    fontSize: 13,
    fontWeight: '800',
    color: Colors.muted,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
    marginBottom: 10,
    marginTop: 4,
  },
  statGrid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 12 },
  statCard: {
    width: '48%',
    flexGrow: 1,
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 14,
    minWidth: 140,
  },
  statCardWide: { width: '100%' },
  statCardHighlight: { backgroundColor: '#F0FDF4', borderColor: '#BBF7D0' },
  statCardLabel: { fontSize: 11, fontWeight: '700', color: Colors.muted, marginBottom: 6 },
  statCardValue: { fontSize: 18, fontWeight: '800', color: Colors.onSurface },
  statCardValueHighlight: { color: '#15803D' },
  contactCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 12,
    marginBottom: 8,
  },
  placeCard: {
    flexDirection: 'row',
    gap: 12,
    backgroundColor: Colors.surface,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 14,
    marginBottom: 10,
    ...elevation(1),
  },
  placeRank: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeRankText: { fontWeight: '800', color: Colors.primary, fontSize: 13 },
  placeName: { fontWeight: '800', fontSize: 14, color: Colors.onSurface, marginBottom: 8 },
  placeBarTrack: {
    height: 6,
    borderRadius: 3,
    backgroundColor: Colors.border,
    overflow: 'hidden',
    marginBottom: 6,
  },
  placeBarFill: { height: '100%', backgroundColor: Colors.primary, borderRadius: 3 },
  placeMeta: { fontSize: 12, fontWeight: '700', color: Colors.muted },
});
