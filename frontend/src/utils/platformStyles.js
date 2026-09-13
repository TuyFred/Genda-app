import { Platform } from 'react-native';
import { elevation as themeElevation } from '../constants/theme';

/** Prefer theme elevation (web-safe). Level maps to theme 1/2/3 when on web. */
export function elevation(level = 4) {
  if (Platform.OS === 'web') {
    if (level <= 4) return themeElevation(1);
    if (level <= 8) return themeElevation(2);
    return themeElevation(3);
  }
  return {
    shadowColor: '#000',
    shadowOpacity: 0.1 + level * 0.03,
    shadowRadius: level * 1.5,
    shadowOffset: { width: 0, height: Math.max(1, level / 2) },
    elevation: level,
  };
}
