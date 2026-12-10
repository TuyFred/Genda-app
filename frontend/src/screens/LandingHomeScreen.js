import React, { useCallback, useMemo, useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  Platform,
} from 'react-native';
import { FontAwesome5 } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AppHeader from '../components/AppHeader';
import HeroSlider from '../components/HeroSlider';
import AuthModal from '../components/AuthModal';
import SocialFab from '../components/SocialFab';
import { Colors } from '../constants/brand';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { appNavigate } from '../utils/nav';
import { elevation } from '../utils/platformStyles';
import { useWebLayout } from '../hooks/useWebLayout';
import GendaBrandCube from '../components/GendaBrandCube';
import ErrorBoundary from '../components/ErrorBoundary';

/** Footer action accents — module scope (Hermes-safe). */
const FOOTER_BOOK = '#0F9F6E';
const FOOTER_PACKAGE = '#D97706';
const FOOTER_MAP = '#0E7490';
const FOOTER_PRIVACY = '#475569';
const FOOTER_SUPPORT = '#BE123C';

export default function LandingHomeScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const { isDesktop, isPhone, isMobileWeb, contentPad, contentMax } = useWebLayout();
  const { user } = useAuth();
  const { t } = useLanguage();
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState('login');

  const padX = isMobileWeb ? (isPhone ? 20 : 24) : contentPad;
  const wide = isDesktop;
  const footerPad = Math.max(insets.bottom, 8);
  const isRider = user?.role === 'rider';
  const isStaff = user?.role === 'admin' || user?.role === 'manager';

  const openAuth = useCallback((mode) => {
    setAuthMode(mode);
    setAuthOpen(true);
  }, []);

  const requireLogin = useCallback(
    (thenGo) => {
      if (!user) {
        openAuth('login');
        return;
      }
      thenGo();
    },
    [user, openAuth]
  );

  const goBook = useCallback(() => {
    requireLogin(() => {
      if (user.role === 'rider') {
        appNavigate(navigation, 'Duty');
        return;
      }
      appNavigate(navigation, 'BookRide');
    });
  }, [requireLogin, user, navigation]);

  const goPackage = useCallback(() => {
    requireLogin(() => {
      if (user.role === 'rider') {
        appNavigate(navigation, 'Duty');
        return;
      }
      appNavigate(navigation, 'SendPackage');
    });
  }, [requireLogin, user, navigation]);

  const goMap = useCallback(() => {
    requireLogin(() => {
      if (isStaff) {
        appNavigate(navigation, 'AdminDashboard');
        return;
      }
      appNavigate(navigation, isRider ? 'Duty' : 'FindRide');
    });
  }, [requireLogin, isStaff, isRider, navigation]);

  const goSupport = useCallback(() => {
    appNavigate(navigation, 'Support');
  }, [navigation]);

  const goPrivacy = useCallback(() => {
    appNavigate(navigation, 'PrivacyPolicy');
  }, [navigation]);

  const heroCta = isRider
    ? t('goOnDuty')
    : t('bookARide') || t('bookYourMoto') || 'Book a moto';

  const onHeroCta = useCallback(() => {
    if (!user) {
      openAuth('register');
      return;
    }
    goBook();
  }, [user, openAuth, goBook]);

  const greet = useMemo(() => {
    if (!user) return t('appName');
    const hour = new Date().getHours();
    const name = user.full_name?.split(' ')[0] || t('appName');
    if (hour < 12) return t('greetMorning', { name });
    if (hour < 18) return t('greetAfternoon', { name });
    return t('greetEvening', { name });
  }, [user, t]);

  const title = isRider ? t('riderDuty') : t('bookYourMoto') || t('bookARide');
  const searchLabel = isRider ? t('goOnDuty') : t('whereGoing') || t('whereWantToGo');

  return (
    <View style={styles.root}>
      <AppHeader navigation={navigation} transparent onSignIn={() => openAuth('login')} />
      <ScrollView
        bounces={false}
        showsVerticalScrollIndicator={false}
        removeClippedSubviews={Platform.OS === 'android'}
        contentContainerStyle={{
          paddingBottom: footerPad + 64,
          flexGrow: 1,
        }}
      >
        <HeroSlider
          ctaLabel={user ? heroCta : undefined}
          onCtaPress={user ? onHeroCta : undefined}
        />

        <View
          style={[
            styles.sheet,
            wide && {
              paddingHorizontal: contentPad,
              maxWidth: contentMax,
              alignSelf: 'center',
              width: '100%',
            },
          ]}
        >
          <View style={styles.handle} />

          <View style={[styles.panel, { marginHorizontal: wide ? 0 : padX }]}>
            <Text style={styles.eyebrow}>{greet}</Text>
            <Text style={styles.title}>{title}</Text>

            <TouchableOpacity style={styles.searchRow} onPress={goBook} activeOpacity={0.88}>
              <View style={styles.pinWrap}>
                <FontAwesome5 name="map-marker-alt" size={11} color={Colors.primary} solid />
              </View>
              <Text style={styles.searchPlaceholder} numberOfLines={1}>
                {searchLabel}
              </Text>
              <View style={styles.goBtn}>
                <FontAwesome5 name="arrow-right" size={11} color="#fff" solid />
              </View>
            </TouchableOpacity>
          </View>

          {!user ? (
            <View style={[styles.authBlock, { paddingHorizontal: wide ? 0 : padX }]}>
              <TouchableOpacity
                style={styles.signInBtn}
                onPress={() => openAuth('login')}
                activeOpacity={0.9}
              >
                <Text style={styles.signInBtnText}>{t('signIn')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.signUpBtn}
                onPress={() => openAuth('register')}
                activeOpacity={0.9}
              >
                <Text style={styles.signUpBtnText}>{t('signUp') || 'Sign up'}</Text>
              </TouchableOpacity>
            </View>
          ) : null}

          <ErrorBoundary fallback={null}>
            <GendaBrandCube />
          </ErrorBoundary>
        </View>
      </ScrollView>

      <View style={[styles.footer, { paddingBottom: Math.max(footerPad - 2, 6) }]}>
        {user ? (
          <>
            <FooterItem
              icon="motorcycle"
              label={isRider ? t('duty') || 'Duty' : t('book') || 'Book'}
              color={FOOTER_BOOK}
              onPress={goBook}
            />
            {!isRider ? (
              <FooterItem
                icon="box"
                label="Package"
                color={FOOTER_PACKAGE}
                onPress={goPackage}
              />
            ) : null}
            <FooterItem
              icon="map"
              label={t('map') || 'Map'}
              color={FOOTER_MAP}
              onPress={goMap}
            />
            <FooterItem
              icon="headset"
              label={t('support') || 'Help'}
              color={FOOTER_SUPPORT}
              onPress={goSupport}
            />
          </>
        ) : (
          <>
            <FooterItem
              icon="motorcycle"
              label={t('book') || 'Book'}
              color={FOOTER_BOOK}
              onPress={goBook}
            />
            <FooterItem
              icon="box"
              label="Package"
              color={FOOTER_PACKAGE}
              onPress={goPackage}
            />
            <FooterItem
              icon="shield-alt"
              label="Privacy"
              color={FOOTER_PRIVACY}
              onPress={goPrivacy}
            />
          </>
        )}
      </View>

      <SocialFab />
      <AuthModal visible={authOpen} onClose={() => setAuthOpen(false)} initialMode={authMode} />
    </View>
  );
}

