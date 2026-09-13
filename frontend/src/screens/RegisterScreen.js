import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
} from 'react-native';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import { Colors } from '../constants/brand';
import { Radius, Button, elevation } from '../constants/theme';
import LanguageSwitcher from '../components/LanguageSwitcher';
import CompanyLogo from '../components/CompanyLogo';
import { localizedError } from '../utils/errors';
import { isValidPhone, normalizeE164, looksLikeEmail } from '../utils/phone';
import PhoneInputField from '../components/PhoneInputField';

export default function RegisterScreen({ navigation }) {
  const { register } = useAuth();
  const { t } = useLanguage();
  const { showToast } = useToast();
  const [role, setRole] = useState('passenger');
  const [form, setForm] = useState({
    full_name: '',
    phone: '',
    email: '',
    password: '',
    referral_code: '',
    national_id: '',
  });
  const [loading, setLoading] = useState(false);
  const [banner, setBanner] = useState(null);

  const set = (key, value) => setForm((f) => ({ ...f, [key]: value }));

  const onSubmit = async () => {
    if (!form.full_name || !form.phone || !form.email || !form.password) {
      const msg = t('namePhoneEmailPassword');
      setBanner({ type: 'error', text: msg });
      showToast(msg, 'error');
      return;
    }
    const phone = normalizeE164(form.phone);
    if (!isValidPhone(phone)) {
      const msg = t('phoneFormatHint');
      setBanner({ type: 'error', text: msg });
      showToast(msg, 'error');
      return;
    }
    if (!looksLikeEmail(form.email)) {
      const msg = t('provideRealEmail');
      setBanner({ type: 'error', text: msg });
      showToast(msg, 'error');
      return;
    }
    if (role === 'rider' && String(form.national_id || '').trim().length < 5) {
      const msg = t('nationalIdRequired');
      setBanner({ type: 'error', text: msg });
      showToast(msg, 'error');
      return;
    }
    setLoading(true);
    setBanner(null);
    try {
      const result = await register({
        full_name: form.full_name.trim(),
        phone,
        email: form.email.trim().toLowerCase(),
        password: form.password,
        role,
        referral_code: form.referral_code || undefined,
        national_id: role === 'rider' ? form.national_id.trim() : undefined,
      });
      const okMsg = result?.needs_email_verification
        ? t('registerSuccessVerify')
        : t('registerSuccessBody');
      const full = `${t('registerSuccess')} ${okMsg}`;
      setBanner({ type: 'success', text: full });
      showToast(t('registerSuccess'), 'success');
    } catch (err) {
      const msg = localizedError(t, err?.response?.data?.message || err.message) || t('registerFailedShort');
      setBanner({ type: 'error', text: msg });
      showToast(msg, 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <TouchableOpacity onPress={() => navigation.goBack()} style={styles.backLink}>
          <Text style={styles.backText}>← {t('backHome')}</Text>
        </TouchableOpacity>
        <CompanyLogo size={96} framed style={styles.appIcon} />
        <Text style={styles.title}>{t('joinTitle')}</Text>
        <Text style={styles.sub}>{t('registerSub')}</Text>
        <LanguageSwitcher variant="compact" style={styles.lang} />
        {banner ? (
          <View
            style={[
              styles.banner,
              banner.type === 'error' ? styles.bannerError : styles.bannerOk,
            ]}
          >
            <Text
              style={[
                styles.bannerText,
                banner.type === 'error' ? styles.bannerTextError : styles.bannerTextOk,
              ]}
            >
              {banner.text}
            </Text>
          </View>
        ) : null}

        <View style={styles.card}>
          <View style={styles.roleRow}>
            {['passenger', 'rider'].map((r) => (
              <TouchableOpacity
                key={r}
                style={[styles.roleChip, role === r && styles.roleChipActive]}
                onPress={() => setRole(r)}
              >
                <Text style={[styles.roleText, role === r && styles.roleTextActive]}>
                  {r === 'passenger' ? t('passenger') : t('motoRider')}
                </Text>
              </TouchableOpacity>
            ))}
          </View>

          {role === 'rider' && (
            <>
              <Text style={styles.verifyHint}>{t('riderRegisterPortalHint')}</Text>
              <Field
                label={`${t('nationalId')} *`}
                value={form.national_id}
                onChangeText={(v) => set('national_id', v)}
                keyboardType="number-pad"
              />
            </>
          )}

          <Field label={`${t('fullName')} *`} value={form.full_name} onChangeText={(v) => set('full_name', v)} />
          <PhoneInputField
            label={`${t('phone')} *`}
            value={form.phone}
            onChangeE164={(v) => set('phone', v)}
            t={t}
          />
          <Field
            label={`${t('email')} *`}
            value={form.email}
            onChangeText={(v) => set('email', v)}
            autoCapitalize="none"
            keyboardType="email-address"
          />
          <Field
            label={t('password')}
            value={form.password}
            onChangeText={(v) => set('password', v)}
            secureTextEntry
          />
          <Field
            label={t('referralOptional')}
            value={form.referral_code}
            onChangeText={(v) => set('referral_code', v)}
            autoCapitalize="characters"
          />

          <TouchableOpacity style={styles.btn} onPress={onSubmit} disabled={loading}>
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.btnText}>{t('register')}</Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity onPress={() => navigation.goBack()}>
            <Text style={styles.link}>{t('alreadyAccount')}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Field({ label, ...props }) {
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput style={styles.input} placeholderTextColor={Colors.muted} {...props} />
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    paddingVertical: 28,
    paddingHorizontal: 18,
    paddingBottom: 48,
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
  },
  container: {
    flex: 1,
    backgroundColor: Colors.background,
    ...(Platform.OS === 'web'
      ? {
          // @ts-ignore web-only
          backgroundImage: 'linear-gradient(160deg, #E8E4FF 0%, #F7F8FC 42%, #FFF8E8 100%)',
          minHeight: '100vh',
        }
      : null),
  },
  backLink: { marginBottom: 8 },
  backText: { color: Colors.secondary, fontWeight: '700' },
  appIcon: {
    marginBottom: 10,
    alignSelf: 'center',
  },
  title: { fontSize: 28, fontWeight: '800', color: Colors.primary, textAlign: 'center' },
  sub: { color: Colors.muted, marginBottom: 12, marginTop: 6, textAlign: 'center', lineHeight: 20 },
  lang: { marginBottom: 16, alignSelf: 'center' },
  banner: {
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
    marginBottom: 14,
    borderWidth: 1,
  },
  bannerOk: {
    backgroundColor: 'rgba(34,197,94,0.12)',
    borderColor: 'rgba(34,197,94,0.35)',
  },
  bannerError: {
    backgroundColor: 'rgba(229,72,77,0.1)',
    borderColor: 'rgba(229,72,77,0.35)',
  },
  bannerText: { fontSize: 13, fontWeight: '600', textAlign: 'center', lineHeight: 18 },
  bannerTextOk: { color: '#15803D' },
  bannerTextError: { color: Colors.danger },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.xl,
    padding: 22,
    borderWidth: 1,
    borderColor: Colors.border,
    ...elevation(1),
  },
  verifyHint: {
    backgroundColor: Colors.primarySoft || '#E8F5EF',
    color: Colors.primary,
    padding: 12,
    borderRadius: 12,
    marginBottom: 14,
    fontWeight: '600',
    fontSize: 13,
    lineHeight: 18,
  },
  phoneHint: {
    color: Colors.muted,
    fontSize: 12,
    marginTop: -6,
    marginBottom: 10,
    lineHeight: 16,
  },
  roleRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 16 },
  roleChip: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: Radius.pill,
    borderWidth: 1,
    borderColor: Colors.border,
    backgroundColor: Colors.background,
  },
  roleChipActive: { backgroundColor: Colors.primary, borderColor: Colors.primary },
  roleText: { color: Colors.onSurface, fontWeight: '600' },
  roleTextActive: { color: '#fff' },
  label: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.muted,
    marginBottom: 6,
  },
  input: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    paddingHorizontal: 14,
    paddingVertical: 14,
    fontSize: 16,
    color: Colors.onSurface,
    backgroundColor: Colors.background,
  },
  btn: {
    backgroundColor: Colors.primary,
    height: Button.height,
    borderRadius: Button.radius,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },
  btnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  link: { color: Colors.secondary, textAlign: 'center', marginTop: 20, fontWeight: '600' },
});
