import { Linking, Alert, Platform, Share } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { SUPPORT_WHATSAPP } from '../constants/brand';
import { normalizeRwandaPhone } from './phone';
import en from '../i18n/en';
import rw from '../i18n/rw';

async function openWhatsAppNumber(phoneRaw, message, fallbackPhone) {
  const lang = await AsyncStorage.getItem('kigalimoto_lang');
  const dict = lang === 'rw' ? rw : en;
  let phone = String(normalizeRwandaPhone(phoneRaw) || phoneRaw || '').replace(/[^\d]/g, '');
  if (!phone) phone = String(fallbackPhone || '').replace(/[^\d]/g, '');
  const text = encodeURIComponent(message || '');
  const appUrl = `whatsapp://send?phone=${phone}&text=${text}`;
  const webUrl = `https://wa.me/${phone}?text=${text}`;
  try {
    const canOpen = await Linking.canOpenURL(appUrl);
    await Linking.openURL(canOpen ? appUrl : webUrl);
  } catch {
    try {
      await Linking.openURL(webUrl);
    } catch {
      const msg = String(dict.couldNotOpenWhatsApp || en.couldNotOpenWhatsApp).replace(
        '{{phone}}',
        `+${phone}`
      );
      Alert.alert('WhatsApp', msg);
    }
  }
}

export async function openWhatsAppSupport(customMessage) {
  const lang = await AsyncStorage.getItem('kigalimoto_lang');
  const dict = lang === 'rw' ? rw : en;
  await openWhatsAppNumber(SUPPORT_WHATSAPP, customMessage || dict.supportMessage, SUPPORT_WHATSAPP);
}

export async function openWhatsAppToNumber(phoneRaw, message) {
  await openWhatsAppNumber(phoneRaw, message);
}

export async function shareText(message) {
  try {
    await Share.share({ message });
  } catch {
    /* user cancelled */
  }
}
