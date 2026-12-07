import React, { useRef, useState } from 'react';
import {
  View,
  Text,
  Image,
  StyleSheet,
  KeyboardAvoidingView,
  Platform,
  Alert,
  ScrollView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { Colors } from '../constants/brand';
import { Typography } from '../constants/theme';
import { localizedError } from '../utils/errors';
import { normalizeLoginId } from '../utils/phone';
import {
  AnimatedScreen,
  GendaButton,
  GendaInput,
  hapticError,
  hapticSuccess,
} from '../ui';

export default function LoginScreen({ navigation }) {
  const { login } = useAuth();
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const loginLock = useRef(false);

  const onLogin = async () => {
    if (loginLock.current) return;
    const id = normalizeLoginId(username);
    if (!id || !password) {
      hapticError();
      Alert.alert(t('error'), t('usernamePasswordRequired'));
      return;
    }
    loginLock.current = true;
    setLoading(true);
    try {
      await login(id, password);
      hapticSuccess();
    } catch (err) {
      hapticError();
      Alert.alert(t('loginFailed'), localizedError(t, err?.response?.data?.message || err.message));
    } finally {
      loginLock.current = false;
      setLoading(false);
    }
  };

  return (
    <AnimatedScreen>
      <KeyboardAvoidingView
        style={styles.container}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <ScrollView
          contentContainerStyle={[
            styles.scroll,
            { paddingTop: insets.top + 24, paddingBottom: insets.bottom + 28 },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <GendaButton
            title={`← ${t('backHome') || 'Back'}`}
            variant="muted"
            haptic="none"
            onPress={() => navigation.navigate('Landing')}
            style={styles.backBtn}
            textStyle={styles.backBtnText}
          />

          <Image
            source={require('../../assets/app-logo.png')}
            style={styles.appIcon}
            resizeMode="cover"
          />
          <Text style={styles.heading}>{t('signIn')}</Text>
          <Text style={styles.sub}>{t('emailOrPhonePlaceholder')}</Text>

          <GendaInput
            label={t('emailOrPhone')}
            value={username}
            onChangeText={setUsername}
            placeholder={t('emailOrPhonePlaceholder')}
            autoCapitalize="none"
            autoCorrect={false}
            keyboardType="email-address"
            returnKeyType="next"
          />
          <GendaInput
            label={t('password')}
            value={password}
            onChangeText={setPassword}
            secureTextEntry
            placeholder="••••••••"
            returnKeyType="go"
            onSubmitEditing={onLogin}
          />

          <GendaButton
            title={t('signIn')}
            onPress={onLogin}
            loading={loading}
            haptic="medium"
            style={styles.cta}
          />

          <GendaButton
            title={`${t('createAccountFree')} — ${t('signUp')}`}
            variant="muted"
            haptic="light"
            onPress={() => navigation.navigate('Register')}
            style={styles.linkBtn}
            textStyle={styles.linkText}
          />
        </ScrollView>
      </KeyboardAvoidingView>
    </AnimatedScreen>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: '#fff',
  },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: 28,
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
  },
  backBtn: {
    alignSelf: 'flex-start',
    height: 40,
    paddingHorizontal: 12,
    marginBottom: 12,
    borderRadius: 12,
  },
  backBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.primary,
  },
  appIcon: {
    width: 52,
    height: 52,
    borderRadius: 14,
    alignSelf: 'center',
    marginBottom: 18,
  },
  heading: {
    ...Typography.display,
    color: Colors.onSurface,
    textAlign: 'center',
  },
  sub: {
    ...Typography.caption,
    color: Colors.muted,
    textAlign: 'center',
    marginTop: 6,
    marginBottom: 18,
  },
  cta: {
    marginTop: 12,
    borderRadius: 999,
  },
  linkBtn: {
    marginTop: 14,
    height: 44,
    backgroundColor: 'transparent',
  },
  linkText: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.muted,
  },
});
