import { useWindowDimensions, Platform } from 'react-native';

/** Breakpoints for responsive GENDA web shell. */
export const WEB_PHONE_MAX = 479;
export const WEB_PHABLET_MAX = 719;
export const WEB_TABLET_MIN = 720;
export const WEB_SIDE_NAV_MIN = 800;
export const WEB_DESKTOP_MIN = 960;
export const WEB_WIDE_MIN = 1280;
export const WEB_CONTENT_MAX = 980;

/**
 * Device + viewport detection for web (and sane defaults on native).
 * Use these flags instead of hard-coded sizes in screens.
 */
export function useWebLayout() {
  const { width, height } = useWindowDimensions();
  const isWeb = Platform.OS === 'web';
  const isDesktop = isWeb && width >= WEB_DESKTOP_MIN;
  const isWide = isWeb && width >= WEB_WIDE_MIN;
  const isTablet = isWeb && width >= WEB_TABLET_MIN && width < WEB_DESKTOP_MIN;
  const isPhablet = isWeb && width >= WEB_PHONE_MAX + 1 && width < WEB_TABLET_MIN;
  const isPhone = isWeb ? width <= WEB_PHONE_MAX : !isWeb;
  const isMobileWeb = isWeb && width < WEB_TABLET_MIN;
  /** Side navigation for tablet landscape + desktop */
  const showSideNav = isWeb && width >= WEB_SIDE_NAV_MIN;
  const compactNav = isWeb && width >= WEB_SIDE_NAV_MIN && width < WEB_DESKTOP_MIN;
  /** Short viewport (landscape phone / small laptop) — keep heroes compact */
  const isShort = height < 700;
  const isTiny = height < 560;

  let contentPad = 16;
  if (isWide) contentPad = 32;
  else if (isDesktop) contentPad = 24;
  else if (isTablet || showSideNav) contentPad = 20;
  else if (isPhablet) contentPad = 18;

  return {
    isWeb,
    isDesktop,
    isWide,
    isTablet,
    isPhablet,
    isPhone,
    isMobileWeb,
    showSideNav,
    compactNav,
    isShort,
    isTiny,
    width,
    height,
    contentMax: WEB_CONTENT_MAX,
    contentPad,
    /** Compact home hero height for current device */
    homeHeroHeight: homeHeroHeight(width, height, isWeb),
  };
}

export function homeHeroHeight(width, height, isWeb = true) {
  // Phone / Expo Go — taller hero so photos read well without heavy overlays
  if (!isWeb) return Math.min(Math.round(height * 0.48), 380);

  const short = height < 700;
  const tiny = height < 560;

  if (tiny) return Math.min(Math.round(height * 0.48), 300);
  if (short) {
    if (width >= 960) return Math.min(Math.round(height * 0.5), 360);
    return Math.min(Math.round(height * 0.5), 340);
  }
  if (width >= 1280) return Math.min(Math.round(height * 0.55), 520);
  if (width >= 960) return Math.min(Math.round(height * 0.52), 480);
  if (width >= 720) return Math.min(Math.round(height * 0.5), 420);
  if (width >= 480) return Math.min(Math.round(height * 0.48), 380);
  return Math.min(Math.round(height * 0.52), 400);
}
