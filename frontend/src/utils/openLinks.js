import { Linking, Platform } from 'react-native';
import { SOCIAL_LINKS, SUPPORT_TEL } from '../constants/brand';
import { openWhatsAppSupport } from './whatsapp';

export { openWhatsAppSupport };

export function openSupportCall() {
  return Linking.openURL(SUPPORT_TEL).catch(() => {});
}

export async function openInstagram() {
  const url = SOCIAL_LINKS.instagram;
  const appUrl = 'instagram://user?username=zadokdigitalsolution';
  try {
    if (await Linking.canOpenURL(appUrl)) {
      await Linking.openURL(appUrl);
      return;
    }
  } catch {
    /* web */
  }
  return Linking.openURL(url);
}

export async function openX() {
  const url = SOCIAL_LINKS.x;
  const appUrl = 'twitter://user?screen_name=zadokdigity3';
  try {
    if (await Linking.canOpenURL(appUrl)) {
      await Linking.openURL(appUrl);
      return;
    }
  } catch {
    /* web */
  }
  return Linking.openURL(url);
}

export async function openSupportGmail(subject = 'GENDA support', body = '') {
  const email = SOCIAL_LINKS.email;
  const su = encodeURIComponent(subject);
  const bd = encodeURIComponent(body);
  const gmailApp = `googlegmail://co?to=${encodeURIComponent(email)}&subject=${su}&body=${bd}`;
  const gmailWeb = `https://mail.google.com/mail/?view=cm&fs=1&to=${encodeURIComponent(email)}&su=${su}&body=${bd}`;
  const mailto = `mailto:${email}?subject=${su}&body=${bd}`;

  try {
    if (Platform.OS !== 'web' && (await Linking.canOpenURL('googlegmail://'))) {
      await Linking.openURL(gmailApp);
      return;
    }
  } catch {
    /* fall through */
  }
  try {
    await Linking.openURL(mailto);
  } catch {
    await Linking.openURL(gmailWeb);
  }
}
