import { DEFAULT_COUNTRY, findCountryByDial } from '../constants/countries';

export function digitsOnly(input) {
  let digits = String(input || '').replace(/\D/g, '');
  if (digits.startsWith('00')) digits = digits.slice(2);
  return digits;
}

/**
 * Store phones as E.164 digits with country code, no plus: 250793093612, 254712345678.
 * Local numbers that start with 0 use defaultDial (Rwanda 250 unless the picker sent another).
 */
export function normalizeE164(input, defaultDial = DEFAULT_COUNTRY.dial) {
  let digits = digitsOnly(input);
  if (!digits) return '';
  if (digits.startsWith('0') && digits.length >= 8 && digits.length <= 12) {
    digits = `${defaultDial}${digits.slice(1)}`;
  } else if (
    defaultDial === '250' &&
    digits.length === 9 &&
    digits.startsWith('7') &&
    !digits.startsWith('250')
  ) {
    digits = `250${digits}`;
  }
  if (digits.length < 8 || digits.length > 15) return '';
  return digits;
}

/** @deprecated name kept so existing screens keep working — now world E.164. */
export function normalizeRwandaPhone(input) {
  return normalizeE164(input, '250');
}

export function looksLikeEmail(input) {
  const s = String(input || '').trim();
  return s.includes('@') && /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(s);
}

export function isValidPhone(input, defaultDial) {
  const n = normalizeE164(input, defaultDial);
  return n.length >= 8 && n.length <= 15;
}

/** Login / forgot-password identifier: email as-is (lowercased) or E.164 phone. */
export function normalizeLoginId(input) {
  const raw = String(input || '').trim();
  if (!raw) return '';
  if (looksLikeEmail(raw)) return raw.toLowerCase();
  return normalizeE164(raw) || digitsOnly(raw) || raw;
}

function groupNational(national) {
  const n = String(national || '').replace(/\D/g, '');
  if (!n) return '';
  if (n.length <= 4) return n;
  const parts = [];
  let rest = n;
  while (rest.length > 3) {
    parts.unshift(rest.slice(-3));
    rest = rest.slice(0, -3);
  }
  if (rest) parts.unshift(rest);
  return parts.join(' ');
}

/** Readable international number: +250 793 093 612 */
export function displayInternationalPhone(input) {
  const raw = String(input || '').trim();
  if (!raw) return '';
  const digits = digitsOnly(raw);
  if (!digits) return raw;
  const country = findCountryByDial(digits);
  if (country && digits.startsWith(country.dial)) {
    const national = digits.slice(country.dial.length);
    const grouped = groupNational(national);
    return grouped ? `+${country.dial} ${grouped}` : `+${country.dial}`;
  }
  return `+${digits}`;
}

export function displayRwandaPhone(input) {
  return displayInternationalPhone(input);
}

export function telLink(input) {
  const n = normalizeE164(input) || digitsOnly(input);
  if (!n) return null;
  return `tel:+${n}`;
}

export function splitPhone(input, fallbackCountry = DEFAULT_COUNTRY) {
  const digits = digitsOnly(input);
  if (!digits) {
    return { country: fallbackCountry, national: '' };
  }
  if (digits.startsWith('0')) {
    return { country: fallbackCountry, national: digits };
  }
  const country = findCountryByDial(digits) || fallbackCountry;
  if (digits.startsWith(country.dial)) {
    return { country, national: digits.slice(country.dial.length) };
  }
  return { country: fallbackCountry, national: digits };
}

export function composeE164(country, national) {
  const dial = country?.dial || DEFAULT_COUNTRY.dial;
  let n = digitsOnly(national);
  if (!n) return '';
  if (n.startsWith('00')) n = n.slice(2);
  if (n.startsWith(dial)) return normalizeE164(n, dial);
  if (n.startsWith('0')) n = n.slice(1);
  return normalizeE164(`${dial}${n}`, dial);
}
