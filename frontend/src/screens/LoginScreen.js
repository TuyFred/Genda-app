import React, { useEffect, useRef, useState } from 'react';
import {
  View,
  Text,
  Image,
  StyleSheet,
  KeyboardAvoidingView,
  Keyboard,
  Platform,
  Alert,
  ScrollView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { useToast } from '../context/ToastContext';
import { Colors } from '../constants/brand';
import { Typography } from '../constants/theme';
import { localizedError } from '../utils/errors';
import { normalizeLoginId } from '../utils/phone';
import { scrollInputIntoView } from '../utils/formScroll';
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
  const { showToast } = useToast();
  const insets = useSafeAreaInsets();
  const scrollRef = useRef(null);
  const userRef = useRef(null);
  const passRef = useRef(null);
  const focusedRef = useRef(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [fieldErrors, setFieldErrors] = useState({});
  const [loading, setLoading] = useState(false);
  const [kbHeight, setKbHeight] = useState(0);
  const loginLock = useRef(false);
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
          topGap: 20,
          aboveKeyboard: 160,
        });
      }
    });
    const hide = Keyboard.addListener(hideEvt, () => setKbHeight(0));
    return () => {
      show.remove();
      hide.remove();
    };
  }, []);

  const focusField = (ref) => () => {
    focusedRef.current = ref;
    scrollInputIntoView(scrollRef, ref, {
      keyboardHeight: kbHeight,
      topGap: 20,
      aboveKeyboard: 160,
    });
  };

  const onLogin = async () => {
    if (loginLock.current) return;
    const id = normalizeLoginId(username);
    const nextErr = {};
    if (!id) nextErr.username = t('emailOrPhone');
    if (!password) nextErr.password = t('password');
    setFieldErrors(nextErr);
    if (Object.keys(nextErr).length) {
      hapticError();
      const needed = Object.values(nextErr).join(', ');
      showToast(t('formRequiredHint', { fields: needed }) || `Please fill: ${needed}`, 'error');
      Alert.alert(t('formRequiredTitle') || t('error'), t('usernamePasswordRequired'));
      return;
    }
    loginLock.current = true;
    setLoading(true);
    try {
      await login(id, password);
      hapticSuccess();
      showToast(t('welcomeBack') || 'Welcome', 'success');
    } catch (err) {
      hapticError();
      const msg = localizedError(t, err?.response?.data?.message || err.message);
      showToast(msg, 'error');
      Alert.alert(t('loginFailed'), msg);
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
        keyboardVerticalOffset={Platform.OS === 'ios' ? insets.top : 0}
      >
        <ScrollView
          ref={scrollRef}
          contentContainerStyle={[
            styles.scroll,
            {
              paddingTop: keyboardOpen ? insets.top + 8 : insets.top + 20,
              // Full keyboard height so the focused field can scroll fully above it
              paddingBottom: Math.max(insets.bottom, 16) + 48 + kbHeight + (keyboardOpen ? 80 : 0),
            },
          ]}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode="interactive"
          showsVerticalScrollIndicator={false}
          automaticallyAdjustKeyboardInsets={Platform.OS === 'ios'}
        >
          {!keyboardOpen ? (
            <GendaButton
              title={`← ${t('backHome') || 'Back'}`}
              variant="muted"
              haptic="none"
              onPress={() => navigation.navigate('Landing')}
              style={styles.backBtn}
              textStyle={styles.backBtnText}
            />
          ) : null}

          <View style={[styles.hero, keyboardOpen && styles.heroCompact]}>
            {!keyboardOpen ? (
              <Image
                source={require('../../assets/app-logo.png')}
                style={styles.appIcon}
                resizeMode="cover"
              />
            ) : null}
            <Text style={[styles.heading, keyboardOpen && styles.headingCompact]}>
              {t('signIn')}
            </Text>
            {!keyboardOpen ? (
              <Text style={styles.sub}>{t('emailOrPhonePlaceholder')}</Text>
            ) : null}
          </View>

          <View ref={userRef} collapsable={false} style={styles.fieldBlock}>
            <GendaInput
              label={t('emailOrPhone')}
              value={username}
              onChangeText={(v) => {
                setUsername(v);
                if (fieldErrors.username) setFieldErrors((e) => ({ ...e, username: null }));
              }}
              placeholder={t('emailOrPhonePlaceholder')}
              autoCapitalize="none"
              autoCorrect={false}
              keyboardType="email-address"
              textContentType="username"
              autoComplete="username"
              returnKeyType="next"
              error={fieldErrors.username}
              onFocus={focusField(userRef)}
            />
          </View>

          <View ref={passRef} collapsable={false} style={styles.fieldBlock}>
            <GendaInput
              label={t('password')}
              value={password}
              onChangeText={(v) => {
                setPassword(v);
                if (fieldErrors.password) setFieldErrors((e) => ({ ...e, password: null }));
              }}
              secureTextEntry
              placeholder="••••••••"
              textContentType="password"
              autoComplete="password"
              returnKeyType="go"
              onSubmitEditing={onLogin}
              error={fieldErrors.password}
              onFocus={focusField(passRef)}
            />
          </View>

          <GendaButton
            title={t('signIn')}
            onPress={onLogin}
            loading={loading}
            haptic="medium"
            style={styles.cta}
          />

          {!keyboardOpen ? (
            <GendaButton
              title={t('signUp')}
              variant="muted"
              haptic="light"
              onPress={() => navigation.navigate('Register')}
              style={styles.linkBtn}
              textStyle={styles.linkText}
            />
          ) : null}
        </ScrollView>
      </KeyboardAvoidingView>
    </AnimatedScreen>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  scroll: {
    flexGrow: 1,
    paddingHorizontal: 24,
    width: '100%',
    maxWidth: 440,
    alignSelf: 'center',
    justifyContent: 'flex-start',
  },
  backBtn: {
    alignSelf: 'flex-start',
    height: 40,
    paddingHorizontal: 12,
    marginBottom: 8,
    borderRadius: 12,
    backgroundColor: Colors.surface,
  },
  backBtnText: {
    fontSize: 14,
    fontWeight: '700',
    color: Colors.primary,
  },
  hero: {
    backgroundColor: Colors.surface,
    borderRadius: 16,
    paddingVertical: 14,
    paddingHorizontal: 14,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    alignItems: 'center',
  },
  heroCompact: {
    paddingVertical: 8,
    marginBottom: 8,
  },
  appIcon: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignSelf: 'center',
    marginBottom: 8,
  },
  heading: {
    ...Typography.display,
    fontSize: 24,
    color: Colors.onSurface,
    textAlign: 'center',
  },
  headingCompact: {
    fontSize: 20,
    marginBottom: 0,
  },
  sub: {
    ...Typography.caption,
    color: Colors.muted,
    textAlign: 'center',
    marginTop: 4,
  },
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
  cta: {
    marginTop: 8,
    borderRadius: 999,
  },
  linkBtn: {
    marginTop: 12,
    height: 44,
    backgroundColor: 'transparent',
  },
  linkText: {
    fontSize: 14,
    fontWeight: '600',
    color: Colors.muted,
  },
});
