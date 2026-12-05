import React, { useRef, useState } from 'react';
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
  Image,
} from 'react-native';
import { FontAwesome5 } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import { Colors } from '../constants/brand';
import { Radius, Button, elevation } from '../constants/theme';
import LanguageSwitcher from '../components/LanguageSwitcher';
import { localizedError } from '../utils/errors';
import { isValidPhone, normalizeE164, looksLikeEmail } from '../utils/phone';
import PhoneInputField from '../components/PhoneInputField';
import { scrollInputIntoView } from '../utils/formScroll';
import { appNavigate } from '../utils/nav';

function strongEnough(password) {
  const p = String(password || '');
  return p.length >= 8 && /[A-Za-z]/.test(p) && /\d/.test(p);
}

export default function RegisterScreen({ navigation }) {
  const { register } = useAuth();
  const { t } = useLanguage();
  const { showToast } = useToast();
  const insets = useSafeAreaInsets();
  const scrollRef = useRef(null);
  const fieldRefs = {
    full_name: useRef(null),
    phone: useRef(null),
    email: useRef(null),
    password: useRef(null),
    national_id: useRef(null),
  };

  const [role, setRole] = useState('passenger');
  const [form, setForm] = useState({
    full_name: '',
    phone: '',
    email: '',
    password: '',
    national_id: '',
  });
  const [errors, setErrors] = useState({});
  const [agreed, setAgreed] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [banner, setBanner] = useState(null);
  const submitLock = useRef(false);

  const set = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
    if (errors[key]) setErrors((e) => ({ ...e, [key]: null }));
  };

  const focusScroll = (key) => () => scrollInputIntoView(scrollRef, fieldRefs[key], 28);

  const validate = () => {
    const next = {};
    if (!String(form.full_name || '').trim() || String(form.full_name).trim().length < 2) {
      next.full_name = t('errFullNameRequired');
    }
    const phone = normalizeE164(form.phone);
    if (!phone || !isValidPhone(phone)) next.phone = t('phoneFormatHint');
    if (!looksLikeEmail(form.email)) next.email = t('provideRealEmail');
    if (!strongEnough(form.password)) next.password = t('errPasswordWeak');
    if (role === 'rider' && String(form.national_id || '').trim().length < 5) {
      next.national_id = t('nationalIdRequired');
    }
    if (!agreed) next.terms = t('errAgreeTerms');
    setErrors(next);
    const first = Object.keys(next)[0];
    if (first && fieldRefs[first]?.current) {
      scrollInputIntoView(scrollRef, fieldRefs[first], 28);
    }
    return { ok: Object.keys(next).length === 0, phone };
  };

  const onSubmit = async () => {
    if (submitLock.current) return;
    const { ok, phone } = validate();
    if (!ok) {
      showToast(t('fixCheckFields'), 'error');
      return;
    }
    submitLock.current = true;
    setLoading(true);
    setBanner(null);
    try {
      const result = await register({
        full_name: form.full_name.trim(),
        phone,
        email: form.email.trim().toLowerCase(),
        password: form.password,
        role,
        national_id: role === 'rider' ? form.national_id.trim() : undefined,
      });
      const okMsg = result?.needs_email_verification
        ? t('registerSuccessVerify')
        : t('registerSuccessBody');
      const full = `${t('registerSuccess')} ${okMsg}`;
      setBanner({ type: 'success', text: full });
      showToast(t('registerSuccess'), 'success');
    } catch (err) {
      const msg =
        localizedError(t, err?.response?.data?.message || err.message) || t('registerFailedShort');
      setBanner({ type: 'error', text: msg });
      showToast(msg, 'error');
    } finally {
      submitLock.current = false;
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : 'height'}
      keyboardVerticalOffset={Platform.OS === 'ios' ? 8 : 0}
    >
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={[
          styles.scroll,
          { paddingTop: insets.top + 16, paddingBottom: insets.bottom + 36 },
        ]}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="interactive"
        showsVerticalScrollIndicator={false}
      >
        <TouchableOpacity
          onPress={() => {
            if (navigation.canGoBack?.()) navigation.goBack();
            else navigation.navigate('Landing');
          }}
          style={styles.backLink}
        >
          <Text style={styles.backText}>← {t('backHome')}</Text>
        </TouchableOpacity>

        <Image source={require('../../assets/app-logo.png')} style={styles.appIcon} />
        <Text style={styles.brand}>{t('appName')}</Text>
        <Text style={styles.tagline}>{t('tagline')}</Text>
        <Text style={styles.title}>{t('createAccount')}</Text>
        <Text style={styles.sub}>{t('joinGendaSub')}</Text>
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
            {['passenger', 'rider'].map((r) => {
              const on = role === r;
              return (
                <TouchableOpacity
                  key={r}
                  style={[styles.roleChip, on && styles.roleChipActive]}
                  onPress={() => setRole(r)}
                  activeOpacity={0.88}
                >
                  <Text style={[styles.roleText, on && styles.roleTextActive]}>
                    {r === 'passenger' ? t('passenger') : t('motoRider')}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>

          {role === 'rider' ? (
            <View ref={fieldRefs.national_id} collapsable={false}>
              <Field
                label={`${t('nationalId')} *`}
                value={form.national_id}
                onChangeText={(v) => set('national_id', v)}
                onFocus={focusScroll('national_id')}
                keyboardType="number-pad"
                error={errors.national_id}
                placeholder={t('nationalIdPlaceholder')}
              />
            </View>
          ) : null}

          <View ref={fieldRefs.phone} collapsable={false}>
            <PhoneInputField
              label={`${t('phone')} *`}
              value={form.phone}
              onChangeE164={(v) => set('phone', v)}
              onFocus={focusScroll('phone')}
              error={errors.phone}
              t={t}
            />
          </View>

          <View ref={fieldRefs.full_name} collapsable={false}>
            <Field
              label={`${t('fullName')} *`}
              value={form.full_name}
              onChangeText={(v) => set('full_name', v)}
              onFocus={focusScroll('full_name')}
              error={errors.full_name}
              placeholder={t('yourName')}
              autoCapitalize="words"
            />
          </View>

          <View ref={fieldRefs.email} collapsable={false}>
            <Field
              label={`${t('email')} *`}
              value={form.email}
              onChangeText={(v) => set('email', v)}
              onFocus={focusScroll('email')}
              error={errors.email}
              autoCapitalize="none"
              keyboardType="email-address"
              placeholder="name@email.com"
            />
          </View>

          <View ref={fieldRefs.password} collapsable={false}>
            <Text style={styles.label}>{`${t('password')} *`}</Text>
            <View style={[styles.passWrap, errors.password && styles.inputError]}>
              <TextInput
                style={styles.passInput}
                value={form.password}
                onChangeText={(v) => set('password', v)}
                onFocus={focusScroll('password')}
                placeholder="••••••••"
                placeholderTextColor={Colors.muted}
                secureTextEntry={!showPassword}
                autoCapitalize="none"
              />
              <TouchableOpacity
                onPress={() => setShowPassword((s) => !s)}
                style={styles.eyeBtn}
                hitSlop={10}
              >
                <FontAwesome5
                  name={showPassword ? 'eye-slash' : 'eye'}
                  size={15}
                  color={Colors.muted}
                />
              </TouchableOpacity>
            </View>
            {errors.password ? <Text style={styles.errorText}>{errors.password}</Text> : null}
          </View>

          <TouchableOpacity
            style={styles.termsRow}
            onPress={() => {
              setAgreed((v) => !v);
              if (errors.terms) setErrors((e) => ({ ...e, terms: null }));
            }}
            activeOpacity={0.85}
          >
            <View style={[styles.check, agreed && styles.checkOn]}>
              {agreed ? <FontAwesome5 name="check" size={10} color={Colors.onCta} solid /> : null}
            </View>
            <Text style={styles.termsText}>
              {t('agreeTermsPrefix')}{' '}
              <Text
                style={styles.termsLink}
                onPress={() => appNavigate(navigation, 'PrivacyPolicy')}
              >
                {t('termsAndPrivacy')}
              </Text>
            </Text>
          </TouchableOpacity>
          {errors.terms ? <Text style={styles.errorText}>{errors.terms}</Text> : null}

          <TouchableOpacity
            style={[styles.btn, loading && { opacity: 0.7 }]}
            onPress={onSubmit}
            disabled={loading}
            activeOpacity={0.9}
          >
            {loading ? (
              <ActivityIndicator color={Colors.onCta} />
            ) : (
              <Text style={styles.btnText}>{t('register')}</Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity onPress={() => navigation.navigate('Login')}>
            <Text style={styles.link}>
              {t('haveAccount')} <Text style={styles.linkStrong}>{t('signIn')}</Text>
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

function Field({ label, error, ...props }) {
  return (
    <View style={{ marginBottom: 4 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={[styles.input, error && styles.inputError]}
        placeholderTextColor={Colors.muted}
        {...props}
      />
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
    ...(Platform.OS === 'web'
      ? {
          // @ts-ignore web-only
          backgroundImage: 'linear-gradient(160deg, #E8EEF8 0%, #F5F7FB 45%, #FFF8E0 100%)',
          minHeight: '100vh',
        }
      : null),
  },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: 24,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
  },
  backLink: { marginBottom: 8 },
  backText: { color: Colors.secondary, fontWeight: '700' },
  appIcon: {
    width: 96,
    height: 96,
    borderRadius: 22,
    alignSelf: 'center',
    marginBottom: 12,
    ...elevation(1),
  },
  brand: {
    fontSize: 36,
    fontWeight: '700',
    color: Colors.primary,
    textAlign: 'center',
    letterSpacing: -0.5,
  },
  tagline: {
    fontSize: 15,
    color: Colors.muted,
    textAlign: 'center',
    marginTop: 6,
  },
  title: {
    marginTop: 14,
    fontSize: 22,
    fontWeight: '800',
    color: Colors.onSurface,
    textAlign: 'center',
  },
  sub: {
    color: Colors.muted,
    marginTop: 6,
    marginBottom: 10,
    textAlign: 'center',
    fontSize: 14,
    lineHeight: 20,
  },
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
  roleRow: {
    flexDirection: 'row',
    backgroundColor: Colors.primarySoft,
    borderRadius: 14,
    padding: 4,
    marginBottom: 8,
  },
  roleChip: {
    flex: 1,
    paddingVertical: 12,
    borderRadius: 11,
    alignItems: 'center',
  },
  roleChipActive: {
    backgroundColor: Colors.cta,
  },
  roleText: { color: Colors.muted, fontWeight: '700', fontSize: 14 },
  roleTextActive: { color: Colors.onCta },
  label: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.muted,
    marginBottom: 6,
    marginTop: 12,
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
  inputError: {
    borderColor: Colors.danger,
    backgroundColor: 'rgba(229,72,77,0.05)',
  },
  passWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: Radius.md,
    backgroundColor: Colors.background,
    paddingRight: 8,
  },
  passInput: {
    flex: 1,
    paddingHorizontal: 14,
    paddingVertical: 14,
    fontSize: 16,
    color: Colors.onSurface,
  },
  eyeBtn: { padding: 8 },
  errorText: {
    marginTop: 6,
    color: Colors.danger,
    fontSize: 12,
    fontWeight: '600',
  },
  termsRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginTop: 16,
  },
  check: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: Colors.border,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  checkOn: {
    backgroundColor: Colors.cta,
    borderColor: Colors.cta,
  },
  termsText: {
    flex: 1,
    color: Colors.muted,
    fontSize: 13,
    lineHeight: 19,
    fontWeight: '500',
  },
  termsLink: {
    color: Colors.primary,
    fontWeight: '800',
  },
  btn: {
    backgroundColor: Colors.cta,
    height: Button.height,
    borderRadius: Button.radius,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 22,
  },
  btnText: { color: Colors.onCta, fontSize: 16, fontWeight: '800' },
  link: {
    color: Colors.secondary,
    textAlign: 'center',
    marginTop: 20,
    fontSize: 14,
    fontWeight: '600',
  },
  linkStrong: { color: Colors.primary, fontWeight: '800' },
});
