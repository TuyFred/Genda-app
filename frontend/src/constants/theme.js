import Constants from 'expo-constants';
import { Platform } from 'react-native';
import { Colors as BrandColors } from './brand';
import { LIVE_API, LIVE_SOCKET } from './hosts';

export const Colors = {
  ...BrandColors,
  primaryContainer: BrandColors.primarySoft,
  secondaryContainer: '#E8EEF8',
  surfaceContainer: '#F0F3F8',
  surfaceLowest: '#FFFFFF',
  onSurfaceVariant: BrandColors.muted,
  outline: BrandColors.border,
  gold: BrandColors.accent,
  white: '#ffffff',
};

export const Spacing = {
  xs: 4,
  sm: 8,
  md: 16,
  lg: 24,
  xl: 32,
  margin: 20,
};

export const Radius = {
  sm: 10,
  md: 14,
  lg: 20,
  xl: 24,
  pill: 999,
};

export const Button = {
  height: 52,
  heightSm: 44,
  radius: 14,
};

/** Readable type scale — used by Genda UI kit across screens. */
export const Typography = {
  display: { fontSize: 28, fontWeight: '800', letterSpacing: -0.4, lineHeight: 34 },
  title: { fontSize: 20, fontWeight: '800', letterSpacing: -0.2, lineHeight: 26 },
  subtitle: { fontSize: 16, fontWeight: '700', lineHeight: 22 },
  body: { fontSize: 15, fontWeight: '600', lineHeight: 22 },
  label: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.4,
    textTransform: 'uppercase',
  },
  caption: { fontSize: 12, fontWeight: '600', lineHeight: 16 },
  button: { fontSize: 16, fontWeight: '800', letterSpacing: 0.2 },
};

/** Passenger mockup map pins — blue pickup, red drop, amber moto */
export const MapColors = {
  pickup: '#2563EB',
  dropoff: '#EF4444',
  passenger: '#3B82F6',
  rider: '#EAB308',
  route: '#2563EB',
  navigate: BrandColors.secondary,
};

/** Cross-platform elevation — boxShadow on web (RNW deprecates shadow*). */
export function elevation(level = 1) {
  if (Platform.OS === 'web') {
    const shadows = {
      1: '0 2px 8px rgba(26,29,38,0.08)',
      2: '0 6px 16px rgba(26,29,38,0.12)',
      3: '0 10px 24px rgba(26,29,38,0.14)',
    };
    return { boxShadow: shadows[level] || shadows[1] };
  }
  const shadows = {
    1: {
      shadowColor: '#1A1D26',
      shadowOffset: { width: 0, height: 2 },
      shadowOpacity: 0.08,
      shadowRadius: 8,
      elevation: 3,
    },
    2: {
      shadowColor: '#1A1D26',
      shadowOffset: { width: 0, height: 6 },
      shadowOpacity: 0.12,
      shadowRadius: 16,
      elevation: 6,
    },
  };
  return shadows[level] || shadows[1];
}

const extra = Constants.expoConfig?.extra || {};

export const API_URL =
  process.env.EXPO_PUBLIC_API_URL || extra.apiUrl || LIVE_API;

export const SOCKET_URL =
  process.env.EXPO_PUBLIC_SOCKET_URL ||
  extra.socketUrl ||
  process.env.EXPO_PUBLIC_API_URL ||
  extra.apiUrl ||
  LIVE_SOCKET;

/** Country-wide view until phone GPS arrives — not a fake user pin. */
/** Country-wide overview (admin / wide search). Prefer KIGALI_CENTER for booking maps. */
export const RWANDA_OVERVIEW = {
  latitude: -1.94,
  longitude: 29.87,
  latitudeDelta: 2.4,
  longitudeDelta: 2.4,
};

/** Close street view after the user allows live GPS (road + street names). */
export const STREET_DELTA = 0.004;

/** Default MapLibre camera: Kigali (until passenger GPS is available). */
export const KIGALI_CENTER = {
  latitude: -1.9441,
  longitude: 30.0619,
  latitudeDelta: 0.08,
  longitudeDelta: 0.08,
};
