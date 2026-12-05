import React, { useState } from 'react';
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
import WhatsAppFab from '../components/WhatsAppFab';
import { Colors } from '../constants/brand';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { appNavigate } from '../utils/nav';
import { elevation } from '../utils/platformStyles';
import { useWebLayout } from '../hooks/useWebLayout';

/**
 * Clean phone-first home: hero + book card. No company footer / icon strip.
 * WhatsApp floats on the side; company & help live under Support.
 */
export default function LandingHomeScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const { isDesktop, isPhone, isMobileWeb, contentPad, contentMax } = useWebLayout();
  const { user } = useAuth();
  const { t } = useLanguage();
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState('login');

  const padX = isMobileWeb ? (isPhone ? 16 : 20) : contentPad;
  const wide = isDesktop;

  const openAuth = (mode) => {
    setAuthMode(mode);
    setAuthOpen(true);
  };

  const goBook = () => {
    if (!user) {
      openAuth('login');
      return;
    }
    if (user.role === 'rider') {
      appNavigate(navigation, 'Duty');
      return;
    }
    appNavigate(navigation, 'BookRide');
  };

  const heroCta =
    user?.role === 'rider' ? t('goOnDuty') : t('bookARide') || t('bookYourMoto') || 'Book a moto';

  const onHeroCta = () => {
    if (!user) {
      openAuth('register');
      return;
    }
    goBook();
  };

  const greet = user
    ? (() => {
        const hour = new Date().getHours();
        const name = user.full_name?.split(' ')[0] || t('appName');
        if (hour < 12) return t('greetMorning', { name });
        if (hour < 18) return t('greetAfternoon', { name });
        return t('greetEvening', { name });
      })()
    : t('tagline');

  return (
    <View style={styles.root}>
      <AppHeader navigation={navigation} transparent onSignIn={() => openAuth('login')} />
      <ScrollView
        bounces={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          paddingBottom: insets.bottom + 88,
          flexGrow: 1,
        }}
      >
        <HeroSlider ctaLabel={heroCta} onCtaPress={onHeroCta} />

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
          <View style={[styles.bookCard, { marginHorizontal: wide ? 0 : padX }]}>
            <Text style={styles.cardEyebrow}>{greet}</Text>
            <Text style={styles.cardTitle}>
              {user?.role === 'rider' ? t('riderDuty') : t('bookYourMoto') || t('bookARide')}
            </Text>
            <Text style={styles.cardSub}>
              {user?.role === 'rider'
                ? t('goOnDuty')
                : t('bookSub')}
            </Text>

            <TouchableOpacity style={styles.searchRow} onPress={goBook} activeOpacity={0.9}>
              <View style={styles.pinWrap}>
                <FontAwesome5 name="map-marker-alt" size={14} color={Colors.primary} solid />
              </View>
              <Text style={styles.searchPlaceholder} numberOfLines={1}>
                {user?.role === 'rider' ? t('goOnDuty') : t('whereGoing') || t('whereWantToGo')}
              </Text>
              <View style={styles.goBtn}>
                <FontAwesome5 name="arrow-right" size={13} color="#fff" solid />
              </View>
            </TouchableOpacity>
          </View>

          {!user ? (
            <View style={[styles.authBlock, { paddingHorizontal: wide ? 0 : padX }]}>
              <TouchableOpacity
                style={styles.secondaryBtn}
                onPress={() => openAuth('register')}
                activeOpacity={0.9}
              >
                <Text style={styles.secondaryBtnText}>{t('createAccount')}</Text>
              </TouchableOpacity>
              <TouchableOpacity onPress={() => openAuth('login')} style={styles.signInLink}>
                <Text style={styles.signInText}>
                  {t('haveAccount')} <Text style={styles.signInStrong}>{t('signIn')}</Text>
                </Text>
              </TouchableOpacity>
            </View>
          ) : (
            <View style={[styles.links, { paddingHorizontal: wide ? 0 : padX }]}>
              <TouchableOpacity
                style={styles.linkChip}
                onPress={() =>
                  appNavigate(
                    navigation,
                    user.role === 'admin' || user.role === 'manager' ? 'AdminDashboard' : 'FindRide'
                  )
                }
              >
                <FontAwesome5 name="map" size={12} color={Colors.primary} solid />
                <Text style={styles.linkChipText}>{t('liveMap') || t('map')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.linkChip}
                onPress={() => appNavigate(navigation, 'History')}
              >
                <FontAwesome5 name="clock" size={12} color={Colors.primary} solid />
                <Text style={styles.linkChipText}>{t('myTrips') || t('rides')}</Text>
              </TouchableOpacity>
              <TouchableOpacity
                style={styles.linkChip}
                onPress={() => appNavigate(navigation, 'Support')}
              >
                <FontAwesome5 name="headset" size={12} color={Colors.primary} solid />
                <Text style={styles.linkChipText}>{t('support')}</Text>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </ScrollView>

      <WhatsAppFab />
      <AuthModal visible={authOpen} onClose={() => setAuthOpen(false)} initialMode={authMode} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.background },
  sheet: {
    marginTop: -18,
    backgroundColor: Colors.background,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingTop: 16,
    paddingBottom: 12,
    zIndex: 2,
    ...Platform.select({
      web: { boxShadow: '0 -8px 24px rgba(6,26,69,0.06)' },
      default: {},
    }),
  },
  bookCard: {
    backgroundColor: Colors.primary,
    borderRadius: 20,
    padding: 18,
    ...elevation(3),
  },
  cardEyebrow: {
    color: 'rgba(255,255,255,0.75)',
    fontWeight: '700',
    fontSize: 11,
    letterSpacing: 0.4,
    textTransform: 'uppercase',
    marginBottom: 6,
  },
  cardTitle: {
    color: '#fff',
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  cardSub: {
    color: 'rgba(255,255,255,0.82)',
    fontSize: 13,
    lineHeight: 19,
    marginTop: 6,
    marginBottom: 14,
  },
  searchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 14,
    paddingLeft: 12,
    paddingRight: 6,
    paddingVertical: 6,
    gap: 10,
  },
  pinWrap: {
    width: 32,
    height: 32,
    borderRadius: 10,
    backgroundColor: Colors.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchPlaceholder: {
    flex: 1,
    color: Colors.muted,
    fontWeight: '600',
    fontSize: 15,
  },
  goBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.primaryDeep,
    alignItems: 'center',
    justifyContent: 'center',
  },
  authBlock: {
    marginTop: 16,
    marginBottom: 4,
  },
  secondaryBtn: {
    height: 48,
    borderRadius: 14,
    borderWidth: 1.5,
    borderColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.surface,
  },
  secondaryBtnText: {
    color: Colors.primary,
    fontWeight: '800',
    fontSize: 15,
  },
  signInLink: { marginTop: 14, alignItems: 'center' },
  signInText: { color: Colors.muted, fontWeight: '600' },
  signInStrong: { color: Colors.primary, fontWeight: '800' },
  links: {
    marginTop: 14,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  linkChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: Colors.surface,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderRadius: 999,
  },
  linkChipText: {
    fontSize: 12,
    fontWeight: '700',
    color: Colors.onSurface,
  },
});
