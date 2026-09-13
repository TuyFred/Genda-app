import React, { useState } from 'react';
import {
  View,
  Text,
  TextInput,
  TouchableOpacity,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  Alert,
  ActivityIndicator,
  ScrollView,
} from 'react-native';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { Colors } from '../constants/brand';
import { Radius, Button, elevation } from '../constants/theme';
import LanguageSwitcher from '../components/LanguageSwitcher';
import CompanyLogo from '../components/CompanyLogo';
import { localizedError } from '../utils/errors';
import { normalizeLoginId, looksLikeEmail, normalizeE164, isValidPhone } from '../utils/phone';

export default function LoginScreen({ navigation }) {
  const { login } = useAuth();
  const { t } = useLanguage();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);

  const onLogin = async () => {
    const id = normalizeLoginId(username);
    if (!id) {
      Alert.alert(t('loginFailed'), t('loginIdInvalid'));
      return;
    }
    if (!password) {
      Alert.alert(t('loginFailed'), t('passwordRequired'));
      return;
    }
    const asEmail = looksLikeEmail(id);
    const asPhone = isValidPhone(normalizeE164(id)) || isValidPhone(id);
    if (!asEmail && !asPhone && !/^\+?\d{8,15}$/.test(String(id).replace(/[\s-]/g, ''))) {
      Alert.alert(t('loginFailed'), t('loginIdInvalid'));
      return;
    }
    setLoading(true);
    try {
      await login(id, password);
    } catch (err) {
      Alert.alert(t('loginFailed'), localizedError(t, err?.response?.data?.message || err.message));
    } finally {
      setLoading(false);
    }
  };

  return (
    <KeyboardAvoidingView
      style={styles.container}
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
    >
      <ScrollView contentContainerStyle={styles.scroll} keyboardShouldPersistTaps="handled">
        <TouchableOpacity onPress={() => navigation.navigate('Landing')} style={{ marginBottom: 12 }}>
          <Text style={{ color: Colors.secondary, fontWeight: '700' }}>{t('backHome')}</Text>
        </TouchableOpacity>
        <CompanyLogo size={96} framed style={styles.appIcon} />
        <Text style={styles.brand}>{t('appName')}</Text>
        <Text style={styles.tagline}>{t('tagline')}</Text>
        <LanguageSwitcher variant="compact" style={styles.lang} />

        <View style={styles.card}>
          <Text style={styles.label}>{t('emailOrPhone')}</Text>
          <TextInput
            style={styles.input}
            value={username}
            onChangeText={setUsername}
            placeholder={t('emailOrPhonePlaceholder')}
            placeholderTextColor={Colors.muted}
            autoCapitalize="none"
          />

          <Text style={styles.label}>{t('password')}</Text>
          <TextInput
            style={styles.input}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            placeholder="••••••••"
            placeholderTextColor={Colors.muted}
          />

          <TouchableOpacity style={styles.btn} onPress={onLogin} disabled={loading}>
            {loading ? (
              <ActivityIndicator color="#fff" />
            ) : (
              <Text style={styles.btnText}>{t('signIn')}</Text>
            )}
          </TouchableOpacity>

          <TouchableOpacity onPress={() => navigation.navigate('Register')}>
            <Text style={styles.link}>{t('createAccountFree')}</Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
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
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingVertical: 28,
    paddingHorizontal: 18,
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
  },
  appIcon: {
    marginBottom: 12,
    alignSelf: 'center',
  },
  brand: {
    fontSize: 28,
    fontWeight: '800',
    color: Colors.primary,
    textAlign: 'center',
    letterSpacing: -0.4,
    marginTop: 4,
  },
  tagline: {
    fontSize: 14,
    color: Colors.muted,
    textAlign: 'center',
    marginBottom: 8,
    fontWeight: '600',
  },
  lang: { marginBottom: 24 },
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.xl,
    padding: 24,
    borderWidth: 1,
    borderColor: Colors.border,
    ...elevation(1),
  },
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
  btn: {
    backgroundColor: Colors.primary,
    height: Button.height,
    borderRadius: Button.radius,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 24,
  },
  btnText: { color: '#fff', fontSize: 16, fontWeight: '700' },
  link: {
    color: Colors.secondary,
    textAlign: 'center',
    marginTop: 20,
    fontSize: 14,
    fontWeight: '600',
  },
});
