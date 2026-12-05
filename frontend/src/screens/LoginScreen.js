import React, { useState, useRef } from 'react';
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
  Image,
} from 'react-native';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { Colors } from '../constants/brand';
import { Radius, Button, elevation } from '../constants/theme';
import LanguageSwitcher from '../components/LanguageSwitcher';
import { localizedError } from '../utils/errors';
import { normalizeLoginId } from '../utils/phone';

export default function LoginScreen({ navigation }) {
  const { login } = useAuth();
  const { t } = useLanguage();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const loginLock = useRef(false);

  const onLogin = async () => {
    if (loginLock.current) return;
    const id = normalizeLoginId(username);
    if (!id || !password) {
      Alert.alert(t('error'), t('usernamePasswordRequired'));
      return;
    }
    loginLock.current = true;
    setLoading(true);
    try {
      await login(id, password);
    } catch (err) {
      Alert.alert(t('loginFailed'), localizedError(t, err?.response?.data?.message || err.message));
    } finally {
      loginLock.current = false;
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
        <Image source={require('../../assets/app-logo.png')} style={styles.appIcon} />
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
              <ActivityIndicator color={Colors.onCta} />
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
          backgroundImage: 'linear-gradient(160deg, #E8EEF8 0%, #F5F7FB 45%, #FFF8E0 100%)',
          minHeight: '100vh',
        }
      : null),
  },
  scroll: {
    flexGrow: 1,
    justifyContent: 'center',
    padding: 24,
    width: '100%',
    maxWidth: 480,
    alignSelf: 'center',
  },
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
    marginBottom: 12,
    marginTop: 8,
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
    backgroundColor: Colors.cta,
    height: Button.height,
    borderRadius: Button.radius,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 24,
  },
  btnText: { color: Colors.onCta, fontSize: 16, fontWeight: '800' },
  link: {
    color: Colors.secondary,
    textAlign: 'center',
    marginTop: 20,
    fontSize: 14,
    fontWeight: '600',
  },
});
