const jwt = require('jsonwebtoken');
const bcrypt = require('bcryptjs');
const config = require('../config');

function generateToken(payload) {
  return jwt.sign(payload, config.jwt.secret, { expiresIn: config.jwt.expiresIn });
}

function verifyToken(token) {
  return jwt.verify(token, config.jwt.secret);
}

async function hashPassword(password) {
  return bcrypt.hash(password, 12);
}

async function comparePassword(password, hash) {
  return bcrypt.compare(password, hash);
}

/** Strong password: 8+ chars, at least one letter and one number. */
function isStrongPassword(password) {
  const p = String(password || '');
  return p.length >= 8 && /[A-Za-z]/.test(p) && /\d/.test(p);
}

function passwordPolicyMessage() {
  return 'Password must be at least 8 characters and include a letter and a number';
}

function generateTempPassword() {
  const n = String(Math.floor(100000 + Math.random() * 900000));
  return `Genda${n}A`;
}

function generateReferralCode(name = 'KM') {
  const prefix = String(name).replace(/[^A-Za-z]/g, '').slice(0, 3).toUpperCase() || 'KM';
  const suffix = Math.random().toString(36).slice(2, 8).toUpperCase();
  return `${prefix}${suffix}`;
}

function generateConfirmationCode() {
  return String(Math.floor(100000 + Math.random() * 900000));
}

/** Haversine distance in km */
function haversineKm(lat1, lng1, lat2, lng2) {
  const toRad = (d) => (d * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLng = toRad(lng2 - lng1);
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLng / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

/** Current hour in Africa/Kigali (0–23). */
function kigaliHour(date = new Date()) {
  try {
    const part = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Africa/Kigali',
      hour: 'numeric',
      hour12: false,
    })
      .formatToParts(date)
      .find((p) => p.type === 'hour');
    const hour = Number(part?.value);
    return Number.isFinite(hour) ? hour : date.getHours();
  } catch {
    return date.getHours();
  }
}

/**
 * Night surcharge window in Kigali time.
 * Default: 01:00 inclusive through 04:59 (hours 1–4).
 * If startHour > endHour, the window wraps midnight (e.g. 20:00–05:00).
 */
function isNightTime(date = new Date(), startHour, endHour) {
  const hour = kigaliHour(date);
  const start = Number.isFinite(Number(startHour))
    ? Number(startHour)
    : Number(config.pricing.nightStartHour);
  const end = Number.isFinite(Number(endHour))
    ? Number(endHour)
    : Number(config.pricing.nightEndHour);
  if (start < end) return hour >= start && hour < end;
  return hour >= start || hour < end;
}

/**
 * Store phones as E.164 digits (no plus): 250793093612, 254712345678.
 * Local numbers that start with 0 use defaultDial (Rwanda 250 unless the client sent another).
 */
