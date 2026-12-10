import React, { useState, useRef, useEffect } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  Modal,
  TouchableOpacity,
  KeyboardAvoidingView,
  Keyboard,
  Platform,
  ActivityIndicator,
  Pressable,
  ScrollView,
  Alert,
  useWindowDimensions,
} from 'react-native';
import { FontAwesome5 } from '@expo/vector-icons';
import { Colors } from '../constants/brand';
import GendaLogo from './GendaLogo';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import { authApi } from '../services/api';
import { localizedError } from '../utils/errors';
import { normalizeLoginId, normalizeE164, isValidPhone, looksLikeEmail } from '../utils/phone';
import PhoneInputField from './PhoneInputField';
import { scrollInputIntoView } from '../utils/formScroll';
import { blurActiveWebElement } from '../utils/webA11y';

function strongEnough(password) {
  const p = String(password || '');
  return p.length >= 8 && /[A-Za-z]/.test(p) && /\d/.test(p);
}

export default function AuthModal({ visible, onClose, initialMode = 'login' }) {
  const { width, height } = useWindowDimensions();
  const { login, register } = useAuth();
  const { t } = useLanguage();
  const { showToast } = useToast();
  useEffect(() => {
    if (visible) blurActiveWebElement();
  }, [visible]);
  const [mode, setMode] = useState(initialMode);
  const [loading, setLoading] = useState(false);
  const submitLock = useRef(false);
  const scrollRef = useRef(null);
  const fieldRefs = {
    full_name: useRef(null),
    phone: useRef(null),
    email: useRef(null),
    password: useRef(null),
    national_id: useRef(null),
    code: useRef(null),
    new_password: useRef(null),
  };
  const [formMessage, setFormMessage] = useState(null);
  const [errors, setErrors] = useState({});
  const [agreed, setAgreed] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  const [showNewPassword, setShowNewPassword] = useState(false);
  const [form, setForm] = useState({
    full_name: '',
    phone: '',
    email: '',
    password: '',
    code: '',
    new_password: '',
    role: 'passenger',
    national_id: '',
  });

  const isPhone = width < 480;
  const cardWidth = Math.min(width - (isPhone ? 24 : 48), 440);
  const cardMaxH = Math.min(height * 0.92, isPhone ? height - 36 : 680);

  React.useEffect(() => {
    if (visible) {
      setMode(initialMode);
      setShowPassword(false);
      setShowNewPassword(false);
      setFormMessage(null);
      setErrors({});
      setAgreed(false);
    }
  }, [visible, initialMode]);

  const set = (k, v) => {
    setForm((f) => ({ ...f, [k]: v }));
    if (errors[k]) setErrors((e) => ({ ...e, [k]: null }));
  };

  const [kbHeight, setKbHeight] = React.useState(0);
  const focusedKeyRef = React.useRef(null);

  React.useEffect(() => {
    if (!visible) return undefined;
    const showEvt = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvt = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const show = Keyboard.addListener(showEvt, (e) => {
      const h = e?.endCoordinates?.height || 0;
      setKbHeight(h);
      if (focusedKeyRef.current && fieldRefs[focusedKeyRef.current]) {
        scrollInputIntoView(scrollRef, fieldRefs[focusedKeyRef.current], {
          topGap: 12,
          aboveKeyboard: 280,
          keyboardHeight: h,
        });
      }
    });
    const hide = Keyboard.addListener(hideEvt, () => setKbHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, [visible]);

  const focusScroll = (key) => () => {
    focusedKeyRef.current = key;
    scrollInputIntoView(scrollRef, fieldRefs[key], {
      topGap: 12,
      aboveKeyboard: 280,
      keyboardHeight: kbHeight || 280,
    });
  };

  const flash = (type, text) => {
    setFormMessage({ type, text });
    showToast(text, type === 'error' ? 'error' : type === 'success' ? 'success' : 'info');
  };

  const validateRegister = () => {
    const next = {};
    if (!String(form.full_name || '').trim() || String(form.full_name).trim().length < 2) {
      next.full_name = t('errFullNameRequired');
    }
    const phone = normalizeE164(form.phone);
    if (!phone || !isValidPhone(phone)) next.phone = t('phoneFormatHint');
    if (!looksLikeEmail(form.email)) next.email = t('provideRealEmail');
    if (!strongEnough(form.password)) next.password = t('errPasswordWeak');
    if (form.role === 'rider' && String(form.national_id || '').trim().length < 5) {
      next.national_id = t('nationalIdRequired');
    }
    if (!agreed) next.terms = t('errAgreeTerms');
    setErrors(next);
    const first = Object.keys(next)[0];
    if (first && fieldRefs[first]?.current) {
      scrollInputIntoView(scrollRef, fieldRefs[first], 24);
    }
    return { ok: !Object.keys(next).length, phone };
  };

  const onSubmit = async () => {
    if (submitLock.current) return;
    submitLock.current = true;
    setLoading(true);
    setFormMessage(null);
    try {
      if (mode === 'login') {
        const username = normalizeLoginId(form.phone);
        const next = {};
        if (!username) next.phone = t('loginIdInvalid');
        if (!form.password) next.password = t('passwordRequired');
        if (Object.keys(next).length) {
          setErrors(next);
          flash('error', t('fixCheckFields'));
          return;
        }
        await login(username, form.password);
        onClose();
        showToast(t('welcomeBack'), 'success');
      } else if (mode === 'register') {
        const { ok, phone } = validateRegister();
        if (!ok) {
          flash('error', t('fixCheckFields'));
          return;
        }
        const result = await register({
          full_name: form.full_name.trim(),
          phone,
          email: form.email.trim().toLowerCase(),
          password: form.password,
          role: form.role,
          national_id: form.role === 'rider' ? form.national_id.trim() : undefined,
        });
        const okMsg = result?.needs_email_verification
          ? t('registerSuccessVerify')
          : t('registerSuccessBody');
        flash('success', `${t('registerSuccess')} ${okMsg}`);
        onClose();
      } else if (mode === 'forgot') {
        const username = normalizeLoginId(form.phone);
        if (!username) {
          setErrors({ phone: t('emailOrPhonePasswordRequired') });
          flash('error', t('emailOrPhonePasswordRequired'));
          return;
        }
        const { data } = await authApi.forgotPassword({ username });
        Alert.alert(
          t('resetCodeSent'),
          data.message +
            (data.data?.demo_code ? `\n${t('codeLabel')}: ${data.data.demo_code}` : '')
        );
        setMode('reset');
      } else if (mode === 'reset') {
        const username = normalizeLoginId(form.phone);
        await authApi.resetPassword({
          username,
          code: form.code.trim(),
          new_password: form.new_password,
        });
        flash('success', t('passwordUpdated'));
        setMode('login');
      }
    } catch (err) {
      const msg = err?.response?.data?.message || err.message;
      const text = localizedError(t, msg) || msg || t('registerFailedShort');
      flash('error', text);
    } finally {
      submitLock.current = false;
      setLoading(false);
    }
  };

  const title =
    mode === 'login'
      ? null
      : mode === 'register'
        ? null
        : mode === 'forgot'
          ? t('forgotTitle')
          : t('setNewPassword');

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : Platform.OS === 'android' ? 'height' : undefined}
          style={[styles.centerWrap, kbHeight > 0 && styles.centerWrapKb]}
          pointerEvents="box-none"
          keyboardVerticalOffset={Platform.OS === 'ios' ? 12 : 0}
        >
          <Pressable
            style={[
              styles.card,
              {
                width: cardWidth,
                maxHeight: kbHeight > 0 ? Math.max(320, cardMaxH - 8) : cardMaxH,
                paddingHorizontal: isPhone ? 16 : 22,
                marginTop: kbHeight > 0 ? 8 : 0,
              },
            ]}
            onPress={(e) => e.stopPropagation()}
          >
            <TouchableOpacity style={styles.close} onPress={onClose} hitSlop={14}>
              <FontAwesome5 name="times" size={15} color={Colors.muted} />
            </TouchableOpacity>

            <View style={styles.brandBlock}>
              <GendaLogo size={28} framed />
            </View>

            {title ? (
              <Text style={[styles.title, isPhone && styles.titlePhone]}>{title}</Text>
            ) : null}
            {formMessage ? (
              <View
                style={[
                  styles.formMsg,
                  formMessage.type === 'error' ? styles.formMsgError : styles.formMsgOk,
                ]}
              >
                <Text
                  style={[
                    styles.formMsgText,
                    formMessage.type === 'error' ? styles.formMsgTextError : styles.formMsgTextOk,
                  ]}
                >
                  {formMessage.text}
                </Text>
              </View>
            ) : null}

            <ScrollView
              ref={scrollRef}
              keyboardShouldPersistTaps="handled"
              keyboardDismissMode="interactive"
              showsVerticalScrollIndicator={false}
              nestedScrollEnabled
              bounces={false}
              style={styles.formScroll}
              contentContainerStyle={[
                styles.formContent,
                { paddingBottom: 28 + (kbHeight > 0 ? kbHeight + 40 : 0) },
              ]}
              automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
            >
              {mode === 'register' && (
                <View style={styles.roleRow}>
                  {['passenger', 'rider'].map((r) => (
                    <TouchableOpacity
                      key={r}
                      style={[styles.roleChip, form.role === r && styles.roleChipOn]}
                      onPress={() => set('role', r)}
                    >
                      <Text style={[styles.roleText, form.role === r && styles.roleTextOn]}>
                        {r === 'passenger' ? t('passenger') : t('motoRider')}
                      </Text>
                    </TouchableOpacity>
                  ))}
                </View>
              )}

              {mode === 'register' && form.role === 'rider' && (
                <View ref={fieldRefs.national_id} collapsable={false}>
                  <Field
                    label={`${t('nationalId')} *`}
                    value={form.national_id}
                    onChangeText={(v) => set('national_id', v)}
                    onFocus={focusScroll('national_id')}
                    placeholder={t('nationalIdPlaceholder')}
                    keyboardType="number-pad"
                    error={errors.national_id}
                  />
                </View>
              )}

              {mode === 'register' ? (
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
              ) : (
                <View ref={fieldRefs.phone} collapsable={false}>
                  <Field
                    label={t('emailOrPhone')}
                    value={form.phone}
                    onChangeText={(v) => set('phone', v)}
                    onFocus={focusScroll('phone')}
                    placeholder={t('emailOrPhonePlaceholder')}
                    autoCapitalize="none"
                    keyboardType="email-address"
                    autoCorrect={false}
                    error={errors.phone}
                  />
                </View>
              )}

              {mode === 'register' && (
                <>
                  <View ref={fieldRefs.full_name} collapsable={false}>
                    <Field
                      label={`${t('fullName')} *`}
                      value={form.full_name}
                      onChangeText={(v) => set('full_name', v)}
                      onFocus={focusScroll('full_name')}
                      placeholder={t('yourName')}
                      autoCapitalize="words"
                      error={errors.full_name}
                    />
                  </View>
                  <View ref={fieldRefs.email} collapsable={false}>
                    <Field
                      label={`${t('email')} *`}
                      value={form.email}
                      onChangeText={(v) => set('email', v)}
                      onFocus={focusScroll('email')}
                      placeholder="name@email.com"
                      autoCapitalize="none"
                      keyboardType="email-address"
                      autoCorrect={false}
                      error={errors.email}
                    />
                  </View>
                </>
              )}

              {(mode === 'login' || mode === 'register') && (
                <View ref={fieldRefs.password} collapsable={false}>
                  <PasswordField
                    label={`${t('password')}${mode === 'register' ? ' *' : ''}`}
                    value={form.password}
                    onChangeText={(v) => set('password', v)}
                    onFocus={focusScroll('password')}
                    visible={showPassword}
                    onToggle={() => setShowPassword((s) => !s)}
                    error={errors.password}
                  />
                </View>
              )}

              {mode === 'reset' && (
                <>
                  <View ref={fieldRefs.code} collapsable={false}>
                    <Field
                      label={t('resetCode')}
                      value={form.code}
                      onChangeText={(v) => set('code', v)}
                      onFocus={focusScroll('code')}
                      placeholder="123456"
                      keyboardType="number-pad"
                    />
                  </View>
                  <View ref={fieldRefs.new_password} collapsable={false}>
                    <PasswordField
                      label={t('newPassword')}
                      value={form.new_password}
                      onChangeText={(v) => set('new_password', v)}
                      onFocus={focusScroll('new_password')}
                      visible={showNewPassword}
                      onToggle={() => setShowNewPassword((s) => !s)}
                    />
                  </View>
                </>
              )}

              {mode === 'register' && (
                <>
                  <TouchableOpacity
                    style={styles.termsRow}
                    onPress={() => {
                      setAgreed((v) => !v);
                      if (errors.terms) setErrors((e) => ({ ...e, terms: null }));
                    }}
                  >
                    <View style={[styles.check, agreed && styles.checkOn]}>
                      {agreed ? (
                        <FontAwesome5 name="check" size={10} color={Colors.onCta} solid />
                      ) : null}
                    </View>
                    <Text style={styles.termsText}>
                      {t('agreeTermsPrefix')} {t('termsAndPrivacy')}
                    </Text>
                  </TouchableOpacity>
                  {errors.terms ? <Text style={styles.errorText}>{errors.terms}</Text> : null}
                </>
              )}

              <TouchableOpacity
                style={[styles.btn, loading && { opacity: 0.7 }]}
                onPress={onSubmit}
                disabled={loading}
                activeOpacity={0.9}
              >
                {loading ? (
                  <ActivityIndicator color={Colors.onCta} />
                ) : (
                  <Text style={styles.btnText}>
                    {mode === 'login'
                      ? t('signIn')
                      : mode === 'register'
                        ? t('register')
                        : mode === 'forgot'
                          ? t('sendResetCode')
                          : t('updatePassword')}
                  </Text>
                )}
              </TouchableOpacity>

              {mode === 'login' && (
                <TouchableOpacity onPress={() => setMode('forgot')} style={styles.linkWrap}>
                  <Text style={styles.link}>{t('forgotPassword')}</Text>
                </TouchableOpacity>
              )}

              <View style={styles.switchRow}>
                {mode === 'login' ? (
                  <TouchableOpacity onPress={() => setMode('register')}>
                    <Text style={styles.switchStrong}>{t('signUp')}</Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity onPress={() => setMode('login')}>
                    <Text style={styles.switchStrong}>{t('signIn')}</Text>
                  </TouchableOpacity>
                )}
              </View>
            </ScrollView>
          </Pressable>
        </KeyboardAvoidingView>
      </View>
    </Modal>
  );
}

