import React, { useState } from 'react';
import {
  View,
  Text,
  StyleSheet,
  ScrollView,
  TouchableOpacity,
  useWindowDimensions,
  Platform,
} from 'react-native';
import { FontAwesome5, MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import AppHeader from '../components/AppHeader';
import HeroSlider from '../components/HeroSlider';
import AppFooter from '../components/AppFooter';
import SocialFab from '../components/SocialFab';
import AuthModal from '../components/AuthModal';
import { Colors } from '../constants/brand';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { appNavigate } from '../utils/nav';
import { elevation } from '../utils/platformStyles';
import { useWebLayout } from '../hooks/useWebLayout';

export default function LandingHomeScreen({ navigation }) {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const {
    isDesktop,
    isWide,
    isTablet,
    isPhablet,
    isPhone,
    isMobileWeb,
    isWeb,
    isShort,
    contentPad,
    contentMax,
  } = useWebLayout();
  const { user } = useAuth();
  const { t } = useLanguage();
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState('login');

  const wide = isDesktop || isTablet;
  const showTrust = isDesktop && !isShort;
  const padX = isMobileWeb ? (isPhone ? 14 : 18) : contentPad;
  const quickGap = isPhone ? 6 : isPhablet ? 10 : 16;
  const quickWidth = wide
    ? isWide
      ? 128
      : 112
    : Math.max(64, Math.min((width - padX * 2 - quickGap * 3) / 4, isPhone ? 78 : 92));

  const openAuth = (mode) => {
    setAuthMode(mode);
    setAuthOpen(true);
  };

  const primaryAction = () => {
    if (user?.role === 'rider') {
      appNavigate(navigation, 'Duty');
      return;
    }
    if (!user) {
      openAuth('login');
      return;
    }
    appNavigate(navigation, 'BookRide');
  };

  const heroCta =
    user?.role === 'rider' ? t('goOnDuty') : user ? t('bookYourMoto') : t('createFreeAccount');

  const onHeroCta = () => {
    if (!user) openAuth('register');
    else primaryAction();
  };

  return (
    <View style={styles.root}>
      <AppHeader navigation={navigation} transparent onSignIn={() => openAuth('login')} />
      <ScrollView
        bounces={false}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: insets.bottom + (isMobileWeb ? 88 : 72) }}
      >
        <HeroSlider
          ctaLabel={isWeb && user ? heroCta : undefined}
          onCtaPress={isWeb && user ? onHeroCta : undefined}
          compactCta
        />

        <View
          style={[
            styles.panel,
            wide && styles.panelWide,
            isPhone && styles.panelPhone,
            isShort && styles.panelShort,
            {
              paddingHorizontal: wide ? contentPad : 0,
              maxWidth: wide ? contentMax : undefined,
            },
          ]}
        >
          {user?.role === 'rider' ? (
            <View
              style={[
                styles.bookCard,
                { marginHorizontal: wide ? 0 : padX },
                wide && styles.bookCardWide,
                isPhone && styles.bookCardPhone,
              ]}
            >
              <Text style={[styles.bookTitle, wide && styles.bookTitleWide, isPhone && styles.bookTitlePhone]}>
                {t('riderDuty')}
              </Text>
              <Text style={[styles.bookSub, isPhone && styles.bookSubPhone]} numberOfLines={isPhone ? 2 : 3}>
                {t('onlineHint')}
              </Text>
              <TouchableOpacity
                style={[styles.searchBar, isPhone && styles.searchBarPhone]}
                onPress={() => appNavigate(navigation, 'Duty')}
                activeOpacity={0.9}
              >
                <FontAwesome5 name="motorbike" size={13} color={Colors.primary} />
                <Text style={styles.searchPlaceholder}>{t('goOnDuty')}</Text>
                <View style={styles.searchGo}>
                  <FontAwesome5 name="arrow-right" size={11} color="#fff" />
                </View>
              </TouchableOpacity>
            </View>
          ) : (
            <View
              style={[
                styles.bookCard,
                { marginHorizontal: wide ? 0 : padX },
                wide && styles.bookCardWide,
                isPhone && styles.bookCardPhone,
              ]}
            >
              <Text style={[styles.bookTitle, wide && styles.bookTitleWide, isPhone && styles.bookTitlePhone]}>
                {user
                  ? `${t('bookYourMoto')} — ${user.full_name?.split(' ')[0] || ''}`
                  : t('bookYourMoto')}
              </Text>
              <Text style={[styles.bookSub, isPhone && styles.bookSubPhone]} numberOfLines={isPhone ? 2 : 3}>
                {t('bookSub')}
              </Text>
              <TouchableOpacity
                style={[styles.searchBar, isPhone && styles.searchBarPhone]}
                onPress={primaryAction}
                activeOpacity={0.9}
              >
                <FontAwesome5 name="map-marker-alt" size={13} color={Colors.primary} />
                <Text style={styles.searchPlaceholder}>{t('whereGoing')}</Text>
                <View style={styles.searchGo}>
                  <FontAwesome5 name="arrow-right" size={11} color="#fff" />
                </View>
              </TouchableOpacity>
            </View>
          )}

          {showTrust ? (
            <View style={styles.trustRow}>
              <Trust tip={t('hero4Sub')} icon="shield-check" />
              <Trust tip={t('hero3Sub')} icon="cash-fast" />
              <Trust tip={t('hero2Sub')} icon="map-marker-path" />
            </View>
          ) : null}

          <View
            style={[
              styles.quickRow,
              { paddingHorizontal: wide ? 0 : padX, gap: quickGap },
              wide && styles.quickRowWide,
            ]}
          >
            {user?.role === 'rider' ? (
              <>
                <Quick icon="motorbike" label={t('duty')} width={quickWidth} compact={isPhone} onPress={() => appNavigate(navigation, 'Duty')} />
                <Quick
                  icon="file-document-outline"
                  label={t('documentsAndPhoto')}
                  width={quickWidth}
                  compact={isPhone}
                  onPress={() => appNavigate(navigation, 'RiderDocuments')}
                />
                <Quick
                  icon="clock-outline"
                  label={t('myTrips')}
                  width={quickWidth}
                  compact={isPhone}
                  onPress={() => appNavigate(navigation, 'History')}
                />
                <Quick
                  icon="whatsapp"
                  label={t('support')}
                  brand
                  width={quickWidth}
                  compact={isPhone}
                  onPress={() => appNavigate(navigation, 'Support')}
                />
              </>
            ) : (
              <>
                <Quick icon="motorbike" label={t('bookMoto')} width={quickWidth} compact={isPhone} onPress={primaryAction} />
                <Quick
                  icon="package-variant-closed"
                  label={t('sendPkg')}
                  width={quickWidth}
                  compact={isPhone}
                  onPress={() => {
                    if (!user) openAuth('login');
                    else appNavigate(navigation, 'SendPackage');
                  }}
                />
                <Quick
                  icon="map-marker-radius"
                  label={t('liveMap')}
                  width={quickWidth}
                  compact={isPhone}
                  onPress={() => {
                    if (!user) openAuth('login');
                    else if (user.role === 'rider') appNavigate(navigation, 'Duty');
                    else if (user.role === 'admin' || user.role === 'manager') {
                      appNavigate(navigation, 'AdminDashboard');
                    } else appNavigate(navigation, 'FindRide');
                  }}
                />
                <Quick
                  icon="whatsapp"
                  label={t('support')}
                  brand
                  width={quickWidth}
                  compact={isPhone}
                  onPress={() => appNavigate(navigation, 'Support')}
                />
              </>
            )}
          </View>

          {!user && (
            <View style={[styles.authCtas, { paddingHorizontal: padX }]}>
              <TouchableOpacity style={[styles.primaryBtn, isPhone && styles.primaryBtnPhone]} onPress={() => openAuth('register')}>
                <Text style={styles.primaryBtnText}>{t('createFreeAccount')}</Text>
              </TouchableOpacity>
            </View>
          )}

          {user && (user.role === 'admin' || user.role === 'manager') && (
            <TouchableOpacity
              style={[styles.adminBtn, { marginHorizontal: padX }, wide && { marginHorizontal: 0 }]}
              onPress={() => appNavigate(navigation, 'AdminDashboard')}
            >
              <Text style={styles.adminBtnText}>{t('adminDashboard')}</Text>
            </TouchableOpacity>
          )}
        </View>

        <AppFooter navigation={navigation} />
      </ScrollView>

      <SocialFab />
      <AuthModal visible={authOpen} onClose={() => setAuthOpen(false)} initialMode={authMode} />
    </View>
  );
}

