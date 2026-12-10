import React, { useEffect } from 'react';
import { Modal, View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Colors } from '../constants/brand';
import GendaLogo from './GendaLogo';
import { useAuth } from '../context/AuthContext';
import { useLanguage } from '../context/LanguageContext';
import { blurActiveWebElement } from '../utils/webA11y';

function welcomeCopy(t, user, rider) {
  const name = user?.full_name?.split(' ')[0] || t('appName');
  const title = t('welcomeLoginTitle', { name });
  const role = user?.role;

  if (role === 'admin') {
    return { title, body: t('welcomeAdminBody') };
  }
  if (role === 'manager') {
    return { title, body: t('welcomeManagerBody') };
  }
  if (role === 'rider') {
    const exp = rider?.subscription_expires_at ? new Date(rider.subscription_expires_at) : null;
    const freeActive = rider?.is_verified && exp && exp.getTime() >= Date.now();
    const expired = rider?.is_verified && (!exp || exp.getTime() < Date.now());
    if (!rider?.is_verified) {
      return { title, body: t('welcomeRiderPendingBody') };
    }
    if (expired) {
      return { title, body: t('welcomeRiderPayBody') };
    }
    if (freeActive) {
      return {
        title,
        body: t('welcomeRiderFreeBody', { date: exp.toLocaleDateString() }),
      };
    }
    return { title, body: t('welcomeRiderPendingBody') };
  }
  return { title, body: t('welcomePassengerBody') };
}

export default function WelcomeModal() {
  const { user, rider, welcomeVisible, dismissWelcome } = useAuth();
  const { t } = useLanguage();
  useEffect(() => {
    if (welcomeVisible) blurActiveWebElement();
  }, [welcomeVisible]);
  if (!user || !welcomeVisible) return null;

  const { title, body } = welcomeCopy(t, user, rider);
  const roleLabel =
    user.role === 'admin'
      ? t('superAdmin')
      : user.role === 'manager'
        ? t('manager')
        : user.role === 'rider'
          ? t('motoRider')
          : t('passenger');

  return (
    <Modal visible={welcomeVisible} transparent animationType="fade" onRequestClose={dismissWelcome}>
      <View style={styles.backdrop}>
        <View style={styles.card}>
          <GendaLogo size={56} style={styles.logo} />
          <Text style={styles.brand}>{t('appName')}</Text>
          <Text style={styles.tag}>{t('tagline')}</Text>
          <View style={styles.rolePill}>
            <Text style={styles.roleText}>{roleLabel}</Text>
          </View>
          <Text style={styles.title}>{title}</Text>
          <Text style={styles.body}>{body}</Text>
          <TouchableOpacity style={styles.btn} onPress={dismissWelcome} activeOpacity={0.85}>
            <Text style={styles.btnText}>{t('continue')}</Text>
          </TouchableOpacity>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(26,29,38,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  card: {
    width: '100%',
    maxWidth: 400,
    backgroundColor: Colors.surface,
    borderRadius: 24,
    padding: 28,
    alignItems: 'center',
  },
  logo: { marginBottom: 8 },
  brand: {
    fontSize: 28,
    fontWeight: '800',
    color: Colors.primary,
    letterSpacing: -0.4,
  },
  tag: { color: Colors.muted, marginTop: 4, fontWeight: '600' },
  rolePill: {
    marginTop: 14,
    backgroundColor: Colors.primarySoft,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 999,
  },
  roleText: { color: Colors.secondary, fontWeight: '800', fontSize: 12, letterSpacing: 0.4 },
  title: {
    marginTop: 18,
    fontSize: 20,
    fontWeight: '800',
    color: Colors.onSurface,
    textAlign: 'center',
  },
  body: {
    marginTop: 10,
    fontSize: 15,
    lineHeight: 22,
    color: Colors.muted,
    textAlign: 'center',
  },
  btn: {
    marginTop: 22,
    backgroundColor: Colors.primary,
    borderRadius: 14,
    paddingVertical: 14,
    width: '100%',
    alignItems: 'center',
  },
  btnText: { color: '#fff', fontWeight: '800', fontSize: 16 },
});