function Field({ label, error, ...props }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={[
          styles.input,
          focused && styles.inputFocused,
          error && styles.inputError,
        ]}
        placeholderTextColor={Colors.muted}
        autoCapitalize="none"
        underlineColorAndroid="transparent"
        textAlignVertical="center"
        selectionColor={Colors.primary}
        {...props}
        onFocus={(e) => {
          setFocused(true);
          props.onFocus?.(e);
        }}
        onBlur={(e) => {
          setFocused(false);
          props.onBlur?.(e);
        }}
      />
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </View>
  );
}

function PasswordField({ label, value, onChangeText, onFocus, visible, onToggle, error }) {
  const [focused, setFocused] = useState(false);
  return (
    <View style={{ marginBottom: 14 }}>
      <Text style={styles.label}>{label}</Text>
      <View
        style={[
          styles.passWrap,
          focused && styles.inputFocused,
          error && styles.inputError,
        ]}
      >
        <TextInput
          style={styles.passInput}
          value={value}
          onChangeText={onChangeText}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={() => setFocused(false)}
          placeholder="••••••••"
          placeholderTextColor={Colors.muted}
          secureTextEntry={!visible}
          autoCapitalize="none"
          underlineColorAndroid="transparent"
          textAlignVertical="center"
          selectionColor={Colors.primary}
        />
        <TouchableOpacity onPress={onToggle} style={styles.eyeBtn} hitSlop={10}>
          <FontAwesome5
            name={visible ? 'eye-slash' : 'eye'}
            size={15}
            color={focused ? Colors.primary : Colors.muted}
          />
        </TouchableOpacity>
      </View>
      {error ? <Text style={styles.errorText}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'transparent',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 16,
  },
  centerWrap: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerWrapKb: {
    justifyContent: 'flex-start',
    paddingTop: 8,
  },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: 22,
    paddingTop: 18,
    paddingBottom: 16,
    overflow: 'hidden',
    ...Platform.select({
      web: {
        boxShadow: '0 24px 64px rgba(11,31,58,0.28)',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.65)',
      },
      default: {
        shadowColor: '#0B1F3A',
        shadowOpacity: 0.22,
        shadowRadius: 24,
        shadowOffset: { width: 0, height: 12 },
        elevation: 12,
      },
    }),
  },
  close: {
    position: 'absolute',
    right: 12,
    top: 12,
    width: 36,
    height: 36,
    borderRadius: 12,
    backgroundColor: Colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 2,
  },
  brandBlock: {
    alignItems: 'center',
    marginBottom: 6,
    marginTop: 2,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: Colors.onSurface,
    textAlign: 'center',
    letterSpacing: -0.3,
    marginBottom: 12,
  },
  titlePhone: { fontSize: 20 },
  formMsg: {
    borderRadius: 12,
    paddingVertical: 10,
    paddingHorizontal: 12,
    marginBottom: 12,
    borderWidth: 1,
  },
  formMsgOk: {
    backgroundColor: 'rgba(34,197,94,0.12)',
    borderColor: 'rgba(34,197,94,0.35)',
  },
  formMsgError: {
    backgroundColor: 'rgba(229,72,77,0.1)',
    borderColor: 'rgba(229,72,77,0.35)',
  },
  formMsgText: {
    fontSize: 13,
    fontWeight: '600',
    textAlign: 'center',
    lineHeight: 18,
  },
  formMsgTextOk: { color: '#15803D' },
  formMsgTextError: { color: Colors.danger },
  formScroll: { flexGrow: 0 },
  formContent: { paddingBottom: 120 },
  label: { fontSize: 12, fontWeight: '700', color: Colors.muted, marginBottom: 8 },
  input: {
    borderWidth: 1.5,
    borderColor: Colors.border,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    paddingVertical: Platform.OS === 'ios' ? 15 : 13,
    minHeight: 56,
    fontSize: 17,
    fontWeight: '600',
    color: Colors.onSurface,
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : null),
  },
  inputFocused: {
    borderColor: Colors.primary,
    backgroundColor: '#FFFFFF',
    ...Platform.select({
      web: { boxShadow: '0 0 0 3px rgba(59,125,216,0.18)' },
      default: {},
    }),
  },
  inputError: {
    borderColor: Colors.danger,
    backgroundColor: 'rgba(229,72,77,0.04)',
  },
  errorText: {
    marginTop: 6,
    color: Colors.danger,
    fontSize: 12,
    fontWeight: '600',
  },
  passWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    borderWidth: 1.5,
    borderColor: Colors.border,
    borderRadius: 14,
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 14,
    minHeight: 56,
  },
  passInput: {
    flex: 1,
    paddingVertical: Platform.OS === 'ios' ? 15 : 13,
    fontSize: 17,
    fontWeight: '600',
    color: Colors.onSurface,
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : null),
  },
  eyeBtn: { paddingLeft: 10, paddingVertical: 8 },
  roleRow: {
    flexDirection: 'row',
    backgroundColor: Colors.primarySoft,
    borderRadius: 999,
    padding: 4,
    marginBottom: 14,
  },
  roleChip: {
    flex: 1,
    borderRadius: 999,
    paddingVertical: 10,
    alignItems: 'center',
  },
  roleChipOn: { backgroundColor: Colors.cta },
  roleText: { fontWeight: '700', color: Colors.muted, fontSize: 13 },
  roleTextOn: { color: Colors.onCta },
  termsRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 10,
    marginBottom: 4,
    marginTop: 8,
  },
  check: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    borderColor: Colors.border,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 1,
  },
  checkOn: { backgroundColor: Colors.cta, borderColor: Colors.cta },
  termsText: { flex: 1, color: Colors.muted, fontSize: 12, lineHeight: 18, fontWeight: '500' },
  btn: {
    backgroundColor: Colors.cta,
    borderRadius: 999,
    height: 52,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 18,
  },
  btnText: { color: Colors.onCta, fontWeight: '800', fontSize: 16 },
  linkWrap: { alignItems: 'center', marginTop: 12 },
  link: { color: Colors.primary, fontWeight: '700', fontSize: 13 },
  switchRow: { alignItems: 'center', marginTop: 14, marginBottom: 2 },
  switchText: { color: Colors.muted, fontSize: 13 },
  switchStrong: { color: Colors.primary, fontWeight: '800' },
});
