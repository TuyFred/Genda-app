import axios from 'axios';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Platform } from 'react-native';
import { API_URL } from '../constants/theme';
import { ADMIN_PAGE_SIZE } from '../constants/admin';
import { setSocketAuthToken } from './socket';
import { normalizeError } from '../utils/errors';

const api = axios.create({
  baseURL: `${API_URL}/api`,
  timeout: 15000,
  headers: { 'Content-Type': 'application/json' },
});

/** Multipart uploads: never force Content-Type (browser must set boundary). */
const UPLOAD_TIMEOUT = { timeout: 60000 };

/** Avoid clearing session on public auth endpoints */
const AUTH_PUBLIC = /\/auth\/(login|register|verify-email|resend-otp|forgot-password|reset-password)/i;

let onUnauthorized = null;
let unauthorizedBusy = false;
/** When false, ignore token writes from in-flight responses after logout. */
let sessionWritable = true;
/** In-memory token — avoids AsyncStorage on every API call. */
let memoryToken = null;

/** AuthContext registers this so expired tokens force a clean sign-in. */
export function setUnauthorizedHandler(fn) {
  onUnauthorized = typeof fn === 'function' ? fn : null;
}

export function setSessionWritable(ok) {
  sessionWritable = !!ok;
}

export async function persistToken(token) {
  if (!token || !sessionWritable) return;
  memoryToken = String(token);
  await AsyncStorage.setItem('token', memoryToken);
  setSocketAuthToken(memoryToken);
}

export async function clearSessionStorage(extraKeys = []) {
  sessionWritable = false;
  memoryToken = null;
  const keys = ['token', ...extraKeys];
  try {
    await AsyncStorage.multiRemove(keys);
  } catch {
    await AsyncStorage.removeItem('token');
  }
}

/** Drop in-memory auth only — keeps AsyncStorage token for a later cold-start retry. */
export function clearMemoryAuth() {
  sessionWritable = false;
  memoryToken = null;
  setSocketAuthToken('');
}

api.interceptors.request.use(async (config) => {
  let token = memoryToken;
  if (!token) {
    token = await AsyncStorage.getItem('token');
    if (token) memoryToken = token;
  }
  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }
  // Default JSON Content-Type breaks FormData on web (no multipart boundary).
  if (typeof FormData !== 'undefined' && config.data instanceof FormData) {
    const h = config.headers;
    if (h) {
      if (typeof h.delete === 'function') h.delete('Content-Type');
      else {
        delete h['Content-Type'];
        delete h['content-type'];
      }
      if (typeof h.set === 'function') h.set('Content-Type', undefined);
    }
  }
  return config;
});

api.interceptors.response.use(
  async (response) => {
    const fresh = response?.data?.data?.token;
    if (fresh && sessionWritable) {
      try {
        await persistToken(fresh);
      } catch {
        /* ignore storage errors */
      }
    }
    return response;
  },
  async (error) => {
    const status = error?.response?.status;
    const url = String(error?.config?.url || '');
    if (status === 401 && !AUTH_PUBLIC.test(url) && !unauthorizedBusy) {
      unauthorizedBusy = true;
      try {
        sessionWritable = false;
        memoryToken = null;
        await AsyncStorage.removeItem('token');
        onUnauthorized?.();
      } catch {
        /* ignore */
      } finally {
        setTimeout(() => {
          unauthorizedBusy = false;
        }, 800);
      }
    }
    return Promise.reject(normalizeError(error));
  }
);

export const authApi = {
  register: (data) => api.post('/auth/register', data),
  login: (data) => api.post('/auth/login', data),
  me: () => api.get('/auth/me'),
  updateMe: (data) => api.patch('/auth/me', data),
  verifyEmail: (data) => api.post('/auth/verify-email', data),
  resendOtp: (data) => api.post('/auth/resend-otp', data),
  forgotPassword: (data) => api.post('/auth/forgot-password', data),
  resetPassword: (data) => api.post('/auth/reset-password', data),
  deleteMe: () => api.delete('/auth/me'),
};

export const rideApi = {
  estimate: (data) => api.post('/rides/estimate', data),
  book: (data) => api.post('/rides/book', data),
  offerToRider: (rideId, riderId) => api.post(`/rides/${rideId}/offer`, { rider_id: riderId }),
  checkOffer: (id) => api.post(`/rides/${id}/check-offer`),
  mine: (params = {}) => api.get('/rides/mine', { params }),
  stats: () => api.get('/rides/stats/me'),
  get: (id) => api.get(`/rides/${id}`),
  ping: (id, data) => api.post(`/rides/${id}/ping`, data),
  confirmArrival: (id, data) => api.post(`/rides/${id}/arrive`, data),
  updateStatus: (id, status) => api.patch(`/rides/${id}/status`, { status }),
  respond: (id, action) => api.post(`/rides/${id}/respond`, { action }),
  rate: (id, data) => api.post(`/rides/${id}/rate`, data),
  sos: (id, data) => api.post(`/rides/${id}/sos`, data),
};

