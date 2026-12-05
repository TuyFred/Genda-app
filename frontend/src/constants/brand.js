export const Colors = {
  /** Navy from official GENDA mark */
  primary: '#0A2A6B',
  primaryDeep: '#061A45',
  primarySoft: '#E8EEF8',
  secondary: '#0E3A8C',
  /** Yellow pin / CTAs */
  accent: '#FAD201',
  cta: '#FAD201',
  onCta: '#061A45',
  background: '#F5F7FB',
  surface: '#FFFFFF',
  onSurface: '#0A1A33',
  muted: '#4A5B7F',
  border: '#DCE3F0',
  danger: '#E5484D',
  whatsapp: '#25D366',
  footer: '#061A45',
  overlay: 'rgba(6, 26, 69, 0.5)',
  success: '#16A34A',
  mapPin: '#0E3A8C',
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
  },
  {
    id: 'book',
    kind: 'copy',
    image: require('../../assets/hero/moto-passenger.png'),
    titleKey: 'onboardBookTitle',
    subtitleKey: 'onboardBookSub',
    ctaKey: 'next',
  },
  {
    id: 'track',
    kind: 'copy',
    image: require('../../assets/hero/moto-fleet.png'),
    titleKey: 'onboardTrackTitle',
    subtitleKey: 'onboardTrackSub',
    ctaKey: 'createAccount',
  },
];