function FooterItem({ icon, label, color, onPress }) {
  const tint = color || '#334155';
  return (
    <TouchableOpacity style={styles.footerItem} onPress={onPress} activeOpacity={0.75} hitSlop={6}>
      <FontAwesome5 name={icon} size={17} color={tint} solid />
      <Text
        style={[styles.footerLabel, { color: tint }]}
        numberOfLines={1}
        adjustsFontSizeToFit
        minimumFontScale={0.75}
      >
        {label}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#FFFFFF' },
  sheet: {
    marginTop: -18,
    backgroundColor: '#FFFFFF',
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    paddingTop: 6,
    paddingBottom: 4,
    zIndex: 2,
    ...Platform.select({
      web: { boxShadow: '0 -6px 18px rgba(26, 58, 107, 0.06)' },
      default: {
        shadowColor: '#1A3A6B',
        shadowOpacity: 0.06,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: -3 },
        elevation: 5,
      },
    }),
  },
  handle: {
    alignSelf: 'center',
    width: 28,
    height: 3,
    borderRadius: 2,
    backgroundColor: Colors.border,
    marginBottom: 8,
  },
  panel: { marginBottom: 2 },
  eyebrow: {
    color: Colors.primary,
    fontWeight: '800',
    fontSize: 10,
    letterSpacing: 1,
    textTransform: 'uppercase',
    marginBottom: 3,
  },
  title: {
    color: Colors.onSurface,
    fontSize: 17,
    fontWeight: '800',
    letterSpacing: -0.3,
    marginBottom: 8,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F4F8FD',
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingLeft: 8,
    paddingRight: 4,
    paddingVertical: 4,
    gap: 8,
  },
  pinWrap: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
  },
  searchPlaceholder: {
    flex: 1,
    color: Colors.muted,
    fontWeight: '600',
    fontSize: 13,
  },
  goBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    backgroundColor: Colors.cta,
    alignItems: 'center',
    justifyContent: 'center',
  },
  authBlock: {
    marginTop: 10,
    marginBottom: 4,
    gap: 8,
  },
  signInBtn: {
    height: 44,
    borderRadius: 999,
    backgroundColor: Colors.cta,
    alignItems: 'center',
    justifyContent: 'center',
    ...elevation(1),
  },
  signInBtnText: {
    color: '#fff',
    fontWeight: '800',
    fontSize: 14,
    letterSpacing: 0.2,
  },
  signUpBtn: {
    height: 44,
    borderRadius: 999,
    borderWidth: 1.5,
    borderColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
  },
  signUpBtnText: {
    color: Colors.primary,
    fontWeight: '800',
    fontSize: 14,
    letterSpacing: 0.2,
  },
  footer: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-evenly',
    backgroundColor: 'transparent',
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(26, 58, 107, 0.12)',
    paddingTop: 6,
    paddingHorizontal: 2,
    minHeight: 52,
    zIndex: 40,
  },
  footerItem: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 4,
    gap: 3,
    backgroundColor: 'transparent',
  },
  footerLabel: {
    fontSize: 10,
    fontWeight: '700',
    textAlign: 'center',
    letterSpacing: 0,
    maxWidth: 96,
  },
});

