import { Platform } from 'react-native';

let Haptics = null;
try {
  const mod = require('expo-haptics');
  Haptics = mod?.default && typeof mod.default.impactAsync === 'function' ? mod.default : mod;
  if (typeof Haptics?.impactAsync !== 'function') Haptics = null;
} catch {
  Haptics = null;
}

async function safe(fn) {
  if (Platform.OS === 'web' || !Haptics) return;
  try {
    await fn();
  } catch {
    /* haptics optional on Expo Go / web */
  }
}

export const hapticLight = () =>
  safe(() => {
    const style = Haptics.ImpactFeedbackStyle?.Light;
    if (style == null) return;
    return Haptics.impactAsync(style);
  });

export const hapticMedium = () =>
  safe(() => {
    const style = Haptics.ImpactFeedbackStyle?.Medium;
    if (style == null) return;
    return Haptics.impactAsync(style);
  });

export const hapticSuccess = () =>
  safe(() => {
    const type = Haptics.NotificationFeedbackType?.Success;
    if (type == null || typeof Haptics.notificationAsync !== 'function') return;
    return Haptics.notificationAsync(type);
  });

export const hapticError = () =>
  safe(() => {
    const type = Haptics.NotificationFeedbackType?.Error;
    if (type == null || typeof Haptics.notificationAsync !== 'function') return;
    return Haptics.notificationAsync(type);
  });

export const hapticSelect = () =>
  safe(() => {
    if (typeof Haptics.selectionAsync !== 'function') return;
    return Haptics.selectionAsync();
  });
