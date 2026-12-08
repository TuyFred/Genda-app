import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TouchableOpacity,
  StyleSheet,
  ScrollView,
  KeyboardAvoidingView,
  Keyboard,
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
import { AnimatedScreen, GendaButton, GendaInput, hapticError, hapticSuccess } from '../ui';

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
  const focusedRef = useRef(null);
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
  const [loading, setLoading] = useState(false);
  const [banner, setBanner] = useState(null);
  const [kbHeight, setKbHeight] = useState(0);
  const submitLock = useRef(false);
  const keyboardOpen = kbHeight > 0;

  useEffect(() => {
    const showEvt = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvt = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvt, (e) => {
      const h = e?.endCoordinates?.height || 0;
      setKbHeight(h);
      if (focusedRef.current) {
        scrollInputIntoView(scrollRef, focusedRef.current, {
          keyboardHeight: h,
          topGap: 16,
          aboveKeyboard: 170,
        });
      }
    });
    const hide = Keyboard.addListener(hideEvt, () => setKbHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const set = (key, value) => {
    setForm((f) => ({ ...f, [key]: value }));
    if (errors[key]) setErrors((e) => ({ ...e, [key]: null }));
  };

  const focusScroll = (key) => () => {
    focusedRef.current = fieldRefs[key];
    scrollInputIntoView(scrollRef, fieldRefs[key], {
      keyboardHeight: kbHeight,
      topGap: 16,
      aboveKeyboard: 170,
    });
  };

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
      scrollInputIntoView(scrollRef, fieldRefs[first], {
        keyboardHeight: kbHeight,
        topGap: 16,
        aboveKeyboard: 170,
      });
    }
    return { ok: Object.keys(next).length === 0, phone, missing: next };
  };

  const onSubmit = async () => {
    if (submitLock.current) return;
    const { ok, phone, missing } = validate();
    if (!ok) {
      hapticError();
      const needed = Object.keys(missing || {})
        .filter((k) => k !== 'terms')
        .map((k) => {
          if (k === 'full_name') return t('fullName');
          if (k === 'phone') return t('phone');
          if (k === 'email') return t('email');
          if (k === 'password') return t('password');
          if (k === 'national_id') return t('nationalId');
          return k;
        });
      if (missing?.terms) needed.push(t('termsAndPrivacy'));
      const hint =
        t('formRequiredHint', { fields: needed.join(', ') }) ||
        `${t('formCheckFields')}: ${needed.join(', ')}`;
      showToast(hint, 'error');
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
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        keyboardVerticalOffset={Platform.OS === 'ios' ? insets.top : 0}
      >
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={[
            styles.scroll,
            {
              paddingTop: keyboardOpen ? insets.top + 6 : insets.top + 16,
              paddingBottom: Math.max(insets.bottom, 16) + 56 + kbHeight + (keyboardOpen ? 100 : 0),
            },
          ]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          showsVerticalScrollIndicator={false}
          automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
        >
          {!keyboardOpen ? (
            <TouchableOpacity
              onPress={() => {
                if (navigation.canGoBack?.()) navigation.goBack();
                else navigation.navigate('Landing');
              }}
              style={styles.back}
            >
              <Text style={styles.backText}>← {t('backHome') || 'Back'}</Text>
            </TouchableOpacity>
          ) : null}

          <View style={[styles.hero, keyboardOpen && styles.heroCompact]}>
            {!keyboardOpen ? (
              <Image source={require('../../assets/app-logo.png')} style={styles.appIcon} />
            ) : null}
            <Text style={[styles.title, keyboardOpen && styles.titleCompact]}>
              {t('signUp') || 'Sign Up'}
            </Text>
          </View>

          {banner && !keyboardOpen ? (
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

          {!keyboardOpen ? (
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
          ) : null}

          {role === 'rider' ? (
            <View ref={fieldRefs.national_id} collapsable={false} style={styles.fieldBlock}>
              <GendaInput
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

          <View ref={fieldRefs.full_name} collapsable={false} style={styles.fieldBlock}>
            <GendaInput
              label={`${t('fullName')} *`}
              value={form.full_name}
              onChangeText={(v) => set('full_name', v)}
              onFocus={focusScroll('full_name')}
              error={errors.full_name}
              placeholder={t('yourName')}
              autoCapitalize="words"
              textContentType="name"
              autoComplete="name"
            />
          </View>

          <View ref={fieldRefs.phone} collapsable={false} style={styles.fieldBlock}>
            <PhoneInputField
              label={`${t('phone')} *`}
              value={form.phone}
              onChangeE164={(v) => set('phone', v)}
              onFocus={focusScroll('phone')}
              error={errors.phone}
              t={t}
            />
          </View>

          <View ref={fieldRefs.email} collapsable={false} style={styles.fieldBlock}>
            <GendaInput
              label={`${t('email')} *`}
              value={form.email}
              onChangeText={(v) => set('email', v)}
              onFocus={focusScroll('email')}
              error={errors.email}
              autoCapitalize="none"
              keyboardType="email-address"
              placeholder="name@email.com"
              textContentType="emailAddress"
              autoComplete="email"
              autoCorrect={false}
            />
          </View>

          <View ref={fieldRefs.password} collapsable={false} style={styles.fieldBlock}>
            <GendaInput
              label={`${t('password')} *`}
              value={form.password}
              onChangeText={(v) => set('password', v)}
              onFocus={focusScroll('password')}
              error={errors.password}
              secureTextEntry
              placeholder="••••••••"
              textContentType="newPassword"
              autoComplete="password-new"
            />
          </View>

          {!keyboardOpen ? (
            <>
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
                  <Text
                    style={styles.termsLink}
                    onPress={() => appNavigate(navigation, 'PrivacyPolicy')}
                  >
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
                title={t('signIn')}
                variant="muted"
                haptic="light"
                onPress={() => navigation.navigate('Login')}
                style={styles.authLinkBtn}
                textStyle={styles.link}
              />
            </>
          ) : (
            <GendaButton
              title={t('register') || 'Continue'}
              onPress={onSubmit}
              loading={loading}
              haptic="medium"
              style={styles.btn}
            />
          )}
        </ScrollView>
      </KeyboardAvoidingView>
    </AnimatedScreen>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: Colors.background },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: 24,
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
  },
  back: {
    marginBottom: 10,
    alignSelf: 'flex-start',
    backgroundColor: Colors.surface,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  backText: { color: Colors.primary, fontSize: 14, fontWeight: '700' },
  hero: {
    backgroundColor: Colors.surface,
    borderRadius: 16,
    paddingVertical: 12,
    paddingHorizontal: 14,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
  },
  heroCompact: {
    paddingVertical: 6,
    marginBottom: 6,
  },
  appIcon: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignSelf: 'center',
    marginBottom: 8,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: Colors.onSurface,
    textAlign: 'center',
  },
  titleCompact: { fontSize: 18 },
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
    backgroundColor: Colors.surface,
    borderRadius: 999,
    padding: 4,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  roleChip: {
    flex: 1,
    paddingVertical: 11,
    borderRadius: 999,
    alignItems: 'center',
  },
  roleChipActive: { backgroundColor: Colors.cta },
  roleText: { color: Colors.muted, fontWeight: '700', fontSize: 13 },
  roleTextActive: { color: '#fff' },
  fieldBlock: {
    backgroundColor: Colors.surface,
    borderRadius: 16,
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 2,
    marginBottom: 10,
    borderWidth: 1,
    borderColor: Colors.border,
  },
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
    marginTop: 8,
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
    marginTop: 18,
  },
  authLinkBtn: {
    marginTop: 12,
    height: 44,
    backgroundColor: 'transparent',
  },
  link: {
    color: Colors.muted,
    textAlign: 'center',
    fontSize: 14,
    fontWeight: '500',
  },
});