export const riderApi = {
  /** Wide default radius so On-duty motors across Kigali still appear on APK. */
  nearby: (lat, lng, motoType, radius = 250) =>
    api.get('/riders/nearby', {
      params: { lat, lng, radius, moto_type: motoType || undefined },
    }),
  setOnline: (data) => api.post('/riders/online', data),
  updateLocation: (data) => api.post('/riders/location', data),
  subscriptionStatus: () => api.get('/riders/subscription'),
  subscribeWithProof: async (asset, note) => {
    const form = await buildUploadForm(asset, note ? { note } : {});
    return api.post('/riders/subscribe', form, UPLOAD_TIMEOUT);
  },
  updateProfile: (data) => api.patch('/riders/profile', data),
  requestEditAccess: () => api.post('/riders/request-edit-access'),
  submitVerification: () => api.post('/riders/submit-verification'),
};

/**
 * Build multipart FormData that works on web + native.
 * Web needs a real File/Blob; RN uses { uri, name, type }.
 */
async function buildUploadForm(asset, extra = {}) {
  const form = new FormData();
  const uri = asset?.uri;
  if (!uri) throw new Error('No file selected');

  let name =
    asset.fileName || asset.name || String(uri).split('/').pop() || `upload_${Date.now()}.jpg`;
  if (name.includes('?')) name = name.split('?')[0];
  if (!/\.[a-z0-9]+$/i.test(name)) name = `${name}.jpg`;
  const type = asset.mimeType || asset.type || 'image/jpeg';

  if (Platform.OS === 'web') {
    const res = await fetch(uri);
    const blob = await res.blob();
    const fileType = blob.type || type;
    if (typeof File !== 'undefined') {
      form.append('file', new File([blob], name, { type: fileType }));
    } else {
      form.append('file', blob, name);
    }
  } else {
    form.append('file', { uri, name, type });
  }

  Object.entries(extra).forEach(([k, v]) => {
    if (v != null) form.append(k, String(v));
  });
  return form;
}

export const uploadApi = {
  mine: () => api.get('/uploads/mine'),
  avatar: async (asset) => api.post('/uploads/avatar', await buildUploadForm(asset), UPLOAD_TIMEOUT),
  support: async (asset) =>
    api.post('/uploads/support', await buildUploadForm(asset), UPLOAD_TIMEOUT),
  riderDoc: async (asset, kind) =>
    api.post('/uploads/rider-doc', await buildUploadForm(asset, { kind }), UPLOAD_TIMEOUT),
};

/** Soft-disable spam when older deploys lack this route (404). Reset on next app load. */
let riderInboxMissing = false;

export const deliveryApi = {
  estimate: (data) => api.post('/deliveries/estimate', data),
  create: (data) => api.post('/deliveries', data),
  mine: () => api.get('/deliveries/mine'),
  riderInbox: async () => {
    if (riderInboxMissing) {
      return { data: { success: true, data: { deliveries: [] } } };
    }
    try {
      return await api.get('/deliveries/rider-inbox');
    } catch (err) {
      if (err?.response?.status === 404) {
        riderInboxMissing = true;
        return { data: { success: true, data: { deliveries: [] } } };
      }
      throw err;
    }
  },
  updateStatus: (id, data) => api.patch(`/deliveries/${id}/status`, data),
};

export const subscriptionApi = {
  premium: () => api.post('/subscriptions/premium'),
  referrals: () => api.get('/subscriptions/referrals'),
};

export const notificationApi = {
  list: () => api.get('/notifications'),
  unreadCount: () => api.get('/notifications/unread-count'),
  readAll: () => api.patch('/notifications/read-all'),
  reply: (data) => api.post('/notifications/reply', data),
};

