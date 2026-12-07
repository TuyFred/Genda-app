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
import { localizedError } from '../utils/errors';
import { isValidPhone, normalizeE164, looksLikeEmail } from '../utils/phone';
import PhoneInputField from '../components/PhoneInputField';
import { scrollInputIntoView } from '../utils/formScroll';
import { appNavigate } from '../utils/nav';
import { AnimatedScreen, GendaButton, hapticError, hapticSuccess } from '../ui';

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
      hapticError();
      showToast(t('formCheckFields'), 'error');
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
      setBanner({ type: 'success', text: `${t('registerSuccess')} ${okMsg}` });
      showToast(t('registerSuccess'), 'success');
      hapticSuccess();
    } catch (err) {
      const msg =
        localizedError(t, err?.response?.data?.message || err.message) || t('registerFailedShort');
      setBanner({ type: 'error', text: msg });
      showToast(msg, 'error');
      hapticError();
    } finally {
      submitLock.current = false;
      setLoading(false);
    }
  };

  return (
    <AnimatedScreen>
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
          style={styles.back}
        >
          <Text style={styles.backText}>←</Text>
        </TouchableOpacity>

        <Image source={require('../../assets/app-logo.png')} style={styles.appIcon} />
        <Text style={styles.title}>{t('signUp') || 'Sign Up'}</Text>

        {banner ? (
          <View
            style={[styles.banner, banner.type === 'error' ? styles.bannerError : styles.bannerOk]}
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
          <View style={styles.passRow}>
            <TextInput
              style={[styles.underline, styles.passInput, errors.password && styles.inputError]}
              value={form.password}
              onChangeText={(v) => set('password', v)}
              onFocus={focusScroll('password')}
              placeholder="••••••••"
              placeholderTextColor={Colors.muted}
              secureTextEntry={!showPassword}
              autoCapitalize="none"
            />
            <TouchableOpacity onPress={() => setShowPassword((s) => !s)} style={styles.eyeBtn}>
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
            {agreed ? <FontAwesome5 name="check" size={10} color="#fff" solid /> : null}
          </View>
          <Text style={styles.termsText}>
            {t('agreeTermsPrefix')}{' '}
            <Text style={styles.termsLink} onPress={() => appNavigate(navigation, 'PrivacyPolicy')}>
              {t('termsAndPrivacy')}
            </Text>
          </Text>
        </TouchableOpacity>
        {errors.terms ? <Text style={styles.errorText}>{errors.terms}</Text> : null}

        <GendaButton
          title={t('register') || 'Continue'}
          onPress={onSubmit}
          loading={loading}
          haptic="medium"
          style={styles.btn}
        />

        <GendaButton
          title={`${t('haveAccount')} ${t('signIn')}`}
          variant="muted"
          haptic="light"
          onPress={() => navigation.navigate('Login')}
          style={styles.authLinkBtn}
          textStyle={styles.link}
        />
      </ScrollView>
    </KeyboardAvoidingView>
    </AnimatedScreen>
  );
}

function Field({ label, error, style, ...props }) {
  return (
    <View style={{ marginBottom: 4 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={[styles.underline, error && styles.inputError, style]}
        placeholderTextColor={Colors.muted}
        {...props}
      />
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: '#fff' },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: 28,
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
  },
  back: { marginBottom: 4, alignSelf: 'flex-start' },
  backText: { color: Colors.primary, fontSize: 22, fontWeight: '600' },
  appIcon: {
    width: 44,
    height: 44,
    borderRadius: 12,
    alignSelf: 'center',
    marginBottom: 10,
  },
  title: {
    fontSize: 28,
    fontWeight: '800',
    color: Colors.primary,
    textAlign: 'center',
    marginBottom: 16,
  },
  banner: {
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 14,
    marginBottom: 12,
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
  roleRow: {
    flexDirection: 'row',
    backgroundColor: Colors.primarySoft,
    borderRadius: 999,
    padding: 4,
    marginBottom: 10,
  },
  roleChip: {
    flex: 1,
    paddingVertical: 10,
    borderRadius: 999,
    alignItems: 'center',
  },
  roleChipActive: { backgroundColor: Colors.cta },
  roleText: { color: Colors.muted, fontWeight: '700', fontSize: 13 },
  roleTextActive: { color: '#fff' },
  label: {
    fontSize: 12,
    fontWeight: '600',
    color: Colors.muted,
    marginBottom: 4,
    marginTop: 14,
  },
  underline: {
    borderBottomWidth: 1.5,
    borderBottomColor: Colors.primary,
    paddingVertical: 10,
    fontSize: 16,
    color: Colors.onSurface,
  },
  inputError: { borderBottomColor: Colors.danger },
  passRow: { flexDirection: 'row', alignItems: 'center' },
  passInput: { flex: 1 },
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
  termsLink: { color: Colors.primary, fontWeight: '800' },
  btn: {
    backgroundColor: Colors.cta,
    height: 52,
    borderRadius: 999,
    marginTop: 24,
  },
  authLinkBtn: {
    marginTop: 14,
    height: 44,
    backgroundColor: 'transparent',
  },
  btnText: { color: '#fff', fontSize: 16, fontWeight: '800' },
  link: {
    color: Colors.muted,
    textAlign: 'center',
    marginTop: 20,
    fontSize: 14,
    fontWeight: '500',
  },
  linkStrong: { color: Colors.primary, fontWeight: '800' },
});
