import React, { useEffect, useRef } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TouchableOpacity,
  Modal,
  Animated,
  Dimensions,
  Pressable,
  ScrollView,
  Platform,
} from 'react-native';
import { Colors } from '../constants/brand';
import LanguageSwitcher from './LanguageSwitcher';
import GendaLogo from './GendaLogo';
import SocialIconRow from './SocialIconRow';
import { useLanguage } from '../context/LanguageContext';
import { appNavigate } from '../utils/nav';
import { blurActiveWebElement } from '../utils/webA11y';

const DRAWER_WIDTH = Math.min(Dimensions.get('window').width * 0.82, 320);

export default function BurgerMenu({
  visible,
  onClose,
  navigation,
  user,
  onLogout,
  onSignIn,
  onSignUp,
}) {
  const slide = useRef(new Animated.Value(DRAWER_WIDTH)).current;
  const { t } = useLanguage();

  useEffect(() => {
    if (visible) blurActiveWebElement();
    Animated.timing(slide, {
      toValue: visible ? 0 : DRAWER_WIDTH,
      duration: 260,
      useNativeDriver: Platform.OS !== 'web',
    }).start();
  }, [visible, slide]);

  const go = (screen) => {
    onClose();
    if (screen) setTimeout(() => appNavigate(navigation, screen), 50);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.root}>
        <Pressable style={styles.backdrop} onPress={onClose} />
        <Animated.View style={[styles.drawer, { transform: [{ translateX: slide }] }]}>
          <ScrollView contentContainerStyle={styles.content}>
            <GendaLogo size={52} style={styles.logoImg} />
            <Text style={styles.logo}>{t('appName')}</Text>
            <Text style={styles.tag}>{t('tagline')}</Text>

            <MenuItem label={t('home')} onPress={() => go(user ? (user.role === 'rider' ? 'Duty' : 'Home') : 'Landing')} />
            {user ? (
              <>
                {user.role === 'rider' ? (
                  <>
                    <MenuItem label={t('riderDuty')} onPress={() => go('Duty')} />
                    <MenuItem label={t('riderPortal')} onPress={() => go('RiderDocuments')} />
                    <MenuItem label={t('paySubscription')} onPress={() => go('RiderSubscribe')} />
                    <MenuItem label={t('myRides')} onPress={() => go('History')} />
                    <MenuItem label={t('profile')} onPress={() => go('Profile')} />
                  </>
                ) : (
                  <>
                    <MenuItem label={t('bookAMoto')} onPress={() => go('BookRide')} />
                    <MenuItem label={t('findNearby')} onPress={() => go('FindRide')} />
                    <MenuItem label={t('myRides')} onPress={() => go('History')} />
                    <MenuItem label={t('profile')} onPress={() => go('Profile')} />
                  </>
                )}
                <MenuItem label={t('notifications')} onPress={() => go('Notifications')} />
                {(user.role === 'admin' || user.role === 'manager') && (
                  <MenuItem label={t('adminDashboard')} onPress={() => go('AdminDashboard')} />
                )}
              </>
            ) : (
              <>
                <MenuItem label={t('signIn')} onPress={onSignIn} />
                <MenuItem label={t('createAccount')} onPress={onSignUp} />
              </>
            )}

            <View style={styles.divider} />
            <LanguageSwitcher variant="compact" />
            <View style={styles.divider} />
            <MenuItem label={t('contactSupport')} onPress={() => go('Support')} />
            <View style={styles.socialWrap}>
              <SocialIconRow size={40} />
            </View>

            {user && (
              <TouchableOpacity
                style={styles.logout}
                onPress={() => {
                  onClose();
                  onLogout?.();
                }}
              >
                <Text style={styles.logoutText}>{t('signOut')}</Text>
              </TouchableOpacity>
            )}
          </ScrollView>
        </Animated.View>
      </View>
    </Modal>
  );
}

function MenuItem({ label, onPress }) {
  return (
    <TouchableOpacity style={styles.item} onPress={onPress}>
      <Text style={styles.itemText}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, flexDirection: 'row', justifyContent: 'flex-end' },
  backdrop: { ...StyleSheet.absoluteFillObject, backgroundColor: 'rgba(0,0,0,0.45)' },
  drawer: {
    width: DRAWER_WIDTH,
    height: '100%',
    backgroundColor: Colors.surface,
    paddingTop: 56,
    borderTopLeftRadius: 20,
    borderBottomLeftRadius: 20,
  },
  content: { paddingHorizontal: 22, paddingBottom: 40 },
  logoImg: { alignSelf: 'flex-start', marginBottom: 8 },
  logo: { fontSize: 26, fontWeight: '800', color: Colors.primary },
  tag: { color: Colors.muted, marginBottom: 28, marginTop: 4 },
  item: { paddingVertical: 14 },
  itemText: { fontSize: 17, fontWeight: '600', color: Colors.onSurface },
  divider: { height: 1, backgroundColor: Colors.border, marginVertical: 16 },
  socialWrap: { marginTop: 12, marginBottom: 8 },
  langTitle: {
    fontSize: 12,
    fontWeight: '800',
    color: Colors.muted,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    marginBottom: 10,
  },
  langRow: { flexDirection: 'row', gap: 10 },
  langChip: {
    flex: 1,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    paddingVertical: 12,
    alignItems: 'center',
    backgroundColor: Colors.background,
  },
  langChipOn: { backgroundColor: Colors.primarySoft, borderColor: Colors.primary },
  langText: { fontWeight: '700', color: Colors.muted, fontSize: 13 },
  langTextOn: { color: Colors.primary },
  waBtn: {
    backgroundColor: Colors.whatsapp,
    borderRadius: 14,
    paddingVertical: 14,
    alignItems: 'center',
    marginTop: 8,
  },
  waBtnText: { color: '#fff', fontWeight: '800' },
  logout: {
    marginTop: 24,
    borderWidth: 1.5,
    borderColor: Colors.danger,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  logoutText: { color: Colors.danger, fontWeight: '700' },
});
