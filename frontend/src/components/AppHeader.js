import React, { useEffect, useState } from 'react';
import { View, Text, StyleSheet, TouchableOpacity, StatusBar, Image } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FontAwesome5 } from '@expo/vector-icons';
import { Colors } from '../constants/brand';
import { notificationApi } from '../services/api';
import BurgerMenu from './BurgerMenu';
import AuthModal from './AuthModal';
import GendaLogo from './GendaLogo';
import LanguageSwitcher from './LanguageSwitcher';
import PhotoViewer from './PhotoViewer';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { appNavigate } from '../utils/nav';
import { mediaUrl } from '../utils/media';
import { useWebLayout } from '../hooks/useWebLayout';

export default function AppHeader({
  navigation,
  transparent = false,
  title,
  onSignIn,
}) {
  const insets = useSafeAreaInsets();
  const { user, logout } = useAuth();
  const { t } = useLanguage();
  const { isDesktop } = useWebLayout();
  const [menuOpen, setMenuOpen] = useState(false);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState('login');
  const [unread, setUnread] = useState(0);
  const [photoOpen, setPhotoOpen] = useState(false);
  const [avatarBroken, setAvatarBroken] = useState(false);
  const avatarUri = !avatarBroken && user?.avatar_url ? mediaUrl(user.avatar_url) : null;

  useEffect(() => {
    setAvatarBroken(false);
  }, [user?.id, user?.avatar_url]);

  useEffect(() => {
    let active = true;
    async function loadUnread() {
      if (!user) return setUnread(0);
      try {
        const { data } = await notificationApi.unreadCount();
        if (active) setUnread(data.data.unread || 0);
      } catch {
        if (active) setUnread(0);
      }
    }
    loadUnread();
    return () => {
      active = false;
    };
  }, [user]);

  return (
    <>
      <View
        style={[
          styles.bar,
          transparent ? styles.barTransparent : styles.barSolid,
          isDesktop && styles.barDesktop,
          { paddingTop: Math.max(insets.top, StatusBar.currentHeight || 0) + 6 },
        ]}
      >
        {!(isDesktop && user) ? (
          <TouchableOpacity style={styles.burgerBtn} onPress={() => setMenuOpen(true)}>
            <View style={[styles.line, transparent && styles.lineLight]} />
            <View style={[styles.line, styles.lineMid, transparent && styles.lineLight]} />
            <View style={[styles.line, transparent && styles.lineLight]} />
          </TouchableOpacity>
        ) : (
          <View style={styles.burgerBtn} />
        )}

        <View style={styles.brandWrap}>
          {title ? (
            <>
              <GendaLogo size={isDesktop ? 30 : 26} />
              <Text
                style={[
                  styles.brand,
                  isDesktop && styles.brandDesktop,
                  transparent && styles.brandLight,
                ]}
                numberOfLines={1}
              >
                {title}
              </Text>
            </>
          ) : (
            <GendaLogo variant="lockup" size={isDesktop ? 30 : 26} light={transparent} />
          )}
        </View>

        <View style={styles.right}>
          <LanguageSwitcher variant="mini" tone={transparent ? 'light' : 'dark'} />
          {user ? (
            <>
            <TouchableOpacity
              style={[styles.iconBtn, transparent && styles.iconBtnLight]}
              onPress={() => appNavigate(navigation, 'Notifications')}
            >
              <FontAwesome5 name="bell" size={15} color={transparent ? '#fff' : Colors.onSurface} />
              {unread > 0 && <View style={styles.badge}><Text style={styles.badgeText}>{unread}</Text></View>}
            </TouchableOpacity>
            <TouchableOpacity
              style={styles.avatar}
              onPress={() => appNavigate(navigation, 'Profile')}
              onLongPress={() => {
                if (avatarUri) setPhotoOpen(true);
              }}
              accessibilityLabel={t('profile')}
            >
              {avatarUri ? (
                <Image
                  source={{ uri: avatarUri }}
                  style={styles.avatarImg}
                  onError={() => setAvatarBroken(true)}
                />
              ) : (
                <Text style={styles.avatarText}>
                  {(user.full_name || 'U').charAt(0).toUpperCase()}
                </Text>
              )}
            </TouchableOpacity>
            </>
          ) : (
          <TouchableOpacity
            style={styles.signBtn}
            onPress={() => (onSignIn ? onSignIn() : setAuthOpen(true))}
          >
            <Text style={styles.signBtnText}>{t('signIn')}</Text>
          </TouchableOpacity>
          )}
        </View>
      </View>

      <BurgerMenu
        visible={menuOpen}
        onClose={() => setMenuOpen(false)}
        navigation={navigation}
        user={user}
        onLogout={logout}
        onSignIn={() => {
          setMenuOpen(false);
          setAuthMode('login');
          setAuthOpen(true);
        }}
        onSignUp={() => {
          setMenuOpen(false);
          setAuthMode('register');
          setAuthOpen(true);
        }}
      />

      <AuthModal visible={authOpen} onClose={() => setAuthOpen(false)} initialMode={authMode} />
      <PhotoViewer visible={photoOpen} uri={avatarUri} onClose={() => setPhotoOpen(false)} />
    </>
  );
}

const styles = StyleSheet.create({
  bar: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    zIndex: 20,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  barDesktop: {
    paddingHorizontal: 24,
    paddingBottom: 14,
  },
  barTransparent: { backgroundColor: 'transparent' },
  barSolid: {
    backgroundColor: Colors.surface,
    borderBottomWidth: 1,
    borderBottomColor: Colors.border,
  },
  burgerBtn: {
    width: 44,
    height: 44,
    justifyContent: 'center',
    gap: 5,
    paddingLeft: 4,
  },
  line: { width: 22, height: 2.5, borderRadius: 2, backgroundColor: Colors.onSurface },
  lineMid: { width: 16 },
  lineLight: { backgroundColor: '#fff' },
  brandWrap: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    paddingHorizontal: 4,
  },
  brand: {
    fontSize: 14,
    fontWeight: '700',
    letterSpacing: 0.6,
    color: Colors.primary,
  },
  brandDesktop: {
    fontSize: 15,
    letterSpacing: 0.4,
  },
  brandLight: { color: '#fff' },
  signBtn: {
    backgroundColor: Colors.accent,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 999,
  },
  signBtnText: { color: '#1A1D26', fontWeight: '800', fontSize: 12 },
  right: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  iconBtn: {
    width: 36,
    height: 36,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.background,
  },
  iconBtnLight: { backgroundColor: 'rgba(255,255,255,0.2)' },
  avatar: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: Colors.primary,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badge: {
    position: 'absolute',
    top: -4,
    right: -4,
    minWidth: 18,
    height: 18,
    borderRadius: 9,
    backgroundColor: Colors.danger,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4,
  },
  badgeText: {
    color: '#fff',
    fontSize: 10,
    fontWeight: '800',
  },
  avatarText: { color: '#fff', fontWeight: '800', fontSize: 16 },
  avatarImg: { width: 40, height: 40, borderRadius: 20 },
});
