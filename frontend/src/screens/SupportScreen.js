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
import AppHeader from '../components/AppHeader';
import AppFooter from '../components/AppFooter';
import SocialIconRow from '../components/SocialIconRow';
import { Colors } from '../constants/brand';
import { openWhatsAppSupport } from '../utils/whatsapp';
import { useLanguage } from '../context/LanguageContext';
import { useAuth } from '../context/AuthContext';
import { API_URL } from '../constants/theme';

export default function SupportScreen({ navigation }) {
  const { t } = useLanguage();
  const { user } = useAuth();
  const [note, setNote] = React.useState('');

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
          <Text style={styles.waBtnText}>{t('askWhatsApp')}</Text>
        </TouchableOpacity>

        <TouchableOpacity
          style={styles.secondary}
          onPress={() => Alert.alert(t('quickHowTo'), howTo)}
        >
          <Text style={styles.secondaryText}>{t('quickHowTo')}</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.linkBtn} onPress={() => Linking.openURL(`${API_URL}/privacy`)}>
          <Text style={styles.linkText}>{t('privacyPolicy')}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.linkBtn} onPress={() => Linking.openURL(`${API_URL}/terms`)}>
          <Text style={styles.linkText}>{t('termsOfService')}</Text>
        </TouchableOpacity>

        <View style={{ height: 32 }} />
        <AppFooter navigation={navigation} />
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.background },
  content: { paddingTop: 110, paddingHorizontal: 22 },
  title: {
    fontSize: 28,
    fontWeight: '800',
    color: Colors.primary,
    letterSpacing: -0.4,
  },
  sub: { color: Colors.muted, marginTop: 10, lineHeight: 22 },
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
});