function Trust({ tip, icon }) {
  return (
    <View style={styles.trustItem}>
      <MaterialCommunityIcons name={icon} size={20} color={Colors.primary} />
      <Text style={styles.trustText} numberOfLines={2}>
        {tip}
      </Text>
    </View>
  );
}

function Quick({ icon, label, onPress, brand, width, compact }) {
  return (
    <TouchableOpacity style={[styles.quick, { width }]} onPress={onPress} activeOpacity={0.85}>
      <View style={[styles.quickIcon, compact && styles.quickIconCompact]}>
        {brand ? (
          <FontAwesome5 name={icon} size={compact ? 15 : 17} color={Colors.primary} brand />
        ) : (
          <MaterialCommunityIcons name={icon} size={compact ? 18 : 20} color={Colors.primary} />
        )}
      </View>
      <Text style={[styles.quickLabel, compact && styles.quickLabelCompact]} numberOfLines={2}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: Colors.background },
  panel: {
    marginTop: -20,
    backgroundColor: Colors.background,
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    paddingTop: 16,
    paddingBottom: 6,
    zIndex: 2,
    ...Platform.select({
      web: { boxShadow: '0 -8px 28px rgba(12,14,22,0.1)' },
      default: {},
    }),
  },
  panelWide: {
    width: '100%',
    alignSelf: 'center',
    marginTop: -28,
    borderTopLeftRadius: 26,
    borderTopRightRadius: 26,
    paddingTop: 20,
  },
  panelPhone: {
    marginTop: -16,
    borderTopLeftRadius: 18,
    borderTopRightRadius: 18,
    paddingTop: 14,
  },
  panelShort: {
    marginTop: -14,
    paddingTop: 12,
  },
  bookCard: {
    backgroundColor: Colors.primary,
    borderRadius: 18,
    padding: 16,
    ...elevation(6),
  },
  bookCardWide: {
    padding: 20,
    borderRadius: 20,
  },
  bookCardPhone: {
    padding: 14,
    borderRadius: 16,
  },
  bookTitle: { color: '#fff', fontSize: 18, fontWeight: '800', letterSpacing: -0.2 },
  bookTitleWide: { fontSize: 22, letterSpacing: -0.3 },
  bookTitlePhone: { fontSize: 17 },
  bookSub: { color: 'rgba(255,255,255,0.85)', marginTop: 4, marginBottom: 12, fontSize: 12, lineHeight: 17 },
  bookSubPhone: { fontSize: 11, marginBottom: 10, lineHeight: 15 },
  searchBar: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#fff',
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 10,
    gap: 8,
  },
  searchBarPhone: {
    paddingVertical: 9,
    borderRadius: 11,
  },
  searchPlaceholder: { flex: 1, color: Colors.muted, fontWeight: '600', fontSize: 13 },
  searchGo: {
    width: 28,
    height: 28,
    borderRadius: 8,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  trustRow: {
    flexDirection: 'row',
    gap: 12,
    marginTop: 16,
    marginBottom: 2,
  },
  trustItem: {
    flex: 1,
    backgroundColor: Colors.surface,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 12,
    gap: 8,
    minHeight: 78,
  },
  trustText: {
    color: Colors.onSurface,
    fontSize: 12,
    fontWeight: '600',
    lineHeight: 16,
  },
  quickRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 16,
    marginBottom: 6,
  },
  quickRowWide: {
    justifyContent: 'flex-start',
    marginTop: 18,
  },
  quick: { alignItems: 'center' },
  quickIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: Colors.surface,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 6,
  },
  quickIconCompact: {
    width: 42,
    height: 42,
    borderRadius: 12,
  },
  quickLabel: { fontSize: 11, fontWeight: '700', color: Colors.onSurface, textAlign: 'center' },
  quickLabelCompact: { fontSize: 10 },
  authCtas: {
    marginTop: 14,
    marginBottom: 6,
    alignItems: 'center',
  },
  primaryBtn: {
    backgroundColor: Colors.primary,
    borderRadius: 12,
    height: 42,
    paddingHorizontal: 28,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 180,
    width: '100%',
    maxWidth: 320,
  },
  primaryBtnPhone: {
    height: 40,
  },
  primaryBtnText: { color: '#fff', fontWeight: '700', fontSize: 14 },
  adminBtn: {
    marginTop: 10,
    marginBottom: 6,
    backgroundColor: Colors.secondary,
    borderRadius: 12,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  adminBtnText: { color: '#fff', fontWeight: '800' },
});
