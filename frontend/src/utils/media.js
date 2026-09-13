import { API_URL } from '../constants/theme';

/** Resolve relative upload paths (/uploads/...) to a full URL. */
export function mediaUrl(path) {
  if (!path) return null;
  const s = String(path);
  if (s.startsWith('http://') || s.startsWith('https://')) return s;
  const base = API_URL.replace(/\/$/, '');
  return s.startsWith('/') ? `${base}${s}` : `${base}/${s}`;
}
