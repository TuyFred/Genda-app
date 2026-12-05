import React from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  TextInput,
  Alert,
  Linking,
} from 'react-native';
import { FontAwesome5 } from '@expo/vector-icons';
import AppHeader from '../components/AppHeader';
import SocialIconRow from '../components/SocialIconRow';
import WhatsAppFab from '../components/WhatsAppFab';
import { Colors, COMPANY, SUPPORT_PHONE_DISPLAY } from '../constants/brand';
import { openWhatsAppSupport, openSupportCall } from '../utils/openLinks';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { API_URL } from '../constants/theme';
import { appNavigate } from '../utils/nav';

export default function SupportScreen({ navigation }) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const [note, setNote] = React.useState('');
  const year = new Date().getFullYear();

  const sendWhatsApp = () => {
    const base = t('supportMessage');
    const msg = note.trim() ? `${base}\n\n${t('myProblem')}: ${note.trim()}` : base;
    openWhatsAppSupport(msg);
  };

  const howTo =
    user?.role === 'rider'
      ? t('riderHowTo')
      : user?.role === 'admin' || user?.role === 'manager'
        ? t('adminHowTo')
        : t('passengerHowTo');

  return (
    <View style={styles.root}>
      <AppHeader navigation={navigation} title={t('support')} />
      <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
        <Text style={styles.title}>{t('contactSupport')}</Text>
        <Text style={styles.sub}>{t('needHelp')}</Text>

        <TouchableOpacity style={styles.phoneCard} onPress={() => openSupportCall()} activeOpacity={0.9}>
          <FontAwesome5 name="phone" size={16} color={Colors.primary} solid />
          <View style={{ flex: 1 }}>
            <Text style={styles.phoneLabel}>{t('contactSupport')}</Text>
            <Text style={styles.phoneValue}>{SUPPORT_PHONE_DISPLAY}</Text>
          </View>
        </TouchableOpacity>

        <View style={styles.social}>
          <SocialIconRow />
        </View>

        <Text style={styles.label}>{t('describeProblem')}</Text>
        <TextInput
          style={styles.input}
          multiline
          numberOfLines={5}
          placeholder="..."
          placeholderTextColor={Colors.muted}
          value={note}
          onChangeText={setNote}
        />

        <TouchableOpacity style={styles.waBtn} onPress={sendWhatsApp}>
          <FontAwesome5 name="whatsapp" brand size={18} color="#fff" />
          <Text style={styles.waBtnText}>{t('askWhatsApp')}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.secondary}
          onPress={() => Alert.alert(t('quickHowTo'), howTo)}
        >
          <Text style={styles.secondaryText}>{t('quickHowTo')}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.linkBtn}
          onPress={() => appNavigate(navigation, 'PrivacyPolicy')}
        >
          <Text style={styles.linkText}>{t('privacyPolicy')}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.linkBtn}
          onPress={() => Linking.openURL(`${API_URL}/terms`).catch(() => {})}
        >
          <Text style={styles.linkText}>{t('termsOfService')}</Text>
        </TouchableOpacity>

        <View style={styles.companyBox}>
          <Text style={styles.companyName}>{COMPANY.name}</Text>
          <Text style={styles.companyTag}>{COMPANY.tagline}</Text>
          <Text style={styles.companyCopy}>
            © {year} {COMPANY.name}. {t('allRightsReserved')}
          </Text>
        </View>
      </ScrollView>
      <WhatsAppFab />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.background },
  content: { paddingTop: 110, paddingHorizontal: 22, paddingBottom: 100 },
  title: {
    fontSize: 28,
    fontWeight: '800',
    color: Colors.primary,
    letterSpacing: -0.4,
  },
  sub: { color: Colors.muted, marginTop: 10, lineHeight: 22 },
  phoneCard: {
    marginTop: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    backgroundColor: Colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 14,
  },
  phoneLabel: { color: Colors.muted, fontSize: 11, fontWeight: '700' },
  phoneValue: { color: Colors.onSurface, fontSize: 17, fontWeight: '800', marginTop: 2 },
  social: { marginVertical: 18 },
  label: { fontWeight: '700', color: Colors.onSurface, marginBottom: 8 },
  input: {
    minHeight: 120,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 16,
    padding: 14,
    backgroundColor: Colors.surface,
    textAlignVertical: 'top',
    color: Colors.onSurface,
    fontSize: 15,
    marginBottom: 18,
  },
  waBtn: {
    backgroundColor: Colors.whatsapp,
    borderRadius: 14,
    paddingVertical: 16,
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 10,
  },
  waBtnText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  secondary: {
    marginTop: 12,
    borderWidth: 2,
    borderColor: Colors.primary,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
  },
  secondaryText: { color: Colors.primary, fontWeight: '800' },
  linkBtn: { marginTop: 14, alignItems: 'center' },
  linkText: { color: Colors.muted, fontWeight: '700', textDecorationLine: 'underline' },
  companyBox: {
    marginTop: 28,
    paddingTop: 18,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    alignItems: 'center',
  },
  companyName: {
    color: Colors.primary,
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.6,
    textAlign: 'center',
  },
  companyTag: {
    color: Colors.muted,
    fontSize: 10,
    fontWeight: '600',
    textAlign: 'center',
    marginTop: 4,
    textTransform: 'uppercase',
    letterSpacing: 0.4,
  },
  companyCopy: {
    color: Colors.muted,
    fontSize: 11,
    textAlign: 'center',
    marginTop: 10,
    lineHeight: 16,
  },
});
