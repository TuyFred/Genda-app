import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  RefreshControl,
  Alert,
  TextInput,
  ActivityIndicator,
  Image,
} from 'react-native';
import { useFocusEffect } from '@react-navigation/native';
import { FontAwesome5 } from '@expo/vector-icons';
import MapView, { Marker, Polyline } from '../components/MapView';
import AppHeader from '../components/AppHeader';
import { adminApi, rideApi } from '../services/api';
import { Colors } from '../constants/brand';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { rideStatusLabel, rideStatusColor } from '../utils/rideStatus';
import { RWANDA_OVERVIEW } from '../constants/theme';
import { ADMIN_PAGE_SIZE } from '../constants/admin';
import { mediaUrl } from '../utils/media';
import { riderDocumentItems, missingRequiredDocs } from '../utils/riderDocs';
import PhotoViewer from '../components/PhotoViewer';
import DocumentThumb from '../components/DocumentThumb';
import { getSocket } from '../services/socket';
import { getPhoneGps } from '../utils/gps';
import AdminPager from '../components/admin/AdminPager';
import AdminUserForm from '../components/admin/AdminUserForm';
import AdminHistoryModal from '../components/admin/AdminHistoryModal';
import AdminRideDetailModal from '../components/admin/AdminRideDetailModal';
import AdminFreeModal from '../components/admin/AdminFreeModal';
import { displayRwandaPhone } from '../utils/phone';
import { openWhatsAppToNumber, shareText } from '../utils/whatsapp';
import AdminMessagesPanel from '../components/admin/AdminMessagesPanel';
import DateFilterBar from '../components/DateFilterBar';
import ReportExportBar from '../components/ReportExportBar';
import { previewFare, FARE_PREVIEW_KMS } from '../utils/fare';
import AdminSideNav from '../components/admin/AdminSideNav';
import { useWebLayout } from '../hooks/useWebLayout';

const MAP_COLORS = {
  green: '#22C55E',
  blue: '#3B82F6',
  yellow: '#EAB308',
  orange: '#F97316',
  gray: '#6B7280',
};

function isValidCoord(lat, lng) {
  const a = Number(lat);
  const b = Number(lng);
  return Number.isFinite(a) && Number.isFinite(b) && Math.abs(a) <= 90 && Math.abs(b) <= 180;
}

function toCoord(lat, lng) {
  if (!isValidCoord(lat, lng)) return null;
  return { latitude: Number(lat), longitude: Number(lng) };
}

/** Normalize route arrays from API (lat/lng objects or GeoJSON pairs). */
function normalizeRoutePoints(raw) {
  if (!Array.isArray(raw) || !raw.length) return [];
  return raw
    .map((p) => {
      if (Array.isArray(p) && p.length >= 2) return toCoord(p[1], p[0]);
      if (p && typeof p === 'object') {
        return toCoord(p.latitude ?? p.lat, p.longitude ?? p.lng ?? p.lon);
      }
      return null;
    })
    .filter(Boolean);
}

function tripStatusLineColor(tr) {
  if (tr?.ended || tr?.status === 'completed') return '#64748B';
  if (tr?.status === 'in_progress') return '#3B82F6';
  if (tr?.status === 'accepted' || tr?.status === 'rider_arrived') return '#F59E0B';
  if (tr?.status === 'requested') return Colors.primary;
  return Colors.primary;
}

