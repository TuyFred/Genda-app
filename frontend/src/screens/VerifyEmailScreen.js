import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  Alert,
  ActivityIndicator,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
} from 'react-native';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { Colors } from '../constants/brand';
import { authApi } from '../services/api';
import { looksLikeEmail } from '../utils/phone';
import { localizedError } from '../utils/errors';

function digitsOnly(value) {
  return String(value || '').replace(/\D/g, '').slice(0, 6);
}

async function readClipboardText() {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.readText) {
      return await navigator.clipboard.readText();
    }
  } catch {
    /* permission or native */
  }
  return '';
}

export default function VerifyEmailScreen() {
  const { t } = useLanguage();
  const { pendingVerify, completeVerifiedLogin, clearPendingVerify, setPendingVerify } = useAuth();
  const [code, setCode] = useState('');
  const [loading, setLoading] = useState(false);
  const [changeOpen, setChangeOpen] = useState(Boolean(pendingVerify?.email_send_failed));
  const [newEmail, setNewEmail] = useState(pendingVerify?.email || '');
  const submitting = useRef(false);

  const email = pendingVerify?.email || '';

  const submitCode = async (raw) => {
    const next = digitsOnly(raw);
    if (next.length < 6 || submitting.current) return;
    submitting.current = true;
    setLoading(true);
    try {
      const { data } = await authApi.verifyEmail({
        code: next,
        email,
        user_id: pendingVerify?.user_id,
      });
      await completeVerifiedLogin(data.data);
      Alert.alert(t('emailVerifiedTitle'), t('emailVerifiedBody'));
    } catch (err) {
      Alert.alert(t('error'), localizedError(t, err?.response?.data?.message || err.message));
    } finally {
      submitting.current = false;
      setLoading(false);
    }
  };

  const onChangeCode = (value) => {
    const next = digitsOnly(value);
    setCode(next);
    if (next.length === 6) submitCode(next);
  };

  const onPaste = async () => {
    const clip = await readClipboardText();
    const next = digitsOnly(clip);
    if (!next) {
      Alert.alert(t('pasteCode'), t('pasteCodeHint'));
      return;
    }
    setCode(next);
    if (next.length === 6) submitCode(next);
  };

  const onResend = async () => {
    setLoading(true);
    try {
      const { data } = await authApi.resendOtp({ email, user_id: pendingVerify?.user_id });
      if (data?.data?.email && setPendingVerify) {
        setPendingVerify({ ...pendingVerify, ...data.data });
      }
      Alert.alert(t('codeSentTitle'), t('codeSentBody'));
    } catch (err) {
      Alert.alert(t('error'), localizedError(t, err?.response?.data?.message || err.message));
    } finally {
      setLoading(false);
    }
  };

  const onChangeEmail = async () => {
    const next = String(newEmail || '').trim().toLowerCase();
    if (!looksLikeEmail(next)) {
      Alert.alert(t('error'), t('provideRealEmail'));
      return;
    }
    setLoading(true);
    try {
      const { data } = await authApi.resendOtp({
        email,
        user_id: pendingVerify?.user_id,
        new_email: next,
      });
      if (setPendingVerify) setPendingVerify({ ...pendingVerify, ...data.data, email: next });
      setChangeOpen(false);
      setCode('');
      Alert.alert(t('codeSentTitle'), t('codeSentBody'));
    } catch (err) {
      Alert.alert(t('error'), localizedError(t, err?.response?.data?.message || err.message));
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setNewEmail(pendingVerify?.email || '');
  }, [pendingVerify?.email]);

  return (
    <KeyboardAvoidingView
      style={styles.root}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
        <Text style={styles.title}>{t('verifyEmailTitle')}</Text>
        <Text style={styles.body}>{t('verifyEmailBody', { email })}</Text>
        <Text style={styles.hint}>{t('otpAutoFillHint')}</Text>
        <Text style={styles.spam}>{t('checkSpamFolder')}</Text>

        <TextInput
          style={styles.input}
          value={code}
          onChangeText={onChangeCode}
          keyboardType="number-pad"
          maxLength={6}
          placeholder="000000"
          placeholderTextColor={Colors.muted}
          autoFocus
          autoComplete="one-time-code"
          textContentType="oneTimeCode"
          importantForAutofill="yes"
          inputMode="numeric"
        />

        <TouchableOpacity style={styles.pasteBtn} onPress={onPaste} disabled={loading}>
          <Text style={styles.pasteText}>{t('pasteCode')}</Text>
        </TouchableOpacity>

        <TouchableOpacity style={styles.btn} onPress={() => submitCode(code)} disabled={loading}>
          {loading ? (
            <ActivityIndicator color="#fff" />
          ) : (
            <Text style={styles.btnText}>{t('verifyCode')}</Text>
          )}
        </TouchableOpacity>

        <TouchableOpacity onPress={onResend} disabled={loading}>
          <Text style={styles.link}>{t('resendCode')}</Text>
        </TouchableOpacity>

        <TouchableOpacity onPress={() => setChangeOpen((v) => !v)} disabled={loading}>
          <Text style={styles.link}>{t('useDifferentEmail')}</Text>
        </TouchableOpacity>

        {changeOpen ? (
          <View style={styles.changeBox}>
            <Text style={styles.changeLabel}>{t('provideRealEmail')}</Text>
            <TextInput
              style={styles.emailInput}
              value={newEmail}
              onChangeText={setNewEmail}
              autoCapitalize="none"
              keyboardType="email-address"
              placeholder="name@email.com"
              placeholderTextColor={Colors.muted}
            />
            <TouchableOpacity style={styles.secondaryBtn} onPress={onChangeEmail} disabled={loading}>
              <Text style={styles.secondaryText}>{t('sendCodeToThisEmail')}</Text>
            </TouchableOpacity>
          </View>
        ) : null}

        <TouchableOpacity onPress={clearPendingVerify}>
          <Text style={styles.linkMuted}>{t('backToSignIn')}</Text>
        </TouchableOpacity>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.background },
  content: { padding: 24, paddingTop: 80, paddingBottom: 40 },
  title: { fontSize: 26, fontWeight: '800', color: Colors.onSurface },
  body: { color: Colors.muted, marginTop: 10, lineHeight: 22, fontSize: 15 },
  hint: { color: Colors.onSurface, marginTop: 10, marginBottom: 8, lineHeight: 20, fontSize: 13, fontWeight: '600' },
  spam: { color: Colors.muted, marginBottom: 20, lineHeight: 20, fontSize: 13 },
  input: {
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 14,
    backgroundColor: Colors.surface,
    paddingHorizontal: 16,
    paddingVertical: 16,
    fontSize: 24,
    letterSpacing: 8,
    textAlign: 'center',
    fontWeight: '800',
    color: Colors.onSurface,
  },
  pasteBtn: {
    marginTop: 12,
    borderWidth: 1,
    borderColor: Colors.primary,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  pasteText: { color: Colors.primary, fontWeight: '800' },
  btn: {
    marginTop: 16,
    backgroundColor: Colors.primary,
    height: 54,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  btnText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  link: { color: Colors.primary, textAlign: 'center', marginTop: 18, fontWeight: '800' },
  linkMuted: { color: Colors.muted, textAlign: 'center', marginTop: 14, fontWeight: '700' },
  changeBox: {
    marginTop: 16,
    backgroundColor: Colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 14,
  },
  changeLabel: { color: Colors.onSurface, fontWeight: '700', fontSize: 13, lineHeight: 18 },
  emailInput: {
    marginTop: 10,
    borderWidth: 1,
    borderColor: Colors.border,
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 12,
    fontSize: 15,
    color: Colors.onSurface,
  },
  secondaryBtn: {
    marginTop: 12,
    backgroundColor: Colors.primarySoft || '#E8F5EF',
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  secondaryText: { color: Colors.primary, fontWeight: '800' },
});