function normalizeE164(input, defaultDial = '250') {
  let digits = String(input || '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.startsWith('00')) digits = digits.slice(2);
  const dial = String(defaultDial || '250').replace(/\D/g, '') || '250';
  if (digits.startsWith('0') && digits.length >= 8 && digits.length <= 12) {
    digits = `${dial}${digits.slice(1)}`;
  } else if (dial === '250' && digits.length === 9 && digits.startsWith('7') && !digits.startsWith('250')) {
    digits = `250${digits}`;
  } else if (digits.startsWith('2500') && digits.length === 13) {
    digits = `250${digits.slice(4)}`;
  }
  if (digits.length < 8 || digits.length > 15) return '';
  return digits;
}

function normalizeRwandaPhone(input, defaultDial) {
  return normalizeE164(input, defaultDial);
}

function isValidE164(input) {
  return /^\d{8,15}$/.test(String(input || ''));
}

/** +250 793 093 612 */
function formatPhoneDisplay(input) {
  const digits = String(input || '').replace(/\D/g, '');
  if (!digits) return '';
  const parts = [];
  let rest = digits;
  while (rest.length > 3) {
    parts.unshift(rest.slice(-3));
    rest = rest.slice(0, -3);
  }
  if (rest) parts.unshift(rest);
  return `+${parts.join(' ')}`;
}

function looksLikeEmail(input) {
  const s = String(input || '').trim();
  return s.includes('@') && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
}

/** Resolve login/forgot username to phone or lowercase email candidates. */
function resolveLoginIdentifier(input) {
  const raw = String(input || '').trim();
  if (!raw) return { raw: '', phone: '', email: null, candidates: [] };
  if (looksLikeEmail(raw)) {
    const email = raw.toLowerCase();
    return { raw, phone: '', email, candidates: [email] };
  }
  const phone = normalizeE164(raw);
  const digits = raw.replace(/\D/g, '');
  const candidates = [...new Set([phone, digits, raw, raw.replace(/\s+/g, '')].filter(Boolean))];
  return { raw, phone: phone || digits, email: null, candidates };
}

function subscriptionActive(expiresAt) {
  if (expiresAt == null) return false;
  return new Date(expiresAt) >= new Date();
}

/**
 * SQL date filter from query: from, to (YYYY-MM-DD) and/or period (today|week|month|year).
 */
function sqlDateFilter(query = {}, alias = 'created_at') {
  const from = String(query.from || '').trim();
  const to = String(query.to || '').trim();
  const period = String(query.period || '').trim();
  let sql = '';
  const params = [];
  if (/^\d{4}-\d{2}-\d{2}$/.test(from)) {
    sql += ` AND ${alias} >= ?`;
    params.push(`${from} 00:00:00`);
  }
  if (/^\d{4}-\d{2}-\d{2}$/.test(to)) {
    sql += ` AND ${alias} <= ?`;
    params.push(`${to} 23:59:59`);
  }
  if (!from && !to) {
    if (period === 'today') sql += ` AND DATE(${alias}) = CURDATE()`;
    else if (period === 'week') sql += ` AND ${alias} >= DATE_SUB(NOW(), INTERVAL 7 DAY)`;
    else if (period === 'month') sql += ` AND ${alias} >= DATE_SUB(NOW(), INTERVAL 30 DAY)`;
    else if (period === 'year') sql += ` AND YEAR(${alias}) = YEAR(NOW())`;
  }
  return { sql, params };
}

function parseRouteCoordinates(raw) {
  if (!raw) return [];
  try {
    let parsed = typeof raw === 'string' ? JSON.parse(raw) : raw;
    // GeoJSON LineString / Feature
    if (parsed && !Array.isArray(parsed) && typeof parsed === 'object') {
      if (Array.isArray(parsed.coordinates)) parsed = parsed.coordinates;
      else if (parsed.geometry && Array.isArray(parsed.geometry.coordinates)) {
        parsed = parsed.geometry.coordinates;
      } else {
        return [];
      }
    }
    if (!Array.isArray(parsed)) return [];
    return parsed
      .map((p) => {
        if (Array.isArray(p) && p.length >= 2) {
          const lng = Number(p[0]);
          const lat = Number(p[1]);
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
          return { latitude: lat, longitude: lng };
        }
        if (p && typeof p === 'object') {
          const lat = Number(p.latitude ?? p.lat);
          const lng = Number(p.longitude ?? p.lng ?? p.lon);
          if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null;
          return { latitude: lat, longitude: lng };
        }
        return null;
      })
      .filter(Boolean);
  } catch {
    return [];
  }
}

module.exports = {
  generateToken,
  verifyToken,
  hashPassword,
  comparePassword,
  isStrongPassword,
  passwordPolicyMessage,
  generateReferralCode,
  generateConfirmationCode,
  generateTempPassword,
  haversineKm,
  isNightTime,
  kigaliHour,
  normalizeE164,
  normalizeRwandaPhone,
  isValidE164,
  formatPhoneDisplay,
  looksLikeEmail,
  resolveLoginIdentifier,
  subscriptionActive,
  sqlDateFilter,
  parseRouteCoordinates,
};