export default function AdminDashboardScreen({ navigation, route }) {
  const { user, logout } = useAuth();
  const { t, lang } = useLanguage();
  const { isDesktop } = useWebLayout();
  const TABS = [
    { key: 'Overview', label: t('overview') },
    { key: 'Users', label: t('users') },
    { key: 'Riders', label: t('riders') },
    { key: 'Verify', label: t('verification') },
    { key: 'Messages', label: t('messages') },
    { key: 'Payments', label: t('paymentsTab') },
    { key: 'Plans', label: t('plans') },
    { key: 'Live', label: t('liveMap') },
    { key: 'Trips', label: t('liveTrips') },
    { key: 'Rides', label: t('rideHistory') },
    { key: 'Reviews', label: t('reviews') },
    { key: 'Reports', label: t('reports') },
    { key: 'SOS', label: t('complaintsSos') },
    { key: 'Pricing', label: t('pricing') },
  ];
  const [tab, setTab] = useState(route?.params?.initialTab || 'Overview');
  const liveFitDone = useRef(false);

  useEffect(() => {
    const next = route?.params?.initialTab;
    if (next && next !== tab) {
      setTab(next);
      liveFitDone.current = false;
    }
  }, [route?.params?.initialTab]);
  const [loading, setLoading] = useState(true);
  const [stats, setStats] = useState(null);
  const [users, setUsers] = useState([]);
  const [riders, setRiders] = useState([]);
  const [editRequests, setEditRequests] = useState([]);
  const [rides, setRides] = useState([]);
  const [liveRiders, setLiveRiders] = useState([]);
  const [liveTrips, setLiveTrips] = useState([]);
  const [recentEnded, setRecentEnded] = useState([]);
  const [liveFleetFilter, setLiveFleetFilter] = useState('online'); // online | free | busy | offline | pending | all
  const [liveTripBoard, setLiveTripBoard] = useState('live'); // live | booked | on_trip | ended
  const [liveOnlineCount, setLiveOnlineCount] = useState(0);
  const [liveOfflineCount, setLiveOfflineCount] = useState(0);
  const [liveFreeCount, setLiveFreeCount] = useState(0);
  const [liveBusyCount, setLiveBusyCount] = useState(0);
  const [liveBookedCount, setLiveBookedCount] = useState(0);
  const [liveOnTripCount, setLiveOnTripCount] = useState(0);
  const [liveEndedCount, setLiveEndedCount] = useState(0);
  const [livePendingOffers, setLivePendingOffers] = useState(0);
  const [liveNeedsGpsCount, setLiveNeedsGpsCount] = useState(0);
  const [liveOnDutyGpsCount, setLiveOnDutyGpsCount] = useState(0);
  const [alerts, setAlerts] = useState([]);
  const [complaints, setComplaints] = useState([]);
  const [pricing, setPricing] = useState(null);
  const [payments, setPayments] = useState([]);
  const [paymentSettings, setPaymentSettings] = useState({
    momoNumber: '',
    momoCode: '',
    momoName: '',
    bankAccount: '',
    bankName: '',
    instructions: '',
  });
  const [savingPaymentSettings, setSavingPaymentSettings] = useState(false);
  const [reviews, setReviews] = useState([]);
  const [plans, setPlans] = useState([]);
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [search, setSearch] = useState('');
  const [q, setQ] = useState('');
  const [dateFrom, setDateFrom] = useState('');
  const [dateTo, setDateTo] = useState('');
  const [period, setPeriod] = useState('all');
  const [roleFilter, setRoleFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState(null);
  const [historyId, setHistoryId] = useState(null);
  const [rideDetailId, setRideDetailId] = useState(null);
  const [rideFolders, setRideFolders] = useState({ completed: 0, incomplete: 0, all: 0 });
  const [planForm, setPlanForm] = useState({
    name: '',
    amount: '2000',
    duration_days: '30',
    audience: 'rider',
    description: '',
  });
  const [viewDoc, setViewDoc] = useState(null);
  const [freeTarget, setFreeTarget] = useState(null);
  const [adminGps, setAdminGps] = useState(null);
  const liveMapRef = useRef(null);
  const listScrollRef = useRef(null);
  const [priceForm, setPriceForm] = useState({
    base_fare: '0',
    per_km: '59.28',
    per_km_intercity: '41.58',
    minimum_fare: '500',
    short_trip_km: '2',
    short_trip_fare: '500',
    night_fee_percent: '5',
    max_fare: '8000',
    night_start_hour: '1',
    night_end_hour: '5',
  });

  const applyPage = (data = {}, requestedPage = page) => {
    const limit = Number(data.limit) || ADMIN_PAGE_SIZE;
    const nextTotal = Number(data.total) || 0;
    const nextPages = Math.max(1, Math.ceil(nextTotal / limit) || 1);
    const nextPage = Math.min(
      nextPages,
      Math.max(1, Number(data.page != null ? data.page : requestedPage) || 1)
    );
    setTotal(nextTotal);
    setPages(nextPages);
    if (nextPage !== page) setPage(nextPage);
  };

  const listParams = (nextPage) => ({
    page: nextPage,
    limit: ADMIN_PAGE_SIZE,
    q: q || undefined,
    from: dateFrom || undefined,
    to: dateTo || undefined,
    period: !dateFrom && !dateTo && period !== 'all' ? period : undefined,
  });

  const loadStats = async () => {
    const dash = await adminApi.dashboard();
    setStats(dash.data.data);
    const p = await adminApi.pricing();
    const pr = p.data.data.pricing;
    setPricing(pr);
    if (pr) {
      setPriceForm({
        base_fare: String(pr.base_fare ?? 0),
        per_km: String(pr.per_km ?? 59.28),
        per_km_intercity: String(pr.per_km_intercity ?? 41.58),
        minimum_fare: String(pr.minimum_fare ?? 500),
        short_trip_km: String(pr.short_trip_km ?? 2),
        short_trip_fare: String(pr.short_trip_fare ?? 500),
        night_fee_percent: String(pr.night_fee_percent ?? 5),
        max_fare: String(pr.max_fare ?? 8000),
        night_start_hour: String(pr.night_start_hour ?? 1),
        night_end_hour: String(pr.night_end_hour ?? 5),
      });
    }
  };

  const loadTab = async (nextPage = page) => {
    setLoading(true);
    try {
      if (tab === 'Overview' || tab === 'Reports') {
        await loadStats();
        applyPage({ page: 1, pages: 1, total: 0 }, 1);
        return;
      }
      if (tab === 'Users') {
        const { data } = await adminApi.users({ ...listParams(nextPage), role: roleFilter });
        setUsers(data.data.users || []);
        applyPage(data.data, nextPage);
        return;
      }
      if (tab === 'Riders' || tab === 'Verify') {
        const { data } = await adminApi.riders({
          ...listParams(nextPage),
          verified: tab === 'Verify' ? '0' : undefined,
        });
        setRiders(data.data.riders || []);
        applyPage(data.data, nextPage);
        if (tab === 'Verify') {
          try {
            const extra = await adminApi.riders({ page: 1, limit: 50, edit_requested: 1 });
            setEditRequests(extra.data.data.riders || []);
          } catch {
            setEditRequests([]);
          }
        }
        return;
      }
      if (tab === 'Messages') {
        applyPage({ page: 1, pages: 1, total: 0 }, 1);
        return;
      }
      if (tab === 'Payments') {
        const [paymentsRes, settingsRes] = await Promise.all([
          adminApi.subscriptionPayments(statusFilter === 'all' ? 'all' : statusFilter, {
            ...listParams(nextPage),
          }),
          adminApi.paymentSettings().catch(() => null),
        ]);
        setPayments(paymentsRes.data.data.payments || []);
        applyPage(paymentsRes.data.data, nextPage);
        if (settingsRes?.data?.data?.payment) {
          setPaymentSettings(settingsRes.data.data.payment);
        }
        return;
      }
      if (tab === 'Plans') {
        const { data } = await adminApi.plans(listParams(nextPage));
        setPlans(data.data.plans || []);
        applyPage(data.data, nextPage);
        return;
      }
      if (tab === 'Live') {
        const live = await adminApi.live();
        const riders = live.data.data.riders || [];
        const trips = live.data.data.live_trips || [];
        setLiveRiders(riders);
        setLiveTrips(trips);
        setRecentEnded(live.data.data.recent_ended || []);
        setLiveOnlineCount(Number(live.data.data.online_count || riders.filter((r) => Number(r.is_online) === 1).length));
        setLiveOfflineCount(
          Number(
            live.data.data.offline_count ??
              riders.filter((r) => Number(r.is_online) !== 1).length
          )
        );
        setLiveFreeCount(
          Number(
            live.data.data.free_count ??
              riders.filter((r) => Number(r.is_online) === 1 && (r.free || r.map_status === 'available')).length
          )
        );
        setLiveBusyCount(
          Number(
            live.data.data.busy_count ??
              riders.filter((r) => Number(r.is_online) === 1 && r.busy).length
          )
        );
        setLiveBookedCount(Number(live.data.data.booked_count || trips.filter((tr) => tr.status === 'requested').length));
        setLiveOnTripCount(
          Number(
            live.data.data.on_trip_count ||
              trips.filter((tr) => ['accepted', 'rider_arrived', 'in_progress'].includes(tr.status)).length
          )
        );
        setLiveEndedCount(Number(live.data.data.ended_count || (live.data.data.recent_ended || []).length));
        setLivePendingOffers(
          Number(live.data.data.pending_offers ?? trips.filter((tr) => tr.unanswered).length)
        );
        setLiveNeedsGpsCount(Number(live.data.data.needs_gps_count || 0));
        setLiveOnDutyGpsCount(
          Number(
            live.data.data.on_duty_with_gps ??
              riders.filter((r) => Number(r.is_online) === 1 && r.has_gps).length
          )
        );
        const n = Math.max(riders.length, trips.length);
        applyPage(
          {
            page: nextPage,
            limit: ADMIN_PAGE_SIZE,
            total: n,
            pages: Math.max(1, Math.ceil(n / ADMIN_PAGE_SIZE) || 1),
          },
          nextPage
        );
        return;
      }
      if (tab === 'Trips') {
        const { data } = await adminApi.rides({ ...listParams(nextPage), status: 'live' });
        setRides(data.data.rides || []);
        applyPage(data.data, nextPage);
        return;
      }
      if (tab === 'Rides') {
        const { data } = await adminApi.rides({
          ...listParams(nextPage),
          status: statusFilter,
        });
        setRides(data.data.rides || []);
        if (data.data.folders) setRideFolders(data.data.folders);
        applyPage(data.data, nextPage);
        return;
      }
      if (tab === 'Reviews') {
        const { data } = await adminApi.reviews(listParams(nextPage));
        setReviews(data.data.reviews || []);
        applyPage(data.data, nextPage);
        return;
      }
      if (tab === 'SOS') {
        const [sos, comps] = await Promise.all([
          adminApi.sos(listParams(nextPage)),
          adminApi.complaints(listParams(nextPage)),
        ]);
        setAlerts(sos.data.data.alerts || []);
        setComplaints(comps.data.data.complaints || []);
        applyPage(sos.data.data, nextPage);
        return;
      }
      if (tab === 'Pricing') await loadStats();
    } catch (err) {
      Alert.alert(t('adminDashboard'), err?.response?.data?.message || err.message);
    } finally {
      setLoading(false);
    }
  };

  const load = () => loadTab(page);

  useFocusEffect(
    useCallback(() => {
      loadStats().catch(() => {});
    }, [])
  );

  useEffect(() => {
    const id = setTimeout(() => {
      setQ(search.trim());
      setPage((p) => (p === 1 ? p : 1));
    }, 280);
    return () => clearTimeout(id);
  }, [search]);

  useEffect(() => {
    loadTab(page);
  }, [tab, page, roleFilter, statusFilter, q, dateFrom, dateTo, period]);

  useEffect(() => {
    getPhoneGps().then((gps) => {
      if (gps.ok) setAdminGps(gps.coords);
    });
  }, []);

  useEffect(() => {
    if (tab !== 'Live') {
      liveFitDone.current = false;
      return undefined;
    }
    const tick = async () => {
      try {
        const live = await adminApi.live();
        setLiveRiders(live.data.data.riders || []);
        setLiveTrips(live.data.data.live_trips || []);
        setRecentEnded(live.data.data.recent_ended || []);
        setLiveOnlineCount(
          Number(
            live.data.data.online_count ||
              (live.data.data.riders || []).filter((r) => Number(r.is_online) === 1).length
          )
        );
        setLiveOfflineCount(Number(live.data.data.offline_count || 0));
        setLiveFreeCount(Number(live.data.data.free_count || 0));
        setLiveBusyCount(Number(live.data.data.busy_count || 0));
        setLiveBookedCount(Number(live.data.data.booked_count || 0));
        setLiveOnTripCount(Number(live.data.data.on_trip_count || 0));
        setLiveEndedCount(Number(live.data.data.ended_count || 0));
        setLivePendingOffers(Number(live.data.data.pending_offers || 0));
        setLiveNeedsGpsCount(Number(live.data.data.needs_gps_count || 0));
        setLiveOnDutyGpsCount(Number(live.data.data.on_duty_with_gps || 0));
      } catch {
        /* ignore */
      }
    };
    const id = setInterval(tick, isDesktop ? 4000 : 8000);
    const socket = getSocket();
    const onLoc = (p) => {
      if (!p?.rider_id || p.lat == null || p.lng == null) return;
      setLiveRiders((prev) => {
        const idx = prev.findIndex((r) => String(r.rider_id) === String(p.rider_id));
        if (idx < 0) {
          tick();
          return prev;
        }
        const next = [...prev];
        next[idx] = {
          ...next[idx],
          current_lat: p.lat,
          current_lng: p.lng,
          last_location_at: p.recorded_at || p.at || new Date().toISOString(),
          location_age_seconds: 0,
          location_freshness: 'live',
          has_gps: true,
          needs_gps: false,
          is_online: p.is_online != null ? (p.is_online ? 1 : 0) : next[idx].is_online,
        };
        return next;
      });
    };
    const onStatus = (p) => {
      if (!p?.rider_id) return;
      setLiveRiders((prev) => {
        const idx = prev.findIndex((r) => String(r.rider_id) === String(p.rider_id));
        if (idx < 0) {
          tick();
          return prev;
        }
        const next = [...prev];
        const online = !!p.is_online;
        next[idx] = {
          ...next[idx],
          is_online: online ? 1 : 0,
          map_status: online ? next[idx].map_status || 'available' : 'offline',
          color: online ? (next[idx].color === 'gray' ? 'green' : next[idx].color) : 'gray',
          current_lat: p.lat != null ? p.lat : next[idx].current_lat,
          current_lng: p.lng != null ? p.lng : next[idx].current_lng,
        };
        setLiveOnlineCount(next.filter((r) => Number(r.is_online) === 1).length);
        setLiveOfflineCount(next.filter((r) => Number(r.is_online) !== 1).length);
        return next;
      });
    };
    const onPassengerLoc = (p) => {
      if (!p?.ride_id || p.lat == null || p.lng == null) return;
      setLiveTrips((prev) => {
        const idx = prev.findIndex((r) => String(r.id) === String(p.ride_id));
        if (idx < 0) return prev;
        const next = [...prev];
        next[idx] = {
          ...next[idx],
          passenger_lat: p.lat,
          passenger_lng: p.lng,
          passenger_location_at: p.at || new Date().toISOString(),
        };
        return next;
      });
    };
    socket.on('rider:location', onLoc);
    socket.on('rider:status', onStatus);
    socket.on('passenger:location', onPassengerLoc);
    socket.on('ride:updated', tick);
    return () => {
      clearInterval(id);
      socket.off('rider:location', onLoc);
      socket.off('rider:status', onStatus);
      socket.off('passenger:location', onPassengerLoc);
      socket.off('ride:updated', tick);
    };
  }, [tab, isDesktop]);

  useEffect(() => {
    if (tab !== 'Live') return;
    const coords = [];
    liveRiders.forEach((r) => {
      if (Number(r.is_online) !== 1) return;
      const c = toCoord(r.current_lat, r.current_lng);
      if (c) coords.push(c);
    });
    liveTrips.forEach((tr) => {
      const a = toCoord(tr.pickup_lat, tr.pickup_lng);
      const b = toCoord(tr.dropoff_lat, tr.dropoff_lng);
      if (a) coords.push(a);
      if (b) coords.push(b);
    });
    if (!coords.length) {
      liveRiders.forEach((r) => {
        const c = toCoord(r.current_lat, r.current_lng);
        if (c) coords.push(c);
      });
    }
    if (!coords.length || !liveMapRef.current) return;
    if (liveFitDone.current) return;
    liveFitDone.current = true;
    const timer = setTimeout(() => {
      if (coords.length === 1 && liveMapRef.current?.animateToRegion) {
        liveMapRef.current.animateToRegion({
          ...coords[0],
          latitudeDelta: 0.04,
          longitudeDelta: 0.04,
        });
      } else if (liveMapRef.current?.fitToCoordinates) {
        liveMapRef.current.fitToCoordinates(coords, {
          edgePadding: { top: 56, right: 56, bottom: 56, left: 56 },
          animated: true,
        });
      }
    }, 350);
    return () => clearTimeout(timer);
  }, [tab, liveRiders, liveTrips]);

  const fitAllOnDuty = () => {
    const coords = [];
    liveRiders.forEach((r) => {
      if (Number(r.is_online) !== 1) return;
      const c = toCoord(r.current_lat, r.current_lng);
      if (c) coords.push(c);
    });
    liveTrips.forEach((tr) => {
      const a = toCoord(tr.pickup_lat, tr.pickup_lng);
      const b = toCoord(tr.dropoff_lat, tr.dropoff_lng);
      if (a) coords.push(a);
      if (b) coords.push(b);
      const rider = liveRiders.find((x) => String(x.rider_id) === String(tr.rider_id));
      const rc = rider ? toCoord(rider.current_lat, rider.current_lng) : null;
      if (rc) coords.push(rc);
    });
    if (!coords.length) {
      Alert.alert(t('liveMap'), t('noOnDutyGps'));
      return;
    }
    if (coords.length === 1) {
      liveMapRef.current?.animateToRegion?.({
        ...coords[0],
        latitudeDelta: 0.04,
        longitudeDelta: 0.04,
      });
    } else {
      liveMapRef.current?.fitToCoordinates?.(coords, {
        edgePadding: { top: 56, right: 56, bottom: 56, left: 56 },
        animated: true,
      });
    }
  };

  const forceOffline = (rider) => {
    const riderId = rider.rider_id ?? rider.id;
    Alert.alert(
      t('forceOffline'),
      t('forceOfflineConfirm', { name: rider.full_name || t('motoRider') }),
      [
        { text: t('close'), style: 'cancel' },
        {
          text: t('forceOffline'),
          style: 'destructive',
          onPress: () =>
            run(async () => {
              await adminApi.forceRiderOffline(riderId);
              setLiveRiders((prev) =>
                prev.map((r) =>
                  String(r.rider_id) === String(riderId)
                    ? {
                        ...r,
                        is_online: 0,
                        on_duty: false,
                        free: false,
                        busy: false,
                        map_status: 'offline',
                        color: 'gray',
                        needs_gps: false,
                      }
                    : r
                )
              );
            }),
        },
      ]
    );
  };

  const forceOnline = (rider) => {
    const riderId = rider.rider_id ?? rider.id;
    Alert.alert(
      t('forceOnline'),
      t('forceOnlineConfirm', { name: rider.full_name || t('motoRider') }),
      [
        { text: t('close'), style: 'cancel' },
        {
          text: t('forceOnline'),
          onPress: () =>
            run(async () => {
              const { data } = await adminApi.forceRiderOnline(riderId, {
                lat: Number.isFinite(Number(rider.current_lat)) ? Number(rider.current_lat) : undefined,
                lng: Number.isFinite(Number(rider.current_lng)) ? Number(rider.current_lng) : undefined,
              });
              const payload = data?.data || {};
              const fresh = payload.rider;
              const visible = !!payload.visible_to_passengers && !payload.needs_gps;
              setLiveRiders((prev) => {
                const exists = prev.some((r) => String(r.rider_id) === String(riderId));
                const patch = {
                  ...(fresh || {}),
                  rider_id: fresh?.rider_id || riderId,
                  is_online: 1,
                  on_duty: true,
                  free: visible,
                  busy: false,
                  map_status: visible ? 'available' : 'needs_gps',
                  color: visible ? 'green' : 'yellow',
                  needs_gps: !!payload.needs_gps,
                  has_gps: visible,
                };
                if (!exists && fresh) {
                  return [patch, ...prev];
                }
                return prev.map((r) =>
                  String(r.rider_id) === String(riderId) ? { ...r, ...patch } : r
                );
              });
              if (payload.needs_gps) {
                Alert.alert(t('forceOnline'), t('forceOnlineNeedsGps'));
              } else {
                Alert.alert(t('forceOnline'), data?.message || t('forceOnlineOk'));
              }
            }),
        },
      ]
    );
  };

  const adminCancelTrip = (trip) => {
    Alert.alert(t('cancelTrip'), t('adminCancelTripConfirm', { id: trip.id }), [
      { text: t('close'), style: 'cancel' },
      {
        text: t('cancelTrip'),
        style: 'destructive',
        onPress: () =>
          run(async () => {
            await rideApi.updateStatus(trip.id, 'cancelled');
            setLiveTrips((prev) => prev.filter((x) => String(x.id) !== String(trip.id)));
          }),
      },
    ]);
  };

  if (!user || !['admin', 'manager'].includes(user.role)) {
    return (
      <View style={styles.root}>
        <AppHeader navigation={navigation} title={t('adminDashboard')} />
        <Text style={styles.denied}>{t('adminAccessOnly')}</Text>
      </View>
    );
  }

  const pendingRiders = riders.filter((r) => !r.is_verified);

  const canGrantFree = user.role === 'admin' || user.role === 'manager';

  const run = async (fn) => {
    try {
      await fn();
      load();
    } catch (err) {
      Alert.alert(t('error'), err?.response?.data?.message || err.message);
    }
  };

  const resetUserPwd = (id, name, phone, email) => {
    Alert.alert(t('resetPasswordTitle'), t('resetPasswordConfirm', { name }), [
      { text: t('close'), style: 'cancel' },
      {
        text: t('resetAndSend'),
        onPress: async () => {
          try {
            const { data } = await adminApi.resetUserPassword(id);
            const pw = data?.data?.temporary_password;
            const body = t('newPasswordCopy', {
              password: pw,
              email: data?.data?.email || email || t('email'),
              phone: displayRwandaPhone(data?.data?.phone || phone) || phone || '',
              sent: data?.data?.sent_email ? t('passwordEmailed') : t('passwordNotEmailed'),
            });
            Alert.alert(t('newPasswordSent'), body, [
              {
                text: t('sendWhatsApp'),
                onPress: () =>
                  openWhatsAppToNumber(
                    data?.data?.phone || phone,
                    t('passwordWhatsApp', { name, password: pw })
                  ),
              },
              { text: t('sharePassword'), onPress: () => shareText(body) },
              { text: t('close') },
            ]);
          } catch (err) {
            Alert.alert(t('error'), err?.response?.data?.message || err.message);
          }
        },
      },
    ]);
  };

  const removeFree = (id, name, riderId) => {
    Alert.alert(t('removeFree'), name, [
      { text: t('close'), style: 'cancel' },
      {
        text: t('removeFree'),
        onPress: () =>
          run(() => adminApi.setFreeAccess(id, false, { user_id: id, rider_id: riderId })),
      },
    ]);
  };

  const confirmDelete = (id, name) => {
    Alert.alert(t('deleteUser'), name, [
      { text: t('close'), style: 'cancel' },
      {
        text: t('delete'),
        style: 'destructive',
        onPress: () => run(() => adminApi.deleteUser(id)),
      },
    ]);
  };

  const TRIP_STATUSES = [
    'all',
    'completed',
    'incomplete',
    'requested',
    'accepted',
    'rider_arrived',
    'in_progress',
    'cancelled',
    'no_rider',
  ];

  const needle = q.toLowerCase();
  const liveRiderRows = liveRiders
    .filter((r) => {
      if (liveFleetFilter === 'online' && Number(r.is_online) !== 1) return false;
      if (liveFleetFilter === 'offline' && Number(r.is_online) === 1) return false;
      if (liveFleetFilter === 'free' && !(Number(r.is_online) === 1 && (r.free || r.map_status === 'available'))) {
        return false;
      }
      if (
        liveFleetFilter === 'busy' &&
        !(Number(r.is_online) === 1 && (r.busy || ['on_trip', 'approaching', 'offer_pending'].includes(r.map_status)))
      ) {
        return false;
      }
      if (liveFleetFilter === 'pending' && r.map_status !== 'offer_pending') return false;
      if (liveFleetFilter === 'needs_gps' && !r.needs_gps) return false;
      if (!needle) return true;
      return `${r.full_name} ${r.phone || ''} ${r.plate_number || ''} ${r.map_status || ''}`
        .toLowerCase()
        .includes(needle);
    })
    .sort((a, b) => {
      // Offline board: most recent GPS first so admins see last known location clearly
      if (liveFleetFilter !== 'offline') return 0;
      const ta = a.last_location_at ? new Date(a.last_location_at).getTime() : 0;
      const tb = b.last_location_at ? new Date(b.last_location_at).getTime() : 0;
      return tb - ta;
    });
  const mapRiders = liveRiders.filter((r) => {
    if (!isValidCoord(r.current_lat, r.current_lng)) return false;
    if (liveFleetFilter === 'online' && Number(r.is_online) !== 1) return false;
    if (liveFleetFilter === 'offline' && Number(r.is_online) === 1) return false;
    if (liveFleetFilter === 'free' && !(Number(r.is_online) === 1 && (r.free || r.map_status === 'available'))) {
      return false;
    }
    if (
      liveFleetFilter === 'busy' &&
      !(Number(r.is_online) === 1 && (r.busy || ['on_trip', 'approaching', 'offer_pending'].includes(r.map_status)))
    ) {
      return false;
    }
    if (liveFleetFilter === 'pending' && r.map_status !== 'offer_pending') return false;
    if (liveFleetFilter === 'needs_gps') return false;
    return true;
  });
  const boardSource =
    liveTripBoard === 'ended' ? recentEnded : liveTrips;
  const liveTripRows = boardSource.filter((r) => {
    if (liveTripBoard === 'booked' && r.status !== 'requested') return false;
    if (
      liveTripBoard === 'on_trip' &&
      !['accepted', 'rider_arrived', 'in_progress'].includes(r.status)
    ) {
      return false;
    }
    if (liveTripBoard === 'ended' && !['completed', 'cancelled', 'no_rider'].includes(r.status)) {
      return false;
    }
    if (liveFleetFilter === 'pending' && !r.unanswered && r.request_label !== 'waiting_reply') {
      return false;
    }
    if (!needle) return true;
    return `${r.passenger_name} ${r.rider_name || ''} ${r.pickup_address || ''} ${r.dropoff_address || ''} ${r.id} ${r.request_label || ''}`
      .toLowerCase()
      .includes(needle);
  });
  /** Map trip overlays follow the active trip board filter. */
  const mapTrips = liveTripRows;
  const liveListTotal = Math.max(liveRiderRows.length, liveTripRows.length);
  const livePages = Math.max(1, Math.ceil(liveListTotal / ADMIN_PAGE_SIZE) || 1);
  const liveSlice = liveRiderRows.slice((page - 1) * ADMIN_PAGE_SIZE, page * ADMIN_PAGE_SIZE);
  const liveTripSlice = liveTripRows.slice((page - 1) * ADMIN_PAGE_SIZE, page * ADMIN_PAGE_SIZE);

  const formatLastSeen = (r) => {
    if (!r?.last_location_at) return t('locationNever');
    const age = r.location_age_seconds != null ? Number(r.location_age_seconds) : null;
    if (age != null && !Number.isNaN(age)) {
      if (age < 60) return t('locationLive');
      if (age < 3600) return t('locationMinutesAgo', { n: Math.max(1, Math.round(age / 60)) });
      if (age < 86400) return t('locationHoursAgo', { n: Math.max(1, Math.round(age / 3600)) });
    }
    try {
      return new Date(r.last_location_at).toLocaleString();
    } catch {
      return t('locationNever');
    }
  };

  /** Careful Kigali date/time for admin trip timeline */
  const formatTripWhen = (value) => {
    if (!value) return '—';
    try {
      return new Date(value).toLocaleString('en-GB', {
        timeZone: 'Africa/Kigali',
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      });
    } catch {
      return String(value);
    }
  };

  const goPage = (next) => {
    const n = Math.max(1, Number(next) || 1);
    if (n !== page) setPage(n);
    requestAnimationFrame(() => {
      listScrollRef.current?.scrollTo?.({ y: 0, animated: true });
    });
  };

  const pager = (label, extra = {}) => (
    <AdminPager
      page={extra.page ?? page}
      pages={extra.pages ?? pages}
      total={extra.total ?? total}
      limit={ADMIN_PAGE_SIZE}
      label={label}
      onChange={goPage}
    />
  );

  const selectTab = (key) => {
    setTab(key);
    setPage(1);
    setPages(1);
    setTotal(0);
    setSearch('');
  };

  return (
    <View style={[styles.root, isDesktop && styles.rootDesktop]}>
      {!isDesktop ? <AppHeader navigation={navigation} title={t('adminDashboard')} /> : null}
      {isDesktop ? (
        <AdminSideNav
          tabs={TABS}
          active={tab}
          onSelect={selectTab}
          user={user}
          stats={stats}
          t={t}
          onRefresh={load}
          onBack={() => navigation.goBack()}
          onLogout={logout}
        />
      ) : null}
      <ScrollView
        ref={listScrollRef}
        style={styles.mainScroll}
        contentContainerStyle={[
          styles.content,
          styles.contentWide,
          isDesktop && styles.contentDesktop,
        ]}
        refreshControl={<RefreshControl refreshing={loading} onRefresh={load} />}
        nestedScrollEnabled
        keyboardShouldPersistTaps="handled"
      >
        {!isDesktop ? (
          <View style={styles.hero}>
            <View style={styles.heroTop}>
              <View>
                <Text style={styles.kicker}>{t('operationsCentre')}</Text>
                <Text style={styles.hello}>{user.full_name}</Text>
              </View>
              <View style={{ alignItems: 'flex-end', gap: 8 }}>
                <View style={styles.rolePill}>
                  <Text style={styles.rolePillText}>
                    {user.role === 'admin' ? t('superAdmin') : t('manager')}
                  </Text>
                </View>
                <TouchableOpacity onPress={logout} hitSlop={8}>
                  <Text style={{ color: Colors.danger, fontWeight: '800', fontSize: 13 }}>
                    {t('signOut')}
                  </Text>
                </TouchableOpacity>
              </View>
            </View>
            {stats ? (
              <View style={styles.heroStats}>
                <View style={styles.heroStat}>
                  <Text style={styles.heroStatVal}>{stats.online_riders || 0}</Text>
                  <Text style={styles.heroStatLbl}>{t('online')}</Text>
                </View>
                <View style={styles.heroStatDivider} />
                <View style={styles.heroStat}>
                  <Text style={styles.heroStatVal}>{stats.pending_verifications || 0}</Text>
                  <Text style={styles.heroStatLbl}>{t('pending')}</Text>
                </View>
                <View style={styles.heroStatDivider} />
                <View style={styles.heroStat}>
                  <Text style={styles.heroStatVal}>{stats.rides?.total_rides || 0}</Text>
                  <Text style={styles.heroStatLbl}>{t('rides')}</Text>
                </View>
              </View>
            ) : null}
          </View>
        ) : (
          <View style={styles.deskHead}>
            <View>
              <Text style={styles.deskKicker}>{t('operationsCentre')}</Text>
              <Text style={styles.deskTitle}>
                {TABS.find((x) => x.key === tab)?.label || t('adminDashboard')}
              </Text>
            </View>
            <TouchableOpacity style={styles.deskRefresh} onPress={load}>
              <FontAwesome5 name="sync" size={11} color={Colors.primary} />
              <Text style={styles.deskRefreshText}>{t('refresh')}</Text>
            </TouchableOpacity>
          </View>
        )}

        {!isDesktop ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={styles.tabs}>
            {TABS.map((item) => (
              <TouchableOpacity
                key={item.key}
                style={[styles.tab, tab === item.key && styles.tabOn]}
                onPress={() => selectTab(item.key)}
              >
                <Text style={[styles.tabText, tab === item.key && styles.tabTextOn]}>
                  {item.label}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        ) : null}

        {['Users', 'Riders', 'Rides', 'Reviews', 'Verify', 'Payments', 'Plans', 'SOS', 'Trips', 'Live'].includes(
          tab
        ) ? (
          <View style={styles.searchRow}>
            <TextInput
              style={styles.search}
              value={search}
              onChangeText={setSearch}
              placeholder={
                tab === 'Rides' ? t('searchTripsHint') : t('autoSearchHint')
              }
              placeholderTextColor={Colors.muted}
            />
          </View>
        ) : null}

        {['Users', 'Riders', 'Rides', 'Reviews', 'Verify', 'Payments', 'SOS', 'Trips', 'Reports'].includes(tab) ? (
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
        ) : null}

        {tab === 'Users' ? (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
            {['all', 'passenger', 'rider', 'manager', 'admin'].map((r) => (
              <TouchableOpacity
                key={r}
                style={[styles.tab, roleFilter === r && styles.tabOn]}
                onPress={() => {
                  setRoleFilter(r);
                  setPage(1);
                }}
              >
                <Text style={[styles.tabText, roleFilter === r && styles.tabTextOn]}>
                  {r === 'all' ? t('allRoles') : t(r)}
                </Text>
              </TouchableOpacity>
            ))}
          </ScrollView>
        ) : null}

        {tab === 'Rides' ? (
          <>
            <View style={styles.folderRow}>
              <TouchableOpacity
                style={[styles.folderCard, statusFilter === 'completed' && styles.folderCardOn]}
                onPress={() => {
                  setStatusFilter('completed');
                  setPage(1);
                }}
                activeOpacity={0.9}
              >
                <View style={[styles.folderIcon, { backgroundColor: '#DCFCE7' }]}>
                  <FontAwesome5 name="check-circle" size={18} color="#16A34A" />
                </View>
                <Text style={styles.folderName}>{t('completedTripsFolder')}</Text>
                <Text style={styles.folderCount}>{rideFolders.completed || 0}</Text>
                <Text style={styles.folderHint}>{t('completedTripsHint')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={[styles.folderCard, statusFilter === 'incomplete' && styles.folderCardOn]}
                onPress={() => {
                  setStatusFilter('incomplete');
                  setPage(1);
                }}
                activeOpacity={0.9}
              >
                <View style={[styles.folderIcon, { backgroundColor: '#FEE2E2' }]}>
                  <FontAwesome5 name="folder" size={18} color="#DC2626" />
                </View>
                <Text style={styles.folderName}>{t('incompleteTripsFolder')}</Text>
                <Text style={styles.folderCount}>{rideFolders.incomplete || 0}</Text>
                <Text style={styles.folderHint}>{t('incompleteTripsHint')}</Text>
              </TouchableOpacity>
            </View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginBottom: 10 }}>
              {TRIP_STATUSES.map((s) => (
                <TouchableOpacity
                  key={s}
                  style={[styles.tab, statusFilter === s && styles.tabOn]}
                  onPress={() => {
                    setStatusFilter(s);
                    setPage(1);
                  }}
                >
                  <Text style={[styles.tabText, statusFilter === s && styles.tabTextOn]}>
                    {s === 'all'
                      ? t('all')
                      : s === 'incomplete'
                        ? t('incompleteTripsFolder')
                        : s === 'in_progress'
                          ? t('statusStarted')
                          : s === 'no_rider'
                            ? t('noRiderStatus') || 'No rider'
                            : rideStatusLabel(s, t)}
                  </Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          </>
        ) : null}

        {tab === 'Users' ? (
          <TouchableOpacity
            style={styles.createBtn}
            onPress={() => {
              setEditing(null);
              setFormOpen(true);
            }}
          >
            <Text style={styles.createBtnText}>+ {t('createUser')}</Text>
          </TouchableOpacity>
        ) : null}

        {loading && !stats ? (
          <ActivityIndicator color={Colors.primary} style={{ marginTop: 40 }} />
        ) : null}

        {['Users', 'Riders', 'Verify', 'Payments', 'Plans', 'Rides', 'Reviews', 'SOS', 'Trips'].includes(tab)
          ? pager(
              tab === 'Users'
                ? t('users')
                : tab === 'Riders' || tab === 'Verify'
                  ? t('riders')
                  : tab === 'Payments'
                    ? t('paymentsTab')
                    : tab === 'Plans'
                      ? t('plans')
                      : tab === 'Reviews'
                        ? t('reviews')
                        : tab === 'SOS'
                          ? t('sosInbox')
                          : t('trips')
            )
          : null}

        {tab === 'Overview' && stats && (
          <>
            <Text style={styles.sectionEyebrow}>{t('overview') || 'Overview'}</Text>
            <View style={[styles.grid, isDesktop && styles.gridDesktop]}>
              <Stat icon="users" label={t('passengers')} value={stats.users?.passengers || 0} desktop={isDesktop} />
              <Stat icon="motorcycle" label={t('riders')} value={stats.users?.riders || 0} desktop={isDesktop} />
              <Stat icon="signal" label={t('online')} value={stats.online_riders || 0} tint="#ECFDF5" iconColor="#059669" desktop={isDesktop} />
              <Stat icon="hourglass-half" label={t('pending')} value={stats.pending_verifications || 0} tint="#FFFBEB" iconColor="#D97706" desktop={isDesktop} />
              <Stat icon="road" label={t('rides')} value={stats.rides?.total_rides || 0} desktop={isDesktop} />
              <Stat icon="check-circle" label={t('completed')} value={stats.rides?.completed || 0} tint="#ECFDF5" iconColor="#059669" desktop={isDesktop} />
              <Stat
                icon="dollar-sign"
                label={t('totalFares')}
                value={`${Number(stats.finances?.total_fares || 0).toLocaleString()} RWF`}
                wide
                desktop={isDesktop}
              />
              <Stat
                icon="chart-bar"
                label={t('driverEarnings')}
                value={`${Number(stats.finances?.driver_earnings || 0).toLocaleString()} RWF`}
                wide
                desktop={isDesktop}
              />
            </View>
            <Text style={styles.quickTitle}>{t('quickActions') || 'Quick actions'}</Text>
            <View style={styles.quickRow}>
              {[
                { key: 'Live', icon: 'map-marked-alt', label: t('liveMap') },
                { key: 'Verify', icon: 'user-check', label: t('verification') },
                { key: 'Trips', icon: 'route', label: t('liveTrips') },
                { key: 'SOS', icon: 'exclamation-triangle', label: t('complaintsSos') },
                { key: 'Payments', icon: 'money-bill-wave', label: t('paymentsTab') },
                { key: 'Users', icon: 'users-cog', label: t('users') },
              ].map((q) => (
                <TouchableOpacity
                  key={q.key}
                  style={styles.quickCard}
                  onPress={() => selectTab(q.key)}
                  activeOpacity={0.88}
                >
                  <View style={styles.quickIcon}>
                    <FontAwesome5 name={q.icon} size={15} color={Colors.primary} />
                  </View>
                  <Text style={styles.quickLabel}>{q.label}</Text>
                  <FontAwesome5 name="chevron-right" size={10} color={Colors.muted} style={styles.quickChevron} />
                </TouchableOpacity>
              ))}
            </View>
          </>
        )}

        {tab === 'Users' &&
          users.map((u) => (
            <View key={u.id} style={styles.cardCol}>
              <View style={styles.card}>
                {u.avatar_url ? (
                  <Image
                    source={{ uri: mediaUrl(u.avatar_url) }}
                    style={styles.avatar}
                    onError={() => {
                      setUsers((prev) =>
                        prev.map((row) => (row.id === u.id ? { ...row, avatar_url: null } : row))
                      );
                    }}
                  />
                ) : (
                  <View style={styles.avatarFallback}>
                    <FontAwesome5 name="user" size={14} color={Colors.primary} />
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>{u.full_name}</Text>
                  <Text style={styles.meta}>
                    {u.phone}
                    {u.email ? ` · ${u.email}` : ''}
                  </Text>
                  <View style={styles.badgeRow}>
                    <View style={[styles.roleBadge, styles[`role_${u.role}`] || styles.role_passenger]}>
                      <Text style={styles.roleBadgeText}>
                        {u.role === 'rider'
                          ? t('motoRider')
                          : u.role === 'passenger'
                            ? t('passenger')
                            : u.role === 'manager'
                              ? t('manager')
                              : t('admin')}
                      </Text>
                    </View>
                    <StatusBadge
                      ok={!!u.is_active}
                      onLabel={t('activeStatus')}
                      offLabel={t('blockedStatus')}
                    />
                    {Number(u.admin_free_access) === 1 ? (
                      <StatusBadge ok onLabel={t('freeAccess')} offLabel="" />
                    ) : null}
                  </View>
                </View>
              </View>
              <DocButtons
                record={{
                  ...u,
                  support_doc_url: u.rider_support_doc_url || u.support_doc_url,
                }}
                t={t}
                onView={(uri, title) => setViewDoc({ uri, title })}
              />
              <View style={styles.actionRow}>
                <TouchableOpacity style={styles.actionBtn} onPress={() => setHistoryId(u.id)}>
                  <Text style={styles.actionText}>{t('history')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.actionBtn}
                  onPress={() => {
                    setEditing(u);
                    setFormOpen(true);
                  }}
                >
                  <Text style={styles.actionText}>{t('edit')}</Text>
                </TouchableOpacity>
                {user.role === 'admin' ? (
                  <TouchableOpacity
                    style={styles.actionBtnPrimary}
                    onPress={() => {
                      setEditing(u);
                      setFormOpen(true);
                    }}
                  >
                    <Text style={styles.actionTextPrimary}>{t('changeRole')}</Text>
                  </TouchableOpacity>
                ) : null}
                <TouchableOpacity
                  style={styles.actionBtn}
                  onPress={() => resetUserPwd(u.id, u.full_name, u.phone, u.email)}
                >
                  <Text style={styles.actionText}>{t('resetPassword')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.actionBtn}
                  onPress={() => run(() => adminApi.setUserActive(u.id, !u.is_active))}
                >
                  <Text style={styles.actionText}>{u.is_active ? t('suspend') : t('activate')}</Text>
                </TouchableOpacity>
                {canGrantFree ? (
                  <TouchableOpacity
                    style={styles.actionBtn}
                    onPress={() =>
                      Number(u.admin_free_access) === 1
                        ? removeFree(u.id, u.full_name)
                        : setFreeTarget({ id: u.id, user_id: u.id, full_name: u.full_name, role: u.role })
                    }
                  >
                    <Text style={styles.actionText}>
                      {Number(u.admin_free_access) === 1 ? t('removeFree') : t('giveFree')}
                    </Text>
                  </TouchableOpacity>
                ) : null}
                {user.role === 'admin' ? (
                  <TouchableOpacity
                    style={[styles.actionBtn, styles.actionDanger]}
                    onPress={() => confirmDelete(u.id, u.full_name)}
                  >
                    <Text style={[styles.actionText, { color: Colors.danger }]}>{t('delete')}</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          ))}
        {tab === 'Users' && !loading && !users.length ? (
          <Text style={styles.meta}>{t('pagerEmpty', { label: t('users') })}</Text>
        ) : null}
        {tab === 'Users' ? pager(t('users')) : null}

        {tab === 'Riders' &&
          riders.map((r) => (
            <View key={r.id} style={styles.cardCol}>
              <View style={styles.card}>
                {r.avatar_url ? (
                  <Image source={{ uri: mediaUrl(r.avatar_url) }} style={styles.avatar} />
                ) : (
                  <View style={styles.avatarFallback}>
                    <FontAwesome5 name="motorcycle" size={14} color={Colors.primary} />
                  </View>
                )}
                <View style={{ flex: 1 }}>
                  <Text style={styles.cardTitle}>{r.full_name}</Text>
                  <Text style={styles.meta}>
                    {r.plate_number || '—'} · {r.moto_type || '—'} · ★ {r.rating_avg} · {r.total_rides}{' '}
                    {t('trips')}
                  </Text>
                  <View style={styles.badgeRow}>
                    <StatusBadge ok={!!r.is_online} onLabel={t('online')} offLabel={t('offline')} />
                    <StatusBadge ok={!!r.is_verified} onLabel={t('verified')} offLabel={t('pending')} />
                    {Number(r.admin_free_access) === 1 ? (
                      <StatusBadge ok onLabel={t('freeAccess')} offLabel="" />
                    ) : null}
                  </View>
                  <Text style={styles.meta}>
                    ID: {r.national_id || '—'} · Lic: {r.license_number || '—'}
                  </Text>
                </View>
              </View>
              <DocButtons record={r} t={t} onView={(uri, title) => setViewDoc({ uri, title })} />
              <View style={styles.actionRow}>
                <TouchableOpacity style={styles.actionBtn} onPress={() => setHistoryId(r.user_id)}>
                  <Text style={styles.actionText}>{t('history')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.actionBtn}
                  onPress={() => {
                    setEditing({ ...r, id: r.user_id, role: 'rider' });
                    setFormOpen(true);
                  }}
                >
                  <Text style={styles.actionText}>{t('edit')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.actionBtn}
                  onPress={() => resetUserPwd(r.user_id, r.full_name, r.phone, r.email)}
                >
                  <Text style={styles.actionText}>{t('resetPassword')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.actionBtn}
                  onPress={() => run(() => adminApi.setUserActive(r.user_id, !r.is_active))}
                >
                  <Text style={styles.actionText}>{r.is_active ? t('suspend') : t('activate')}</Text>
                </TouchableOpacity>
                {Number(r.is_online) === 1 ? (
                  <TouchableOpacity
                    style={[styles.actionBtn, styles.actionDanger]}
                    onPress={() => forceOffline(r)}
                  >
                    <Text style={[styles.actionText, { color: Colors.danger }]}>
                      {t('forceOffline')}
                    </Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity style={styles.actionBtn} onPress={() => forceOnline(r)}>
                    <Text style={styles.actionText}>
                      {r.is_verified ? t('forceOnline') : t('forceOnline') + ' ★'}
                    </Text>
                  </TouchableOpacity>
                )}
                {canGrantFree ? (
                  <TouchableOpacity
                    style={styles.actionBtn}
                    onPress={() =>
                      Number(r.admin_free_access) === 1
                        ? removeFree(r.user_id || r.id, r.full_name, r.id)
                        : setFreeTarget({
                            id: r.user_id || r.id,
                            user_id: r.user_id,
                            rider_id: r.id,
                            full_name: r.full_name,
                            role: 'rider',
                          })
                    }
                  >
                    <Text style={styles.actionText}>
                      {Number(r.admin_free_access) === 1 ? t('removeFree') : t('giveFree')}
                    </Text>
                  </TouchableOpacity>
                ) : null}
                {user.role === 'admin' ? (
                  <TouchableOpacity
                    style={[styles.actionBtn, styles.actionDanger]}
                    onPress={() => confirmDelete(r.user_id, r.full_name)}
                  >
                    <Text style={[styles.actionText, { color: Colors.danger }]}>{t('delete')}</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          ))}
        {tab === 'Riders' ? pager(t('riders')) : null}

        {tab === 'Verify' && (
          <>
            <Text style={styles.sectionHint}>{t('verifyHint')}</Text>
            {editRequests.length ? (
              <>
                <Text style={styles.cardTitle}>{t('editAccessRequests')}</Text>
                {editRequests.map((r) => (
                  <View key={`edit-${r.id}`} style={styles.cardCol}>
                    <Text style={styles.cardTitle}>{r.full_name}</Text>
                    <Text style={styles.meta}>{r.phone}</Text>
                    <Text style={styles.meta}>
                      {t('plateNumber')}: {r.plate_number || '—'}
                    </Text>
                    {r.profile_edit_note ? <Text style={styles.meta}>{r.profile_edit_note}</Text> : null}
                    <View style={styles.rowBtns}>
                      <TouchableOpacity
                        style={[styles.miniBtn, styles.miniBtnOk]}
                        onPress={async () => {
                          try {
                            await adminApi.setRiderEditAccess(r.id, true);
                            load();
                          } catch (err) {
                            Alert.alert(t('error'), err?.response?.data?.message || err.message);
                          }
                        }}
                      >
                        <Text style={styles.miniBtnText}>{t('grantEditAccess')}</Text>
                      </TouchableOpacity>
                      <TouchableOpacity
                        style={styles.miniBtn}
                        onPress={async () => {
                          try {
                            await adminApi.setRiderEditAccess(r.id, false, t('editAccessDenied'));
                            load();
                          } catch (err) {
                            Alert.alert(t('error'), err?.response?.data?.message || err.message);
                          }
                        }}
                      >
                        <Text style={styles.miniBtnText}>{t('denyEditAccess')}</Text>
                      </TouchableOpacity>
                    </View>
                  </View>
                ))}
              </>
            ) : null}
            {pendingRiders.length === 0 && (
              <Text style={styles.meta}>{t('noPendingRiders')}</Text>
            )}
            {pendingRiders.map((r) => {
              const missing = missingRequiredDocs(r, t);
              return (
              <View key={r.id} style={styles.cardCol}>
                <Text style={styles.cardTitle}>{r.full_name}</Text>
                <Text style={styles.meta}>{r.phone}</Text>
                <Text style={styles.meta}>
                  {t('nationalId')}: {r.national_id || '—'}
                </Text>
                <Text style={styles.meta}>
                  {t('licenseNumber')}: {r.license_number || '—'}
                </Text>
                <Text style={styles.meta}>
                  {t('plateNumber')}: {r.plate_number || '—'} · {r.moto_type}
                </Text>
                <Text style={styles.meta}>
                  {t('motoInfo')}: {r.moto_info || '—'}
                </Text>
                <Text style={styles.docSection}>{t('riderDocuments')}</Text>
                <DocButtons
                  record={r}
                  t={t}
                  includeMissing
                  onView={(uri, title) => setViewDoc({ uri, title })}
                />
                {missing.length ? (
                  <Text style={styles.warn}>
                    {t('missingDocs')}: {missing.map((d) => d.label).join(', ')}
                  </Text>
                ) : (
                  <Text style={styles.okNote}>{t('docsReadyToApprove')}</Text>
                )}
                <View style={styles.rowBtns}>
                  <TouchableOpacity
                    style={[styles.miniBtn, styles.miniBtnOk, missing.length ? { opacity: 0.45 } : null]}
                    onPress={async () => {
                      if (missing.length) {
                        Alert.alert(t('error'), t('viewDocsBeforeApprove'));
                        return;
                      }
                      try {
                        await adminApi.verifyRider(r.id, true);
                        load();
                      } catch (err) {
                        Alert.alert(t('error'), err?.response?.data?.message || err.message);
                      }
                    }}
                  >
                    <Text style={styles.miniBtnText}>{t('approve')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={styles.miniBtn}
                    onPress={async () => {
                      await adminApi.verifyRider(r.id, false, 'Needs more documents');
                      load();
                    }}
                  >
                    <Text style={styles.miniBtnText}>{t('reject')}</Text>
                  </TouchableOpacity>
                  <TouchableOpacity style={styles.miniBtn} onPress={() => forceOnline(r)}>
                    <Text style={styles.miniBtnText}>{t('forceOnline')}</Text>
                  </TouchableOpacity>
                </View>
              </View>
              );
            })}
            {pager(t('riders'))}
          </>
        )}

        {tab === 'Messages' ? <AdminMessagesPanel t={t} /> : null}

        {tab === 'Payments' && (
          <>
            <View style={styles.cardCol}>
              <Text style={styles.cardTitle}>{t('paymentSettingsTitle')}</Text>
              <Text style={styles.sectionHint}>{t('paymentSettingsHint')}</Text>
              {[
                ['momoNumber', t('momoNumber')],
                ['momoCode', t('momoCode')],
                ['momoName', t('momoName')],
                ['bankAccount', t('bankAccount')],
                ['bankName', t('bankName')],
              ].map(([key, label]) => (
                <View key={key} style={{ marginTop: 10 }}>
                  <Text style={styles.meta}>{label}</Text>
                  <TextInput
                    style={styles.input}
                    value={paymentSettings[key] || ''}
                    onChangeText={(v) => setPaymentSettings((s) => ({ ...s, [key]: v }))}
                    placeholder={label}
                    placeholderTextColor={Colors.muted}
                  />
                </View>
              ))}
              <Text style={[styles.meta, { marginTop: 10 }]}>{t('howToPay')}</Text>
              <TextInput
                style={[styles.input, { minHeight: 72, textAlignVertical: 'top' }]}
                value={paymentSettings.instructions || ''}
                onChangeText={(v) => setPaymentSettings((s) => ({ ...s, instructions: v }))}
                placeholder={t('paymentInstructionsPlaceholder')}
                placeholderTextColor={Colors.muted}
                multiline
              />
              <TouchableOpacity
                style={[styles.miniBtn, styles.miniBtnOk, { marginTop: 12, alignSelf: 'flex-start' }]}
                disabled={savingPaymentSettings}
                onPress={async () => {
                  setSavingPaymentSettings(true);
                  try {
                    const { data } = await adminApi.updatePaymentSettings(paymentSettings);
                    setPaymentSettings(data.data.payment || paymentSettings);
                    Alert.alert(t('saved'), data.message || t('paymentSettingsSaved'));
                  } catch (err) {
                    Alert.alert(t('error'), err?.response?.data?.message || err.message);
                  } finally {
                    setSavingPaymentSettings(false);
                  }
                }}
              >
                <Text style={styles.miniBtnText}>
                  {savingPaymentSettings ? '…' : t('savePaymentSettings')}
                </Text>
              </TouchableOpacity>
            </View>

            <Text style={styles.sectionHint}>{t('paymentsTabHint')}</Text>
            {payments.filter((p) => p.status === 'pending').length === 0 && (
              <Text style={styles.meta}>{t('noPendingPayments')}</Text>
            )}
            {payments.map((p) => (
              <View key={p.id} style={styles.cardCol}>
                <Text style={styles.cardTitle}>
                  {p.full_name} · {p.amount} RWF
                </Text>
                <Text style={styles.meta}>
                  {p.phone} · {p.status?.toUpperCase()} ·{' '}
                  {new Date(p.created_at).toLocaleString()}
                </Text>
                {p.note ? <Text style={styles.meta}>{t('paymentNoteOptional')}: {p.note}</Text> : null}
                {p.proof_url ? (
                  <View style={styles.proofBox}>
                    <DocumentThumb uri={mediaUrl(p.proof_url)} size={96} />
                    <TouchableOpacity
                      style={styles.viewDocBtn}
                      onPress={() =>
                        setViewDoc({ uri: mediaUrl(p.proof_url), title: t('uploadPaymentProof') })
                      }
                    >
                      <Text style={styles.viewDocText}>{t('viewDocument')}</Text>
                    </TouchableOpacity>
                  </View>
                ) : (
                  <Text style={styles.meta}>{t('noFileYet')}</Text>
                )}
                {p.status === 'pending' && (
                  <View style={styles.rowBtns}>
                    <TouchableOpacity
                      style={[styles.miniBtn, styles.miniBtnOk]}
                      onPress={async () => {
                        try {
                          const { data } = await adminApi.confirmSubscriptionPayment(p.id, true);
                          Alert.alert(t('success'), data.message);
                          load();
                        } catch (err) {
                          Alert.alert(t('error'), err?.response?.data?.message || err.message);
                        }
                      }}
                    >
                      <Text style={styles.miniBtnText}>{t('confirmPayment')}</Text>
                    </TouchableOpacity>
                    <TouchableOpacity
                      style={styles.miniBtn}
                      onPress={async () => {
                        try {
                          await adminApi.confirmSubscriptionPayment(
                            p.id,
                            false,
                            'Unclear payment proof'
                          );
                          load();
                        } catch (err) {
                          Alert.alert(t('error'), err?.response?.data?.message || err.message);
                        }
                      }}
                    >
                      <Text style={styles.miniBtnText}>{t('reject')}</Text>
                    </TouchableOpacity>
                  </View>
                )}
              </View>
            ))}
            {pager(t('paymentsTab'))}
          </>
        )}

        {tab === 'Plans' && (
          <>
            <Text style={styles.sectionHint}>{t('plansHint')}</Text>
            {user.role === 'admin' ? (
              <View style={styles.priceCard}>
                <Text style={styles.cardTitle}>{t('addPlan')}</Text>
                <TextInput
                  style={[styles.priceInput, { width: '100%', textAlign: 'left', marginTop: 10 }]}
                  placeholder={t('planName')}
                  placeholderTextColor={Colors.muted}
                  value={planForm.name}
                  onChangeText={(v) => setPlanForm((f) => ({ ...f, name: v }))}
                />
                <View style={styles.priceRow}>
                  <Text style={styles.priceLabel}>{t('amountRwf')}</Text>
                  <TextInput
                    style={styles.priceInput}
                    keyboardType="decimal-pad"
                    value={planForm.amount}
                    onChangeText={(v) => setPlanForm((f) => ({ ...f, amount: v }))}
                  />
                </View>
                <View style={styles.priceRow}>
                  <Text style={styles.priceLabel}>{t('durationDays')}</Text>
                  <TextInput
                    style={styles.priceInput}
                    keyboardType="number-pad"
                    value={planForm.duration_days}
                    onChangeText={(v) => setPlanForm((f) => ({ ...f, duration_days: v }))}
                  />
                </View>
                <View style={styles.actionRow}>
                  {['rider', 'passenger', 'manager'].map((a) => (
                    <TouchableOpacity
                      key={a}
                      style={[styles.actionBtn, planForm.audience === a && { borderColor: Colors.primary }]}
                      onPress={() => setPlanForm((f) => ({ ...f, audience: a }))}
                    >
                      <Text style={styles.actionText}>{t(a)}</Text>
                    </TouchableOpacity>
                  ))}
                </View>
                <TouchableOpacity
                  style={styles.saveBtn}
                  onPress={() =>
                    run(async () => {
                      await adminApi.createPlan({
                        ...planForm,
                        amount: Number(planForm.amount),
                        duration_days: Number(planForm.duration_days),
                      });
                      setPlanForm({
                        name: '',
                        amount: '2000',
                        duration_days: '30',
                        audience: 'rider',
                        description: '',
                      });
                    })
                  }
                >
                  <Text style={styles.saveBtnText}>{t('addPlan')}</Text>
                </TouchableOpacity>
              </View>
            ) : null}
            {plans.map((p) => (
              <View key={p.id} style={styles.cardCol}>
                <Text style={styles.cardTitle}>
                  {p.name} · {p.amount} RWF / {p.duration_days} {t('days')}
                </Text>
                <Text style={styles.meta}>
                  {p.audience} · {p.is_active ? t('activeStatus') : t('blockedStatus')}
                </Text>
                {user.role === 'admin' ? (
                  <TouchableOpacity
                    style={[styles.miniBtn, { marginTop: 10, alignSelf: 'flex-start' }]}
                    onPress={() => run(() => adminApi.deletePlan(p.id))}
                  >
                    <Text style={styles.miniBtnText}>{t('deactivatePlan')}</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ))}
            {pager(t('plans'))}
          </>
        )}

        {tab === 'Live' && (
          <>
            <View style={styles.liveHead}>
              <View>
                <Text style={styles.liveTitle}>{t('liveFleet')}</Text>
                <Text style={styles.liveCount}>
                  {t('liveFleetStats', {
                    online: liveOnlineCount,
                    free: liveFreeCount,
                    busy: liveBusyCount,
                    pending: livePendingOffers,
                  })}
                </Text>
                <Text style={styles.liveCount}>
                  {t('liveOpsStats', {
                    booked: liveBookedCount,
                    onTrip: liveOnTripCount,
                    ended: liveEndedCount,
                    offline: liveOfflineCount,
                  })}
                </Text>
                <Text style={styles.liveCount}>
                  {t('liveGpsStats', {
                    withGps: liveOnDutyGpsCount,
                    needsGps: liveNeedsGpsCount,
                  })}
                </Text>
              </View>
              <TouchableOpacity style={styles.actionBtn} onPress={fitAllOnDuty}>
                <Text style={styles.actionText}>{t('fitOnDutyMap')}</Text>
              </TouchableOpacity>
            </View>
            <View style={styles.liveFilterRow}>
              {[
                { key: 'online', label: t('onlineOnly') },
                { key: 'offline', label: `${t('offline')} (${liveOfflineCount})` },
                { key: 'free', label: t('freeRiders') },
                { key: 'busy', label: t('busyRiders') },
                { key: 'pending', label: t('pendingOffersFilter') },
                { key: 'needs_gps', label: t('needsGpsFilter') },
                { key: 'all', label: t('allOnMap') },
              ].map((f) => (
                <TouchableOpacity
                  key={f.key}
                  style={[styles.tab, liveFleetFilter === f.key && styles.tabOn]}
                  onPress={() => {
                    setLiveFleetFilter(f.key);
                    setPage(1);
                  }}
                >
                  <Text style={[styles.tabText, liveFleetFilter === f.key && styles.tabTextOn]}>
                    {f.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={styles.liveFilterRow}>
              {[
                { key: 'live', label: t('liveTripsBoard') },
                { key: 'booked', label: `${t('bookedTripsBoard')} (${liveBookedCount})` },
                { key: 'on_trip', label: `${t('onTripBoard')} (${liveOnTripCount})` },
                { key: 'ended', label: `${t('endedTripsBoard')} (${liveEndedCount})` },
              ].map((f) => (
                <TouchableOpacity
                  key={f.key}
                  style={[styles.tab, liveTripBoard === f.key && styles.tabOn]}
                  onPress={() => {
                    setLiveTripBoard(f.key);
                    setPage(1);
                  }}
                >
                  <Text style={[styles.tabText, liveTripBoard === f.key && styles.tabTextOn]}>
                    {f.label}
                  </Text>
                </TouchableOpacity>
              ))}
            </View>
            <View style={styles.legend}>
              {[
                { color: '#22C55E', label: t('freeRiders') },
                { color: '#F97316', label: t('waitingRiderReply') },
                { color: '#F59E0B', label: t('approachingPassenger') },
                { color: '#3B82F6', label: t('ridersOnTrip') },
                { color: '#6B7280', label: t('offline') },
              ].map((item) => (
                <View key={item.label} style={styles.legendRow}>
                  <View style={[styles.legendDot, { backgroundColor: item.color }]} />
                  <Text style={styles.legendItem}>{item.label}</Text>
                </View>
              ))}
            </View>
            <View style={[styles.liveSplit, isDesktop && styles.liveSplitDesktop]}>
            <View
              style={[styles.liveMapWrap, isDesktop && styles.liveMapWrapDesktop]}
              onStartShouldSetResponder={() => true}
            >
              <MapView
                ref={liveMapRef}
                style={styles.liveMap}
                initialRegion={
                  (() => {
                    const first = mapRiders[0] && toCoord(mapRiders[0].current_lat, mapRiders[0].current_lng);
                    if (first) return { ...first, latitudeDelta: 0.08, longitudeDelta: 0.08 };
                    const tripPt =
                      mapTrips
                        .map((tr) => toCoord(tr.pickup_lat, tr.pickup_lng))
                        .find(Boolean) || null;
                    if (tripPt) return { ...tripPt, latitudeDelta: 0.08, longitudeDelta: 0.08 };
                    if (adminGps && isValidCoord(adminGps.latitude, adminGps.longitude)) {
                      return { ...adminGps, latitudeDelta: 0.08, longitudeDelta: 0.08 };
                    }
                    return RWANDA_OVERVIEW;
                  })()
                }
                showsUserLocation={!!adminGps}
              >
                {mapRiders.map((r) => {
                  const coord = toCoord(r.current_lat, r.current_lng);
                  if (!coord) return null;
                  const onTrip = r.map_status === 'on_trip' || r.busy;
                  const approaching = r.map_status === 'approaching' || r.map_status === 'offer_pending';
                  return (
                    <Marker
                      key={`rider-${r.rider_id}`}
                      coordinate={coord}
                      title={r.full_name}
                      description={`${r.map_status || ''} · ${formatLastSeen(r)} · ${r.plate_number || ''}`}
                      pinColor={MAP_COLORS[r.color] || MAP_COLORS.gray}
                      kind="rider"
                      label={onTrip ? '▶' : approaching ? '…' : '●'}
                      tracksViewChanges={false}
                    />
                  );
                })}
                {mapTrips.map((tr) => {
                  const pickup = toCoord(tr.pickup_lat, tr.pickup_lng);
                  const dropoff = toCoord(tr.dropoff_lat, tr.dropoff_lng);
                  const passenger = toCoord(tr.passenger_lat, tr.passenger_lng);
                  const riderRow = liveRiders.find((x) => String(x.rider_id) === String(tr.rider_id));
                  const riderPos = riderRow ? toCoord(riderRow.current_lat, riderRow.current_lng) : null;
                  const street = normalizeRoutePoints(tr.route_coordinates);
                  const planned = normalizeRoutePoints(tr.planned_route_coordinates);
                  let line = [];
                  let dashed = false;
                  if (street.length > 1) {
                    line = street;
                  } else if (planned.length > 1) {
                    line = planned;
                  } else if (
                    riderPos &&
                    pickup &&
                    ['accepted', 'rider_arrived'].includes(tr.status)
                  ) {
                    // Rider en route to passenger
                    line = [riderPos, pickup];
                    dashed = true;
                  } else if (riderPos && dropoff && tr.status === 'in_progress') {
                    // Rider carrying passenger toward dropoff
                    line = [riderPos, dropoff];
                  } else if (pickup && dropoff) {
                    line = [pickup, dropoff];
                    dashed = tr.status === 'requested';
                  }
                  const stroke = tripStatusLineColor(tr);
                  return (
                    <React.Fragment key={`trip-${tr.id}`}>
                      {pickup ? (
                        <Marker
                          coordinate={pickup}
                          title={`${t('pickup')} #${tr.id}`}
                          description={tr.passenger_name || t('pickup')}
                          pinColor={Colors.primary}
                          kind="pickup"
                          label="A"
                        />
                      ) : null}
                      {dropoff ? (
                        <Marker
                          coordinate={dropoff}
                          title={`${t('destination')} #${tr.id}`}
                          description={tr.dropoff_address || t('destination')}
                          pinColor="#FF8A00"
                          kind="drop"
                          label="B"
                        />
                      ) : null}
                      {passenger ? (
                        <Marker
                          coordinate={passenger}
                          title={t('passengerLive')}
                          description={tr.passenger_name || t('passenger')}
                          pinColor="#3B82F6"
                          kind="user"
                          tracksViewChanges={false}
                        />
                      ) : null}
                      {line.length > 1 ? (
                        <Polyline
                          coordinates={line}
                          strokeColor={stroke}
                          strokeWidth={tr.status === 'in_progress' ? 5 : 4}
                          dashed={dashed}
                        />
                      ) : null}
                    </React.Fragment>
                  );
                })}
              </MapView>
            </View>
            <View style={[styles.liveSide, isDesktop && styles.liveSideDesktop]}>
            {liveRiders.length === 0 && (
              <Text style={styles.meta}>{t('noLiveRiders')}</Text>
            )}
            {liveSlice.map((r) => (
              <View key={r.rider_id} style={styles.cardCol}>
                <View style={styles.liveRiderHead}>
                  <View
                    style={[
                      styles.legendDot,
                      {
                        backgroundColor:
                          r.color === 'green'
                            ? '#22C55E'
                            : r.color === 'blue'
                              ? '#3B82F6'
                              : r.color === 'yellow'
                                ? '#F59E0B'
                                : r.color === 'orange'
                                  ? '#F97316'
                                  : '#6B7280',
                      },
                    ]}
                  />
                  <Text style={[styles.cardTitle, { flex: 1 }]}>{r.full_name}</Text>
                  <Text style={styles.liveBadge}>
                    {Number(r.is_online) === 1
                      ? r.free || r.map_status === 'available'
                        ? t('freeRiders')
                        : t('busyRiders')
                      : t('offline')}
                  </Text>
                </View>
                <Text style={styles.meta}>
                  {r.plate_number || '—'} · {r.map_status}
                  {r.active_ride_id ? ` · #${r.active_ride_id}` : ''} · ★{' '}
                  {Number(r.rating_avg || 0).toFixed(1)}
                </Text>
                <Text style={styles.meta}>
                  {t('lastLocation')}: {formatLastSeen(r)}
                </Text>
                {Number.isFinite(Number(r.current_lat)) ? (
                  <Text style={styles.meta}>
                    GPS {Number(r.current_lat).toFixed(5)}, {Number(r.current_lng).toFixed(5)}
                  </Text>
                ) : (
                  <Text style={styles.meta}>{t('waitingForGps')}</Text>
                )}
                <TouchableOpacity
                  style={[styles.actionBtn, { marginTop: 8, alignSelf: 'flex-start' }]}
                  onPress={() => {
                    if (!Number.isFinite(Number(r.current_lat))) return;
                    liveMapRef.current?.animateToRegion?.({
                      latitude: Number(r.current_lat),
                      longitude: Number(r.current_lng),
                      latitudeDelta: 0.02,
                      longitudeDelta: 0.02,
                    });
                  }}
                >
                  <Text style={styles.actionText}>{t('showOnMap')}</Text>
                </TouchableOpacity>
                {Number(r.is_online) === 1 ? (
                  <TouchableOpacity
                    style={[styles.miniBtn, styles.rejectish, { marginTop: 8, alignSelf: 'flex-start' }]}
                    onPress={() => forceOffline(r)}
                  >
                    <Text style={styles.miniBtnText}>{t('forceOffline')}</Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity
                    style={[styles.miniBtn, styles.miniBtnOk, { marginTop: 8, alignSelf: 'flex-start' }]}
                    onPress={() => forceOnline(r)}
                  >
                    <Text style={styles.miniBtnText}>{t('forceOnline')}</Text>
                  </TouchableOpacity>
                )}
                {r.needs_gps ? (
                  <Text style={[styles.meta, { color: '#F59E0B', marginTop: 6 }]}>
                    {t('waitingForGps')}
                  </Text>
                ) : null}
              </View>
            ))}
            {liveTripSlice.map((r) => (
              <View key={r.id} style={styles.cardCol}>
                <Text style={[styles.cardTitle, { color: rideStatusColor(r.status) }]}>
                  #{r.id} · {rideStatusLabel(r.status, t)}
                </Text>
                <Text style={styles.meta}>
                  {r.request_label === 'waiting_reply'
                    ? t('requestWaitingReply')
                    : r.request_label === 'needs_another_rider'
                      ? t('requestNeedsAnother')
                      : r.request_label === 'rider_coming'
                        ? t('requestRiderComing')
                        : r.request_label === 'carrying_passenger'
                          ? t('requestCarrying')
                          : r.offer_status || r.status}
                </Text>
                <Text style={styles.meta}>
                  {r.passenger_name} → {r.rider_name || t('unassigned')}
                </Text>
                {r.unanswered && r.offer_seconds_left != null ? (
                  <Text style={styles.meta}>
                    {t('offerSecondsLeftLabel', {
                      n: Math.max(0, Number(r.offer_seconds_left) || 0),
                    })}
                  </Text>
                ) : null}
                <Text style={styles.meta}>
                  {r.estimated_price || r.final_price || 0} RWF · {r.pickup_address} → {r.dropoff_address}
                </Text>
                <View style={styles.tripTimeline}>
                  <Text style={styles.meta}>
                    {t('bookedAt')}: {formatTripWhen(r.created_at)}
                  </Text>
                  <Text style={styles.meta}>
                    {t('acceptedAt')}: {formatTripWhen(r.accepted_at)}
                  </Text>
                  <Text style={styles.meta}>
                    {t('startedAt')}: {formatTripWhen(r.started_at)}
                  </Text>
                  <Text style={styles.meta}>
                    {t('endedAt')}: {formatTripWhen(r.completed_at)}
                  </Text>
                </View>
                <TouchableOpacity
                  style={[styles.miniBtn, { marginTop: 10, alignSelf: 'flex-start' }]}
                  onPress={() => navigation.navigate('TrackRide', { rideId: r.id })}
                >
                  <Text style={styles.miniBtnText}>{t('openTripTrack')}</Text>
                </TouchableOpacity>
                {['requested', 'accepted', 'rider_arrived', 'in_progress'].includes(r.status) ? (
                  <TouchableOpacity
                    style={[styles.miniBtn, styles.rejectish, { marginTop: 8, alignSelf: 'flex-start' }]}
                    onPress={() => adminCancelTrip(r)}
                  >
                    <Text style={styles.miniBtnText}>{t('cancelTrip')}</Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            ))}
            {pager(t('liveTrips'), {
              page,
              pages: livePages,
              total: liveListTotal,
            })}
            </View>
            </View>
          </>
        )}

        {tab === 'Trips' &&
          (rides.length ? (
            rides.map((r) => (
              <View key={r.id} style={styles.cardCol}>
                <Text style={[styles.cardTitle, { color: rideStatusColor(r.status) }]}>
                  #{r.id} · {rideStatusLabel(r.status, t)}
                </Text>
                <Text style={styles.meta}>
                  {r.passenger_name} → {r.rider_name || t('unassigned')}
                </Text>
                <Text style={styles.meta}>
                  {r.estimated_price} RWF · {r.pickup_address} → {r.dropoff_address}
                </Text>
                <TouchableOpacity
                  style={[styles.miniBtn, { marginTop: 10, alignSelf: 'flex-start' }]}
                  onPress={() => navigation.navigate('TrackRide', { rideId: r.id })}
                >
                  <Text style={styles.miniBtnText}>{t('openTripTrack')}</Text>
                </TouchableOpacity>
              </View>
            ))
          ) : (
            <Text style={styles.meta}>{t('noLiveTrips')}</Text>
          ))}
        {tab === 'Trips' ? pager(t('trips')) : null}

        {tab === 'Rides' &&
          rides.map((r) => (
            <View key={r.id} style={styles.cardCol}>
              <View style={styles.rideHead}>
                <Text style={[styles.cardTitle, { color: rideStatusColor(r.status), flex: 1 }]}>
                  #{r.id} · {rideStatusLabel(r.status, t)}
                </Text>
                <Text style={styles.rideFare}>{r.final_price || r.estimated_price || 0} RWF</Text>
              </View>
              <Text style={styles.meta}>
                {t('passenger')}: {r.passenger_name}
                {r.passenger_phone ? ` · ${r.passenger_phone}` : ''}
              </Text>
              <Text style={styles.meta}>
                {t('motoRider')}: {r.rider_name || t('unassigned')}
                {r.rider_phone ? ` · ${r.rider_phone}` : ''}
                {r.plate_number ? ` · ${r.plate_number}` : ''}
              </Text>
              <Text style={styles.meta}>
                {r.pickup_address} → {r.dropoff_address}
              </Text>
              <Text style={styles.meta}>
                {r.distance_km} km · {r.movement_count || 0} {t('movements')}
                {r.review_avg ? ` · ★ ${Number(r.review_avg).toFixed(1)}` : ''}
              </Text>
              <View style={styles.tripTimeline}>
                <Text style={styles.meta}>
                  {t('bookedAt')}: {formatTripWhen(r.created_at)}
                </Text>
                <Text style={styles.meta}>
                  {t('acceptedAt')}: {formatTripWhen(r.accepted_at)}
                </Text>
                <Text style={styles.meta}>
                  {t('startedAt')}: {formatTripWhen(r.started_at)}
                </Text>
                <Text style={styles.meta}>
                  {t('endedAt')}: {formatTripWhen(r.completed_at)}
                </Text>
              </View>
              <View style={styles.actionRow}>
                <TouchableOpacity style={styles.actionBtnPrimary} onPress={() => setRideDetailId(r.id)}>
                  <Text style={styles.actionTextPrimary}>{t('viewRouteHistory')}</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.actionBtn}
                  onPress={() => navigation.navigate('TrackRide', { rideId: r.id })}
                >
                  <Text style={styles.actionText}>{t('openTripTrack')}</Text>
                </TouchableOpacity>
                <TouchableOpacity style={styles.actionBtn} onPress={() => setHistoryId(r.passenger_id)}>
                  <Text style={styles.actionText}>
                    {t('passenger')} {t('history')}
                  </Text>
                </TouchableOpacity>
                {r.rider_user_id ? (
                  <TouchableOpacity style={styles.actionBtn} onPress={() => setHistoryId(r.rider_user_id)}>
                    <Text style={styles.actionText}>
                      {t('motoRider')} {t('history')}
                    </Text>
                  </TouchableOpacity>
                ) : null}
              </View>
            </View>
          ))}
        {tab === 'Rides' && !rides.length && !loading ? (
          <Text style={styles.meta}>{t('noHistory')}</Text>
        ) : null}
        {tab === 'Rides' ? pager(t('trips')) : null}

        {tab === 'Reviews' &&
          reviews.map((r) => (
            <View key={r.id} style={styles.cardCol}>
              <Text style={styles.cardTitle}>
                ★ {r.score} · {r.from_name} → {r.to_name}
              </Text>
              <Text style={styles.meta}>
                {r.from_role} → {r.to_role}
                {r.ride_id ? ` · #${r.ride_id} ${rideStatusLabel(r.ride_status, t)}` : ''}
              </Text>
              {r.comment ? <Text style={styles.meta}>{r.comment}</Text> : null}
              {r.pickup_address ? (
                <Text style={styles.meta}>
                  {r.pickup_address} → {r.dropoff_address}
                </Text>
              ) : null}
            </View>
          ))}
        {tab === 'Reviews' ? pager(t('reviews')) : null}

        {tab === 'Reports' ? (
          <>
            <Text style={styles.sectionHint}>{t('adminReportsHint')}</Text>
            <ReportExportBar
              path={`/admin/reports/export${
                [
                  dateFrom ? `from=${encodeURIComponent(dateFrom)}` : '',
                  dateTo ? `to=${encodeURIComponent(dateTo)}` : '',
                  !dateFrom && !dateTo && period !== 'all' ? `period=${encodeURIComponent(period)}` : '',
                ]
                  .filter(Boolean)
                  .join('&')
                  ? `?${[
                      dateFrom ? `from=${encodeURIComponent(dateFrom)}` : '',
                      dateTo ? `to=${encodeURIComponent(dateTo)}` : '',
                      !dateFrom && !dateTo && period !== 'all' ? `period=${encodeURIComponent(period)}` : '',
                    ]
                      .filter(Boolean)
                      .join('&')}`
                  : ''
              }`}
              filename="genda-report"
              kinds={[
                { key: 'overview', label: t('reports') },
                { key: 'trips', label: t('trips') },
                { key: 'users', label: t('users') },
                { key: 'riders', label: t('riders') },
                { key: 'payments', label: t('paymentsTab') },
                { key: 'sos', label: t('sosInbox') },
              ]}
            />
          </>
        ) : null}

        {tab === 'Reports' && stats && (
          <View style={styles.grid}>
            <Stat label={t('totalRides')} value={stats.rides?.total_rides || 0} />
            <Stat label={t('completed')} value={stats.rides?.completed || 0} />
            <Stat label={t('cancelled')} value={stats.rides?.cancelled || 0} />
            <Stat label={t('searching')} value={stats.rides?.searching || 0} />
            <Stat label={t('totalFares')} value={`${stats.finances?.total_fares || 0} RWF`} wide />
            <Stat
              label={t('driverEarnings')}
              value={`${stats.finances?.driver_earnings || 0} RWF`}
              wide
            />
            <Stat
              label={t('platformRevenue')}
              value={`${stats.finances?.platform_revenue || 0} RWF`}
              wide
            />
            <Text style={styles.meta}>{stats.finances?.note}</Text>
          </View>
        )}
        {tab === 'Reports' && stats?.insights ? (
          <>
            <Text style={styles.sectionHint}>{t('bestReviewedRiders')}</Text>
            {(stats.insights.top_rated_riders || []).map((r) => (
              <View key={`rated-${r.id}`} style={styles.cardCol}>
                <Text style={styles.cardTitle}>
                  {r.full_name} · ★ {Number(r.rating_avg || 0).toFixed(1)}
                </Text>
                <Text style={styles.meta}>
                  {r.phone} · {r.total_rides || 0} {t('tripsCount')}
                </Text>
              </View>
            ))}
            <Text style={[styles.sectionHint, { marginTop: 16 }]}>{t('busiestRiders')}</Text>
            {(stats.insights.busiest_riders || []).map((r) => (
              <View key={`busy-${r.id}`} style={styles.cardCol}>
                <Text style={styles.cardTitle}>
                  {r.full_name} · {r.total_rides || 0} {t('tripsCount')}
                </Text>
                <Text style={styles.meta}>
                  {r.phone} · ★ {Number(r.rating_avg || 0).toFixed(1)}
                </Text>
              </View>
            ))}
            <Text style={[styles.sectionHint, { marginTop: 16 }]}>{t('frequentDestinations')}</Text>
            {(stats.insights.frequent_destinations || []).map((p, i) => (
              <View key={`dest-${i}`} style={styles.cardCol}>
                <Text style={styles.cardTitle}>{p.place || '—'}</Text>
                <Text style={styles.meta}>
                  {p.trips} {t('tripsCount')}
                </Text>
              </View>
            ))}
            <Text style={[styles.sectionHint, { marginTop: 16 }]}>{t('frequentPassengers')}</Text>
            {(stats.insights.frequent_passengers || []).map((p) => (
              <View key={`pax-${p.id}`} style={styles.cardCol}>
                <Text style={styles.cardTitle}>{p.full_name}</Text>
                <Text style={styles.meta}>
                  {p.phone} · {p.trips} {t('tripsCount')}
                </Text>
              </View>
            ))}
          </>
        ) : null}

        {tab === 'SOS' && (
          <>
            <Text style={styles.sectionHint}>{t('sosInbox')}</Text>
            {alerts.map((a) => (
              <View key={a.id} style={styles.cardCol}>
                <Text style={[styles.cardTitle, { color: Colors.danger }]}>
                  SOS #{a.id} · Trip #{a.ride_id}
                </Text>
                <Text style={styles.meta}>
                  {a.full_name} ({a.role}) · {a.phone}
                </Text>
                <Text style={styles.meta}>
                  {a.note} · {new Date(a.created_at).toLocaleString()}
                </Text>
              </View>
            ))}
            <Text style={[styles.sectionHint, { marginTop: 16 }]}>{t('complaints')}</Text>
            {complaints.map((c) => (
              <View key={c.id} style={styles.cardCol}>
                <Text style={styles.cardTitle}>
                  {c.subject} · {c.status}
                </Text>
                <Text style={styles.meta}>
                  {c.full_name} · {c.phone}
                </Text>
                <Text style={styles.meta}>{c.body}</Text>
                {c.status === 'open' && (
                  <TouchableOpacity
                    style={[styles.miniBtn, styles.miniBtnOk, { marginTop: 10, alignSelf: 'flex-start' }]}
                    onPress={async () => {
                      await adminApi.resolveComplaint(c.id, { status: 'resolved' });
                      load();
                    }}
                  >
                    <Text style={styles.miniBtnText}>{t('resolve')}</Text>
                  </TouchableOpacity>
                )}
              </View>
            ))}
            {!alerts.length && !complaints.length && (
              <Text style={styles.meta}>{t('noComplaints')}</Text>
            )}
            {pager(t('sosInbox'))}
          </>
        )}

        {tab === 'Pricing' && (
          <View style={styles.priceCard}>
            <Text style={styles.cardTitle}>{t('fareSettings')}</Text>
            <Text style={styles.meta}>{t('fareSettingsHint')}</Text>
            <Text style={styles.meta}>{t('fairPricingHint')}</Text>
            <Text style={styles.meta}>{t('kigaliFareExample')}</Text>
            <Text style={styles.meta}>{t('nightHoursHint')}</Text>
            {user.role !== 'admin' && user.role !== 'manager' && (
              <Text style={styles.meta}>{t('onlyAdminPricing')}</Text>
            )}
            {[
              ['per_km', t('perKm') || 'Price per km — Kigali (RWF)'],
              ['per_km_intercity', t('perKmIntercity') || 'Price per km — Intercity (RWF)'],
              ['short_trip_km', t('shortTripKm') || 'Short trip max km'],
              ['short_trip_fare', t('shortTripFare') || 'Short trip fare (RWF)'],
              ['base_fare', t('baseFare')],
              ['minimum_fare', t('minimumFare')],
              ['max_fare', t('maxFare')],
              ['night_fee_percent', t('nightFeePercent')],
              ['night_start_hour', t('nightStartHour')],
              ['night_end_hour', t('nightEndHour')],
            ].map(([key, label]) => (
              <View key={key} style={styles.priceRow}>
                <Text style={styles.priceLabel}>{label}</Text>
                <TextInput
                  style={styles.priceInput}
                  value={priceForm[key]}
                  editable={user.role === 'admin' || user.role === 'manager'}
                  keyboardType="decimal-pad"
                  onChangeText={(v) => setPriceForm((f) => ({ ...f, [key]: v }))}
                />
              </View>
            ))}
            <Text style={[styles.cardTitle, { marginTop: 16 }]}>{t('liveFarePreview')}</Text>
            <Text style={styles.meta}>{t('liveFarePreviewHint')}</Text>
            {FARE_PREVIEW_KMS.map((km) => (
              <View key={km} style={styles.priceRow}>
                <Text style={styles.priceLabel}>{km} km</Text>
                <Text style={styles.priceLabel}>
                  {previewFare(
                    km,
                    priceForm.per_km,
                    priceForm.minimum_fare,
                    priceForm.max_fare,
                    priceForm.base_fare,
                    {
                      shortKm: Number(priceForm.short_trip_km) || 2,
                      shortFare: Number(priceForm.short_trip_fare) || 500,
                    }
                  )}{' '}
                  RWF
                  <Text style={{ color: '#64748B', fontWeight: '600' }}>
                    {' '}
                    / intercity{' '}
                    {previewFare(
                      km,
                      priceForm.per_km_intercity,
                      priceForm.minimum_fare,
                      priceForm.max_fare,
                      priceForm.base_fare,
                      {
                        shortKm: Number(priceForm.short_trip_km) || 2,
                        shortFare: Number(priceForm.short_trip_fare) || 500,
                      }
                    )}
                  </Text>
                </Text>
              </View>
            ))}
            {(user.role === 'admin' || user.role === 'manager') && (
              <TouchableOpacity
                style={styles.saveBtn}
                onPress={async () => {
                  try {
                    await adminApi.updatePricing({
                      base_fare: Number(priceForm.base_fare),
                      per_km: Number(priceForm.per_km),
                      per_km_intercity: Number(priceForm.per_km_intercity),
                      minimum_fare: Number(priceForm.minimum_fare),
                      short_trip_km: Number(priceForm.short_trip_km),
                      short_trip_fare: Number(priceForm.short_trip_fare),
                      max_fare: Number(priceForm.max_fare),
                      night_fee_percent: Number(priceForm.night_fee_percent),
                      night_start_hour: Number(priceForm.night_start_hour),
                      night_end_hour: Number(priceForm.night_end_hour),
                    });
                    Alert.alert(t('saved'), t('pricingSaved'));
                    load();
                  } catch (err) {
                    Alert.alert(t('error'), err?.response?.data?.message || err.message);
                  }
                }}
              >
                <Text style={styles.saveBtnText}>{t('savePricing')}</Text>
              </TouchableOpacity>
            )}
          </View>
        )}
      </ScrollView>
      <AdminUserForm
        visible={formOpen}
        user={editing}
        actorRole={user.role}
        t={t}
        onClose={() => {
          setFormOpen(false);
          setEditing(null);
        }}
        onSaved={() => loadTab(page)}
        onViewDoc={(uri, title) => setViewDoc({ uri, title })}
      />
      <AdminHistoryModal
        visible={!!historyId}
        userId={historyId}
        t={t}
        onClose={() => setHistoryId(null)}
      />
      <AdminRideDetailModal
        visible={!!rideDetailId}
        rideId={rideDetailId}
        t={t}
        onClose={() => setRideDetailId(null)}
      />
      <AdminFreeModal
        visible={!!freeTarget}
        target={freeTarget}
        t={t}
        onClose={() => setFreeTarget(null)}
        onSaved={() => loadTab(page)}
      />
      <PhotoViewer
        visible={!!viewDoc}
        uri={viewDoc?.uri}
        title={viewDoc?.title}
        onClose={() => setViewDoc(null)}
      />
    </View>
  );
}

function DocButtons({ record, t, onView, includeMissing }) {
  const docs = riderDocumentItems(record, t, { includeMissing: !!includeMissing });
  if (!docs.length) {
    return <Text style={styles.meta}>{t('noDocuments')}</Text>;
  }
  return (
    <View style={styles.docList}>
      {docs.map((d) => (
        <View key={d.key} style={styles.docItem}>
          <DocumentThumb uri={d.uri} size={52} />
          <View style={{ flex: 1 }}>
            <Text style={styles.docItemTitle}>{d.label}</Text>
            {d.uri ? (
              <TouchableOpacity style={styles.viewDocBtn} onPress={() => onView(d.uri, d.label)}>
                <Text style={styles.viewDocText}>{t('viewDocument')}</Text>
              </TouchableOpacity>
            ) : (
              <Text style={styles.meta}>{t('noFileYet')}</Text>
            )}
          </View>
        </View>
      ))}
    </View>
  );
}

function StatusBadge({ ok, onLabel, offLabel }) {
  return (
    <View style={[styles.badge, ok ? styles.badgeOk : styles.badgeOff]}>
      <Text style={[styles.badgeText, ok ? styles.badgeTextOk : styles.badgeTextOff]}>
        {ok ? onLabel : offLabel}
      </Text>
    </View>
  );
}

function Stat({ label, value, wide, icon, tint, iconColor, desktop }) {
  return (
    <View
      style={[
        styles.stat,
        wide && styles.statWide,
        desktop && !wide && styles.statDesktop,
        desktop && wide && styles.statWideDesktop,
      ]}
    >
      {icon ? (
        <View style={[styles.statIcon, tint ? { backgroundColor: tint } : null]}>
          <FontAwesome5 name={icon} size={13} color={iconColor || Colors.primary} />
        </View>
      ) : null}
      <Text style={styles.statValue} numberOfLines={1}>
        {value}
      </Text>
      <Text style={styles.statLabel}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#F3F4F6' },
  rootDesktop: { flexDirection: 'row' },
  mainScroll: { flex: 1, minWidth: 0 },
  content: { paddingTop: 110, paddingHorizontal: 16, paddingBottom: 48 },
  contentWide: {
    maxWidth: 1280,
    width: '100%',
    alignSelf: 'center',
    paddingHorizontal: 24,
  },
  contentDesktop: {
    paddingTop: 28,
    paddingHorizontal: 32,
    paddingBottom: 56,
    maxWidth: 1440,
  },
  deskHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    marginBottom: 22,
    gap: 12,
    paddingBottom: 16,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  deskKicker: {
    color: Colors.muted,
    fontWeight: '700',
    fontSize: 11,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  deskTitle: {
    fontSize: 26,
    fontWeight: '800',
    color: Colors.onSurface,
    letterSpacing: -0.5,
    marginTop: 4,
  },
  deskRefresh: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  deskRefreshText: { color: Colors.primary, fontWeight: '700', fontSize: 12 },
  denied: { marginTop: 140, textAlign: 'center', color: Colors.muted },
  hero: {
    backgroundColor: '#111827',
    borderRadius: 18,
    padding: 18,
    marginBottom: 16,
  },
  heroTop: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
    gap: 12,
  },
  kicker: {
    color: 'rgba(255,255,255,0.55)',
    fontWeight: '700',
    fontSize: 11,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
  },
  hello: { fontSize: 22, fontWeight: '800', color: '#fff', marginTop: 4, letterSpacing: -0.3 },
  rolePill: {
    backgroundColor: 'rgba(123,97,255,0.25)',
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderWidth: 1,
    borderColor: 'rgba(123,97,255,0.4)',
  },
  rolePillText: { color: '#E0D7FF', fontWeight: '700', fontSize: 11 },
  heroStats: {
    flexDirection: 'row',
    marginTop: 18,
    paddingTop: 14,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255,255,255,0.1)',
  },
  heroStat: { flex: 1, alignItems: 'center' },
  heroStatVal: { color: '#fff', fontWeight: '800', fontSize: 18 },
  heroStatLbl: { color: 'rgba(255,255,255,0.55)', fontSize: 11, fontWeight: '600', marginTop: 2 },
  heroStatDivider: { width: 1, backgroundColor: 'rgba(255,255,255,0.1)', marginVertical: 2 },
  powers: { color: 'rgba(255,255,255,0.82)', marginTop: 10, fontSize: 12, lineHeight: 18 },
  refreshHint: { color: 'rgba(255,255,255,0.65)', marginTop: 8, fontSize: 11, fontWeight: '600' },
  sectionEyebrow: {
    fontSize: 11,
    fontWeight: '800',
    color: Colors.muted,
    letterSpacing: 1.1,
    textTransform: 'uppercase',
    marginBottom: 10,
  },
  tabs: { marginBottom: 14 },
  tab: {
    paddingHorizontal: 14,
    paddingVertical: 9,
    borderRadius: 10,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    marginRight: 8,
  },
  tabOn: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  tabText: { fontWeight: '700', color: Colors.muted, fontSize: 12 },
  tabTextOn: { color: '#fff' },
  grid: { flexDirection: 'row', flexWrap: 'wrap', gap: 10 },
  gridDesktop: { gap: 12, marginBottom: 8 },
  quickTitle: {
    marginTop: 22,
    marginBottom: 12,
    fontWeight: '800',
    fontSize: 11,
    color: Colors.muted,
    letterSpacing: 1.1,
    textTransform: 'uppercase',
  },
  quickRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 8 },
  quickCard: {
    width: '31%',
    minWidth: 140,
    flexGrow: 1,
    backgroundColor: Colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  quickIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickLabel: { fontWeight: '700', color: Colors.onSurface, fontSize: 13, flex: 1 },
  quickChevron: { marginLeft: 'auto' },
  liveSplit: { gap: 12 },
  liveSplitDesktop: { flexDirection: 'row', alignItems: 'flex-start', gap: 16 },
  liveSide: {},
  liveSideDesktop: { width: 360, maxWidth: '36%', flexShrink: 0 },
  liveMapWrapDesktop: { flex: 1, height: 560, minHeight: 480 },
  stat: {
    width: '47%',
    backgroundColor: Colors.surface,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  statDesktop: { width: '23%', minWidth: 150, flexGrow: 1 },
  statWide: { width: '100%' },
  statWideDesktop: { width: '48%', flexGrow: 1 },
  statIcon: {
    width: 32,
    height: 32,
    borderRadius: 9,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 10,
  },
  statValue: { fontSize: 22, fontWeight: '800', color: Colors.onSurface, letterSpacing: -0.4 },
  statLabel: { color: Colors.muted, marginTop: 4, fontWeight: '600', fontSize: 12 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.surface,
    borderRadius: 12,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    gap: 12,
  },
  avatar: { width: 44, height: 44, borderRadius: 12, backgroundColor: Colors.border },
  avatarFallback: {
    width: 44,
    height: 44,
    borderRadius: 12,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeRow: { flexDirection: 'row', gap: 6, marginTop: 6, flexWrap: 'wrap' },
  badge: {
    alignSelf: 'flex-start',
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
    marginTop: 6,
  },
  badgeOk: { backgroundColor: '#ECFDF5' },
  badgeOff: { backgroundColor: '#F3F4F6' },
  badgeText: { fontSize: 10, fontWeight: '800' },
  badgeTextOk: { color: '#059669' },
  badgeTextOff: { color: Colors.muted },
  cardCol: {
    backgroundColor: Colors.surface,
    borderRadius: 14,
    padding: 14,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  rideHead: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 2 },
  rideFare: { fontWeight: '800', color: Colors.onSurface, fontSize: 14 },
  folderRow: { flexDirection: 'row', gap: 10, marginBottom: 12 },
  folderCard: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  folderCardOn: {
    borderColor: Colors.primary,
    backgroundColor: Colors.primarySoft,
  },
  folderIcon: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  folderName: { fontWeight: '800', color: Colors.onSurface, fontSize: 13 },
  folderCount: { fontWeight: '800', fontSize: 22, color: Colors.onSurface, marginTop: 4 },
  folderHint: { color: Colors.muted, fontSize: 11, marginTop: 4, lineHeight: 15 },
  cardTitle: { fontWeight: '800', color: Colors.onSurface, fontSize: 15 },
  meta: { color: Colors.muted, fontSize: 12, marginTop: 3 },
  sectionHint: { fontWeight: '700', color: Colors.onSurface, marginBottom: 10 },
  rowBtns: { flexDirection: 'row', gap: 10, marginTop: 12 },
  docRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 },
  docList: { marginTop: 10, gap: 8 },
  docItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#F9FAFB',
    borderRadius: 10,
    padding: 8,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  docItemTitle: { fontWeight: '700', color: Colors.onSurface, fontSize: 12 },
  viewDocBtn: {
    marginTop: 4,
    alignSelf: 'flex-start',
    backgroundColor: Colors.primary,
    borderRadius: 7,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  viewDocText: { color: '#fff', fontWeight: '700', fontSize: 11 },
  docSection: { fontWeight: '800', color: Colors.onSurface, marginTop: 12, marginBottom: 4 },
  warn: { color: Colors.danger, fontWeight: '700', fontSize: 12, marginTop: 8 },
  okNote: { color: '#059669', fontWeight: '700', fontSize: 12, marginTop: 8 },
  proofBox: { flexDirection: 'row', alignItems: 'center', gap: 12, marginTop: 10 },
  docThumb: {
    width: 64,
    height: 64,
    borderRadius: 10,
    backgroundColor: Colors.border,
  },
  docThumbBig: {
    width: '100%',
    height: 180,
    borderRadius: 12,
    marginTop: 10,
    backgroundColor: Colors.border,
  },
  liveHead: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
  },
  liveTitle: { fontWeight: '800', fontSize: 16, color: Colors.onSurface },
  liveCount: { color: Colors.muted, fontWeight: '700', fontSize: 12 },
  liveFilterRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 },
  tripTimeline: {
    marginTop: 8,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: Colors.border,
    gap: 2,
  },
  liveBadge: {
    fontSize: 10,
    fontWeight: '800',
    color: Colors.primary,
    backgroundColor: Colors.primarySoft,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    overflow: 'hidden',
  },
  legend: { marginBottom: 12, flexDirection: 'row', flexWrap: 'wrap', gap: 12 },
  legendRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  legendDot: { width: 8, height: 8, borderRadius: 4 },
  legendItem: { color: Colors.onSurface, fontWeight: '600', fontSize: 12 },
  liveRiderHead: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  liveMapWrap: {
    height: 340,
    borderRadius: 14,
    overflow: 'hidden',
    marginBottom: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.surface,
  },
  liveMap: { flex: 1 },
  miniBtn: {
    backgroundColor: Colors.danger,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
  },
  rejectish: { backgroundColor: '#DC2626' },
  miniBtnOk: { backgroundColor: Colors.success },
  miniBtnText: { color: '#fff', fontWeight: '700', fontSize: 12 },
  priceCard: {
    backgroundColor: Colors.surface,
    borderRadius: 12,
    padding: 16,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  priceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 12,
  },
  priceLabel: { color: Colors.onSurface, fontWeight: '600', flex: 1 },
  priceInput: {
    width: 110,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 8,
    backgroundColor: '#F9FAFB',
    color: Colors.onSurface,
    textAlign: 'right',
  },
  input: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 8,
    paddingHorizontal: 12,
    paddingVertical: 10,
    backgroundColor: '#F9FAFB',
    color: Colors.onSurface,
    marginTop: 4,
  },
  saveBtn: {
    marginTop: 18,
    backgroundColor: Colors.primary,
    borderRadius: 10,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
  },
  saveBtnText: { color: '#fff', fontWeight: '800' },
  searchRow: { flexDirection: 'row', gap: 8, marginBottom: 12 },
  search: {
    flex: 1,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 11,
    backgroundColor: Colors.surface,
    color: Colors.onSurface,
    fontSize: 14,
  },
  filterBtn: {
    backgroundColor: Colors.primary,
    borderRadius: 10,
    paddingHorizontal: 14,
    justifyContent: 'center',
  },
  filterBtnText: { color: '#fff', fontWeight: '800', fontSize: 12 },
  createBtn: {
    backgroundColor: Colors.primary,
    borderRadius: 10,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 12,
  },
  createBtnText: { color: '#fff', fontWeight: '800' },
  actionRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 6, marginTop: 12 },
  actionBtn: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 8,
    paddingHorizontal: 11,
    paddingVertical: 7,
    backgroundColor: '#F9FAFB',
  },
  actionBtnPrimary: {
    borderRadius: 8,
    paddingHorizontal: 11,
    paddingVertical: 7,
    backgroundColor: Colors.primary,
  },
  actionDanger: { borderColor: '#FECACA', backgroundColor: '#FEF2F2' },
  actionText: { fontWeight: '700', color: Colors.onSurface, fontSize: 11 },
  actionTextPrimary: { fontWeight: '800', color: '#fff', fontSize: 11 },
  roleBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 999,
    backgroundColor: '#E5E7EB',
  },
  roleBadgeText: { fontSize: 10, fontWeight: '800', color: '#374151', textTransform: 'capitalize' },
  role_passenger: { backgroundColor: '#DBEAFE' },
  role_rider: { backgroundColor: '#DCFCE7' },
  role_manager: { backgroundColor: '#FEF3C7' },
  role_admin: { backgroundColor: '#EDE9FE' },
});
