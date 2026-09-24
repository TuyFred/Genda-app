import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { FontAwesome5 } from '@expo/vector-icons';
import { Colors, COMPANY, SUPPORT_PHONE_DISPLAY } from '../constants/brand';
import { useLanguage } from '../context/LanguageContext';
import { openWhatsAppSupport, openSupportCall } from '../utils/openLinks';
import { appNavigate } from '../utils/nav';

export default function AppFooter({ navigation }) {
  const { t } = useLanguage();
  const year = new Date().getFullYear();

  const goPrivacy = () => {
    if (navigation) {
      appNavigate(navigation, 'PrivacyPolicy');
    }
  };

  return (
    <View style={styles.footer}>
      <Text style={styles.company}>{COMPANY.name}</Text>
      <Text style={styles.tagline}>{COMPANY.tagline}</Text>
      <Text style={styles.product}>
        {t('appName')} · {t('tagline')}
      </Text>

      <View style={styles.actions}>
        <TouchableOpacity
          style={styles.waBtn}
          onPress={() => openWhatsAppSupport()}
          accessibilityRole="button"
          accessibilityLabel={t('whatsapp')}
          activeOpacity={0.85}
        >
          <FontAwesome5 name="whatsapp" brand size={16} color="#fff" />
        </TouchableOpacity>

        <View style={styles.space} />

        <TouchableOpacity style={styles.supportBtn} onPress={() => openSupportCall()} activeOpacity={0.85}>
          <Text style={styles.supportLabel}>{t('contactSupport')}</Text>
          <Text style={styles.phone}>{SUPPORT_PHONE_DISPLAY}</Text>
        </TouchableOpacity>
      </View>

      {/* Legal links */}
      <View style={styles.legalRow}>
        <TouchableOpacity onPress={goPrivacy} activeOpacity={0.75}>
          <Text style={styles.legalLink}>Privacy Policy</Text>
        </TouchableOpacity>
        <Text style={styles.legalSep}>·</Text>
        <TouchableOpacity onPress={goPrivacy} activeOpacity={0.75}>
          <Text style={styles.legalLink}>Terms of Service</Text>
        </TouchableOpacity>
      </View>

      <Text style={styles.copy}>
        © {year} {COMPANY.name}. {t('allRightsReserved')}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  footer: {
    backgroundColor: Colors.footer,
    paddingHorizontal: 20,
    paddingTop: 18,
    paddingBottom: 28,
    marginTop: 16,
    alignItems: 'center',
  },
  company: {
    color: '#fff',
    fontSize: 11,
    fontWeight: '800',
    letterSpacing: 0.7,
    textAlign: 'center',
  },
  tagline: {
    color: 'rgba(212,175,55,0.9)',
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.5,
    textTransform: 'uppercase',
    textAlign: 'center',
    marginTop: 4,
  },
  product: {
    color: 'rgba(255,255,255,0.55)',
    fontSize: 12,
    marginTop: 8,
    marginBottom: 14,
    textAlign: 'center',
  },
  actions: {
    flexDirection: 'row',
    alignItems: 'center',
    width: '100%',
    maxWidth: 320,
    marginBottom: 16,
  },
  waBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: Colors.whatsapp,
    alignItems: 'center',
    justifyContent: 'center',
  },
  space: { width: 28 },
  supportBtn: {
    flex: 1,
    backgroundColor: 'rgba(255,255,255,0.08)',
    borderRadius: 12,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  supportLabel: {
    color: 'rgba(255,255,255,0.62)',
    fontSize: 10,
    fontWeight: '700',
  },
  phone: {
    color: '#fff',
    fontSize: 15,
    fontWeight: '800',
    letterSpacing: 0.4,
    marginTop: 1,
  },
  copy: { color: 'rgba(255,255,255,0.4)', fontSize: 10, textAlign: 'center', lineHeight: 14 },
  legalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginBottom: 10,
    marginTop: 2,
  },
  legalLink: {
    color: 'rgba(123,97,255,0.9)',
    fontSize: 11,
    fontWeight: '600',
    textDecorationLine: 'underline',
  },
  legalSep: {
    color: 'rgba(255,255,255,0.3)',
    fontSize: 11,
  },
});
