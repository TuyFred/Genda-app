export const Colors = {
  /** Soft professional blues (auth / home mockup) */
  primary: '#3B7DD8',
  primaryDeep: '#2F6AB8',
  primarySoft: '#E8F1FC',
  secondary: '#357ABD',
  /** CTAs use blue — no yellow in UI */
  accent: '#4A90E2',
  cta: '#4A90E2',
  onCta: '#FFFFFF',
  background: '#F4F8FD',
  surface: '#FFFFFF',
  onSurface: '#1A3A6B',
  muted: '#6B7F9C',
  border: '#D5E3F5',
  danger: '#E5484D',
  whatsapp: '#25D366',
  footer: '#2F6AB8',
  overlay: 'rgba(0, 0, 0, 0.45)',
  success: '#16A34A',
  mapPin: '#3B7DD8',
};

export const COMPANY = {
  name: 'ZADOK DIGITAL SOLUTIONS',
  tagline: 'Solutions that connect, grow and deliver',
  logo: require('../../assets/brand/zadok-logo.png'),
};

/** Official GENDA support WhatsApp & phone: 0793093612 */
export const SUPPORT_WHATSAPP = '250793093612';
export const SUPPORT_PHONE_DISPLAY = '079 309 3612';
export const SUPPORT_TEL = 'tel:+250793093612';

export const SOCIAL_LINKS = {
  instagram: 'https://www.instagram.com/zadokdigitalsolution/',
  x: 'https://x.com/zadokdigity3',
  email: 'zadokdigitalsolution@gmail.com',
};

/**
 * Hero slides — strongest photos first for web.
 * `focus` is CSS object-position so crops keep faces / landmarks in frame.
 */
export const HERO_SLIDES = [
  {
    id: 'kcc',
    titleKey: 'hero2Title',
    subtitleKey: 'hero2Sub',
    image: require('../../assets/hero/kigali-convention.png'),
    focus: '42% center',
  },
  {
    id: 'ride',
    titleKey: 'onboardBookTitle',
    subtitleKey: 'onboardBookSub',
    image: require('../../assets/hero/moto-passenger.png'),
    focus: '32% center',
  },
  {
    id: 'hills',
    titleKey: 'hero4Title',
    subtitleKey: 'hero4Sub',
    image: require('../../assets/hero/kigali-hills.png'),
    focus: 'center 40%',
  },
  {
    id: 'fleet',
    titleKey: 'hero1Title',
    subtitleKey: 'hero1Sub',
    image: require('../../assets/hero/moto-fleet.png'),
    focus: 'center 35%',
  },
];

/** First-run intro slides (Get Started). */
export const ONBOARD_SLIDES = [
  {
    id: 'splash',
    kind: 'hero',
    image: require('../../assets/hero/kigali-convention.png'),
    titleKey: null,
    subtitleKey: null,
    ctaKey: 'getStarted',
    tools: ['map', 'gps', 'places'],
  },
  {
    id: 'book',
    kind: 'copy',
    image: require('../../assets/hero/moto-passenger.png'),
    titleKey: 'onboardBookTitle',
    subtitleKey: 'onboardBookSub',
    ctaKey: 'next',
    tools: ['map', 'fare'],
  },
  {
    id: 'places',
    kind: 'copy',
    image: require('../../assets/hero/kigali-hills.png'),
    titleKey: 'onboardPlacesTitle',
    subtitleKey: 'onboardPlacesSub',
    ctaKey: 'next',
    tools: ['places', 'map'],
  },
  {
    id: 'track',
    kind: 'copy',
    image: require('../../assets/hero/moto-fleet.png'),
    titleKey: 'onboardTrackTitle',
    subtitleKey: 'onboardTrackSub',
    ctaKey: 'createAccount',
    tools: ['gps', 'live'],
  },
];
