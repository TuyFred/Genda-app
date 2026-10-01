import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  StyleSheet,
  Modal,
  TouchableOpacity,
  KeyboardAvoidingView,
  Platform,
  ActivityIndicator,
  Pressable,
  ScrollView,
  Alert,
  useWindowDimensions,
} from 'react-native';
import { FontAwesome5 } from '@expo/vector-icons';
import { Colors } from '../constants/brand';
import CompanyLogo from './CompanyLogo';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import { authApi } from '../services/api';
import { localizedError } from '../utils/errors';
import { normalizeLoginId, normalizeE164, isValidPhone, looksLikeEmail } from '../utils/phone';
import PhoneInputField from './PhoneInputField';

export default function AuthModal({ visible, onClose, initialMode = 'login' }) {
  const { width, height } = useWindowDimensions();
  const { login, register } = useAuth();
  const { t } = useLanguage();
  const { showToast } = useToast();
  const [mode, setMode] = useState(initialMode);
  const [loading, setLoading] = useState(false);
  const [formMessage, setFormMessage] = useState(null);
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
    license_number: '',
    plate_number: '',
    moto_info: '',
    moto_type: 'fuel',
  });

  const isPhone = width < 480;
  const cardWidth = Math.min(width - (isPhone ? 28 : 48), 420);
  const cardMaxH = Math.min(height * 0.9, isPhone ? height - 48 : 640);

  React.useEffect(() => {
    if (visible) {
      setMode(initialMode);
      setShowPassword(false);
      setShowNewPassword(false);
      setFormMessage(null);
    }
  }, [visible, initialMode]);

  const set = (k, v) => setForm((f) => ({ ...f, [k]: v }));

  const flash = (type, text) => {
    setFormMessage({ type, text });
    showToast(text, type === 'error' ? 'error' : type === 'success' ? 'success' : 'info');
  };

  const onSubmit = async () => {
    setLoading(true);
    setFormMessage(null);
    try {
      if (mode === 'login') {
        const username = normalizeLoginId(form.phone);
        if (!username) {
          flash('error', t('loginIdInvalid'));
          return;
        }
        if (!form.password) {
          flash('error', t('passwordRequired'));
          return;
        }
        const asEmail = looksLikeEmail(username);
        const asPhone = isValidPhone(normalizeE164(username)) || isValidPhone(username);
        if (!asEmail && !asPhone && !/^\+?\d{8,15}$/.test(String(username).replace(/[\s-]/g, ''))) {
          flash('error', t('loginIdInvalid'));
          return;
        }
        await login(username, form.password);
        flash('success', t('welcomeBack'));
        onClose();
      } else if (mode === 'register') {
        const phone = normalizeE164(form.phone);
        if (!form.full_name || !phone || !form.email?.trim() || form.password.length < 8) {
          flash('error', t('namePhoneEmailPassword'));
          return;
        }
        if (!/[A-Za-z]/.test(form.password) || !/\d/.test(form.password)) {
          flash('error', t('passwordPolicy'));
          return;
        }
        if (!isValidPhone(phone) || looksLikeEmail(form.phone)) {
          flash('error', t('phoneFormatHint'));
          return;
        }
        if (!looksLikeEmail(form.email)) {
          flash('error', t('provideRealEmail'));
          return;
        }
        if (form.role === 'rider' && String(form.national_id || '').trim().length < 5) {
          flash('error', t('nationalIdRequired'));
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
      flash('error', mode === 'register' ? text : text);
    } finally {
      setLoading(false);
    }
  };

  const title =
    mode === 'login'
      ? t('welcomeBack')
      : mode === 'register'
        ? t('createAccountTitle')
        : mode === 'forgot'
          ? t('forgotTitle')
          : t('setNewPassword');

  const sub =
    mode === 'login'
      ? t('loginSub')
      : mode === 'register'
        ? t('registerSub')
        : t('forgotSub');

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} accessibilityLabel="Close" />
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.centerWrap}
          pointerEvents="box-none"
        >
          <Pressable
            style={[
              styles.card,
              {
                width: cardWidth,
                maxHeight: cardMaxH,
                paddingHorizontal: isPhone ? 18 : 24,
              },
            ]}
            onPress={(e) => e.stopPropagation()}
          >
            <TouchableOpacity style={styles.close} onPress={onClose} hitSlop={14}>
              <FontAwesome5 name="times" size={15} color={Colors.muted} />
            </TouchableOpacity>

            <View style={styles.brandBlock}>
              <CompanyLogo size={isPhone ? 72 : 84} framed />
              <Text style={styles.brandName}>{t('appName')}</Text>
              <Text style={styles.brandTag}>{t('tagline')}</Text>
            </View>

            <Text style={[styles.title, isPhone && styles.titlePhone]}>{title}</Text>
            <Text style={styles.sub}>{sub}</Text>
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
              keyboardShouldPersistTaps="handled"
              showsVerticalScrollIndicator={false}
              nestedScrollEnabled
              bounces={false}
              style={styles.formScroll}
              contentContainerStyle={styles.formContent}
            >
              {mode === 'register' && (
                <Field
                  label={`${t('fullName')} *`}
                  value={form.full_name}
                  onChangeText={(v) => set('full_name', v)}
                  placeholder={t('yourName')}
                />
              )}

              {mode === 'register' ? (
                <PhoneInputField
                  label={`${t('phone')} *`}
                  value={form.phone}
                  onChangeE164={(v) => set('phone', v)}
                  t={t}
                  hint={t('phoneRequiredForAccount')}
                />
              ) : (
                <>
                  <Field
                    label={t('emailOrPhone')}
                    value={form.phone}
                    onChangeText={(v) => set('phone', v)}
                    placeholder={t('emailOrPhonePlaceholder')}
                    autoCapitalize="none"
                    keyboardType="email-address"
                    autoCorrect={false}
                  />
                  <Text style={styles.phoneHint}>{t('loginWithEmailOrPhoneHint')}</Text>
                </>
              )}

              {mode === 'register' && (
                <Field
                  label={`${t('email')} *`}
                  value={form.email}
                  onChangeText={(v) => set('email', v)}
                  placeholder="name@email.com"
                  autoCapitalize="none"
                  keyboardType="email-address"
                  autoCorrect={false}
                />
              )}

              {(mode === 'login' || mode === 'register') && (
                <PasswordField
                  label={t('password')}
                  value={form.password}
                  onChangeText={(v) => set('password', v)}
                  visible={showPassword}
                  onToggle={() => setShowPassword((s) => !s)}
                />
              )}

              {mode === 'reset' && (
                <>
                  <Field
                    label={t('resetCode')}
                    value={form.code}
                    onChangeText={(v) => set('code', v)}
                    placeholder="123456"
                    keyboardType="number-pad"
                  />
                  <PasswordField
                    label={t('newPassword')}
                    value={form.new_password}
                    onChangeText={(v) => set('new_password', v)}
                    visible={showNewPassword}
                    onToggle={() => setShowNewPassword((s) => !s)}
                  />
                </>
              )}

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
                <>
                  <Field
                    label={`${t('nationalId')} *`}
                    value={form.national_id}
                    onChangeText={(v) => set('national_id', v)}
                    placeholder={t('nationalIdPlaceholder')}
                    keyboardType="number-pad"
                  />
                  <Text style={styles.verifyHint}>{t('riderRegisterPortalHint')}</Text>
                </>
              )}

              <TouchableOpacity style={styles.btn} onPress={onSubmit} disabled={loading} activeOpacity={0.9}>
                {loading ? (
                  <ActivityIndicator color="#fff" />
                ) : (
                  <Text style={styles.btnText}>
                    {mode === 'login'
                      ? t('signIn')
                      : mode === 'register'
                        ? t('signUp')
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
                    <Text style={styles.switchText}>
                      {t('newHere')} <Text style={styles.switchStrong}>{t('createAccount')}</Text>
                    </Text>
                  </TouchableOpacity>
                ) : (
                  <TouchableOpacity onPress={() => setMode('login')}>
                    <Text style={styles.switchText}>
                      {t('haveAccount')} <Text style={styles.switchStrong}>{t('signIn')}</Text>
                    </Text>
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

function Field({ label, ...props }) {
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={styles.label}>{label}</Text>
      <TextInput
        style={styles.input}
        placeholderTextColor={Colors.muted}
        autoCapitalize="none"
        {...props}
      />
    </View>
  );
}

function PasswordField({ label, value, onChangeText, visible, onToggle }) {
  return (
    <View style={{ marginBottom: 12 }}>
      <Text style={styles.label}>{label}</Text>
      <View style={styles.passWrap}>
        <TextInput
          style={styles.passInput}
          value={value}
          onChangeText={onChangeText}
          placeholder="••••••••"
          placeholderTextColor={Colors.muted}
          secureTextEntry={!visible}
          autoCapitalize="none"
        />
        <TouchableOpacity onPress={onToggle} style={styles.eyeBtn} hitSlop={10}>
          <FontAwesome5 name={visible ? 'eye-slash' : 'eye'} size={15} color={Colors.muted} />
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(12,14,22,0.62)',
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 20,
  },
  centerWrap: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: 22,
    paddingTop: 20,
    paddingBottom: 18,
    overflow: 'hidden',
    ...Platform.select({
      web: {
        boxShadow: '0 24px 64px rgba(12,14,22,0.28)',
        borderWidth: 1,
        borderColor: 'rgba(255,255,255,0.65)',
      },
      default: {
        shadowColor: '#0C0E16',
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
    marginBottom: 10,
    marginTop: 4,
  },
  brandName: {
    marginTop: 12,
    fontSize: 22,
    fontWeight: '800',
    color: Colors.primary,
    letterSpacing: -0.4,
    ...(Platform.OS === 'web' ? { fontFamily: 'Syne, "DM Sans", system-ui, sans-serif' } : null),
  },
  brandTag: {
    marginTop: 4,
    fontSize: 11,
    fontWeight: '700',
    color: Colors.muted,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  title: {
    fontSize: 20,
    fontWeight: '800',
    color: Colors.onSurface,
    textAlign: 'center',
    letterSpacing: -0.3,
  },
  titlePhone: { fontSize: 18 },
  sub: {
    color: Colors.muted,
    marginTop: 6,
    marginBottom: 14,
    lineHeight: 18,
    fontSize: 13,
    textAlign: 'center',
    paddingHorizontal: 6,
  },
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
  formContent: { paddingBottom: 4 },
  label: { fontSize: 12, fontWeight: '700', color: Colors.muted, marginBottom: 6 },
  input: {
    backgroundColor: Colors.background,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 15,
    color: Colors.onSurface,
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : null),
  },
  passWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: Colors.background,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingRight: 10,
  },
  passInput: {
    flex: 1,
    paddingHorizontal: 14,
    paddingVertical: 13,
    fontSize: 15,
    color: Colors.onSurface,
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : null),
  },
  eyeBtn: { padding: 8 },
  phoneHint: {
    color: Colors.muted,
    fontSize: 11,
    marginTop: -6,
    marginBottom: 10,
  },
  verifyHint: {
    backgroundColor: Colors.primarySoft || '#F0ECFF',
    color: Colors.primary,
    padding: 10,
    borderRadius: 12,
    marginBottom: 12,
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 17,
  },
  roleRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 10, marginBottom: 12 },
  roleChip: {
    flex: 1,
    minWidth: 120,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingVertical: 11,
    alignItems: 'center',
    backgroundColor: Colors.background,
  },
  roleChipOn: { backgroundColor: Colors.primarySoft, borderColor: Colors.primary },
  roleText: { fontWeight: '700', color: Colors.muted, fontSize: 13 },
  roleTextOn: { color: Colors.primary },
  btn: {
    backgroundColor: Colors.primary,
    borderRadius: 14,
    height: 50,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  btnText: { color: '#fff', fontWeight: '800', fontSize: 15 },
  linkWrap: { alignItems: 'center', marginTop: 12 },
  link: { color: Colors.primary, fontWeight: '700', fontSize: 13 },
  switchRow: { alignItems: 'center', marginTop: 14, marginBottom: 2 },
  switchText: { color: Colors.muted, fontSize: 13 },
  switchStrong: { color: Colors.primary, fontWeight: '800' },
});