export const adminApi = {
  dashboard: () => api.get('/admin/dashboard'),
  users: (params = {}) => api.get('/admin/users', { params: { limit: ADMIN_PAGE_SIZE, ...params } }),
  getUser: (id) => api.get(`/admin/users/${id}`),
  createUser: (data) => api.post('/admin/users', data),
  uploadUserDocument: async (id, asset, kind) =>
    api.post(
      `/admin/users/${id}/documents`,
      await buildUploadForm(asset, { kind }),
      UPLOAD_TIMEOUT
    ),
  updateUser: (id, data) => api.patch(`/admin/users/${id}`, data),
  resetUserPassword: (id, data = {}) => api.post(`/admin/users/${id}/reset-password`, data),
  deleteUser: (id) => api.delete(`/admin/users/${id}`),
  setUserActive: (id, is_active) => api.patch(`/admin/users/${id}/active`, { is_active }),
  setFreeAccess: async (id, enabled, extra = {}) => {
    const payload =
      typeof extra === 'number'
        ? { enabled, days: extra, user_id: id }
        : {
            enabled,
            user_id: extra.user_id || id,
            rider_id: extra.rider_id,
            amount: extra.amount,
            unit: extra.unit,
            days: extra.days,
          };
    const notDeployed = () => {
      const e = new Error(
        'Give free is not on this live server yet. Upload the latest backend to api.gnitafrica.com, then try again.'
      );
      e.response = { status: 404, data: { message: e.message } };
      return e;
    };
    try {
      return await api.post('/admin/free-access', payload);
    } catch (err) {
      if (err?.response?.status !== 404) throw err;
      try {
        return await api.post(`/admin/users/${payload.user_id || id}/free-access`, payload);
      } catch (err2) {
        if (err2?.response?.status !== 404) throw err2;
        if (!payload.rider_id) throw notDeployed();
        try {
          return await api.post(`/admin/riders/${payload.rider_id}/free-access`, payload);
        } catch (err3) {
          if (err3?.response?.status === 404) throw notDeployed();
          throw err3;
        }
      }
    }
  },
  assignPlan: (id, plan_id, free = false) =>
    api.post(`/admin/users/${id}/assign-plan`, { plan_id, free }),
  userHistory: (id, params = {}) =>
    api.get(`/admin/users/${id}/history`, { params: { limit: ADMIN_PAGE_SIZE, ...params } }),
  rides: (params = {}) => api.get('/admin/rides', { params: { limit: ADMIN_PAGE_SIZE, ...params } }),
  rideDetail: (id) => api.get(`/admin/rides/${id}`),
  riders: (params = {}) => api.get('/admin/riders', { params: { limit: ADMIN_PAGE_SIZE, ...params } }),
  reviews: (params = {}) => api.get('/admin/reviews', { params: { limit: ADMIN_PAGE_SIZE, ...params } }),
  plans: (params = {}) => api.get('/admin/plans', { params: { limit: ADMIN_PAGE_SIZE, ...params } }),
  createPlan: (data) => api.post('/admin/plans', data),
  updatePlan: (id, data) => api.patch(`/admin/plans/${id}`, data),
  deletePlan: (id) => api.delete(`/admin/plans/${id}`),
  live: () => api.get('/admin/live'),
  forceRiderOffline: (id) => api.patch(`/admin/riders/${id}/offline`),
  forceRiderOnline: (id, data = {}) => api.patch(`/admin/riders/${id}/online`, data),
  sos: (params = {}) => api.get('/admin/sos', { params: { limit: ADMIN_PAGE_SIZE, ...params } }),
  complaints: (params = {}) => api.get('/admin/complaints', { params: { limit: ADMIN_PAGE_SIZE, ...params } }),
  createComplaint: (data) => api.post('/admin/complaints', data),
  resolveComplaint: (id, data) => api.patch(`/admin/complaints/${id}`, data),
  verifyRider: (id, is_verified, note) =>
    api.patch(`/admin/riders/${id}/verify`, { is_verified, note }),
  setRiderEditAccess: (id, granted, note) =>
    api.patch(`/admin/riders/${id}/edit-access`, { granted, note }),
  updatePricing: (data) => api.post('/admin/pricing', data),
  pricing: () => api.get('/admin/pricing'),
  subscriptionPayments: (status = 'all', params = {}) =>
    api.get('/admin/subscription-payments', { params: { status, limit: ADMIN_PAGE_SIZE, ...params } }),
  confirmSubscriptionPayment: (id, approve = true, admin_note) =>
    api.patch(`/admin/subscription-payments/${id}`, { approve, admin_note }),
  paymentSettings: () => api.get('/admin/payment-settings'),
  updatePaymentSettings: (data) => api.patch('/admin/payment-settings', data),
  messages: () => api.get('/admin/messages'),
  messageThread: (id) => api.get(`/admin/messages/${id}`),
  sendMessage: (data) => api.post('/admin/messages', data),
  replyMessage: (id, data) => api.post(`/admin/messages/${id}/reply`, data),
};

export const mapsApi = {
  status: () => api.get('/maps/status'),
  directions: (origin_lat, origin_lng, dest_lat, dest_lng) =>
    api.get('/maps/directions', { params: { origin_lat, origin_lng, dest_lat, dest_lng } }),
  autocomplete: (input, bias) =>
    api.get('/maps/autocomplete', {
      params: { input, lat: bias?.lat || bias?.latitude, lng: bias?.lng || bias?.longitude },
      timeout: 9000,
    }),
  placeDetails: (place_id) => api.get('/maps/place', { params: { place_id }, timeout: 8000 }),
  geocode: (address) => api.get('/maps/geocode', { params: { address }, timeout: 8000 }),
  reverseGeocode: (lat, lng) =>
    api.get('/maps/geocode', { params: { lat, lng }, timeout: 8000 }),
  nearby: (lat, lng) =>
    api.get('/maps/nearby', { params: { lat, lng }, timeout: 8000 }),
};

export default api;
