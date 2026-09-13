/**
 * Navigate across stack + tab nesting so menu/buttons always open the right page.
 */
import { navigationRef } from '../navigation/navigationRef';

const MAIN_TABS = new Set(['Home', 'FindRide', 'History', 'Profile', 'Duty', 'BookRideTab']);

function resolveNav(navigation) {
  if (navigation?.navigate) return navigation;
  if (navigationRef.isReady()) return navigationRef;
  return null;
}

export function appNavigate(navigation, name, params) {
  if (!name) return;
  const nav = resolveNav(navigation);
  if (!nav) return;
  try {
    if (MAIN_TABS.has(name)) {
      nav.navigate('Main', { screen: name, params });
      return;
    }
    nav.navigate(name, params);
  } catch (err) {
    console.warn('appNavigate failed', name, err?.message);
  }
}

export { MAIN_TABS };
