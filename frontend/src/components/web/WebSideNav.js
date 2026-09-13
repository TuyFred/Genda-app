import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Platform } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { useNavigation, useNavigationState } from '@react-navigation/native';
import { Colors } from '../../constants/brand';
import { Radius, elevation } from '../../constants/theme';
import { useLanguage } from '../../context/LanguageContext';
import { useAuth } from '../../context/AuthContext';
import CompanyLogo from '../CompanyLogo';
import { appNavigate, MAIN_TABS } from '../../utils/nav';
import { riderIsOnline } from '../../utils/riderDuty';
import { useWebLayout } from '../../hooks/useWebLayout';

function NavItem({ icon, label, active, onPress, compact }) {
  return (
    <TouchableOpacity
      style={[styles.item, active && styles.itemActive, compact && styles.itemCompact]}
      onPress={onPress}
      accessibilityRole="button"
      accessibilityState={{ selected: active }}
    >
      <MaterialCommunityIcons
        name={icon}
        size={compact ? 20 : 22}
        color={active ? Colors.primary : Colors.muted}
      />
      <Text style={[styles.itemLabel, active && styles.itemLabelActive]} numberOfLines={1}>
        {label}
      </Text>
    </TouchableOpacity>
  );
}

/** Side nav sits outside Tab.Navigator — walk nested state to find the active tab. */
function useActiveTab() {
  return useNavigationState((state) => {
    const walk = (s) => {
      if (!s?.routes?.length) return '';
      const route = s.routes[s.index ?? 0];
      if (!route) return '';
      if (route.state) {
        const nested = walk(route.state);
        if (nested) return nested;
      }
      if (MAIN_TABS.has(route.name)) return route.name;
      return '';
    };
    return walk(state);
  });
}

export default function WebSideNav({ mode = 'passenger' }) {
  const navigation = useNavigation();
  const { t } = useLanguage();
  const { user, rider, logout } = useAuth();
  const active = useActiveTab();
  const { compactNav } = useWebLayout();
  const isAdmin = user?.role === 'admin' || user?.role === 'manager';
  const online = mode === 'rider' && riderIsOnline(rider);

  const passengerMain = [
    { name: 'Home', icon: 'home-variant', label: t('home') },
    { name: 'FindRide', icon: 'map', label: t('map') },
    { name: 'BookRideTab', icon: 'motorbike', label: t('book'), stack: 'BookRide' },
    { name: 'History', icon: 'clock-outline', label: t('rides') },
    { name: 'Profile', icon: 'account-circle', label: t('profile') },
  ];

  const riderMain = [
    { name: 'Duty', icon: 'motorbike', label: t('incomingRequests') },
    { name: 'FindRide', icon: 'map', label: t('map') },
    { name: 'BookRideTab', icon: 'map-marker-path', label: t('book'), stack: 'BookRide' },
    { name: 'History', icon: 'clock-outline', label: t('rides') },
    { name: 'Profile', icon: 'account-circle', label: t('profile') },
  ];

  const items = mode === 'rider' ? riderMain : passengerMain;

  const go = (item) => {
    // Side nav is outside Tab.Navigator (stack context). Always nest tab screens under Main.
    if (item.stack) {
      appNavigate(navigation, item.stack);
      return;
    }
    appNavigate(navigation, item.name);
  };

  const roleLabel =
    mode === 'rider'
      ? t('motoRider') || 'Rider'
      : isAdmin
        ? user?.role === 'admin'
          ? t('superAdmin') || 'Admin'
          : t('manager') || 'Manager'
        : t('passenger') || 'Passenger';

  return (
    <View style={[styles.rail, compactNav && styles.railCompact]}>
      <View style={styles.brand}>
        <CompanyLogo size={compactNav ? 28 : 32} />
        <View style={{ flex: 1 }}>
          <Text style={styles.brandName}>{t('appName')}</Text>
          <Text style={styles.tagline} numberOfLines={1}>
            {t('tagline') || 'Safe. Fast. Nearby.'}
          </Text>
        </View>
      </View>

      <View style={styles.roleCard}>
        <View style={styles.roleTop}>
          <Text style={styles.roleName} numberOfLines={1}>
            {user?.full_name || roleLabel}
          </Text>
          <View style={[styles.rolePill, mode === 'rider' && online && styles.rolePillOn]}>
            <Text style={[styles.rolePillText, mode === 'rider' && online && styles.rolePillTextOn]}>
              {mode === 'rider' ? (online ? `🟢 ${t('youOnline') || 'Online'}` : roleLabel) : roleLabel}
            </Text>
          </View>
        </View>
      </View>

      <Text style={styles.sectionLabel}>{t('home') || 'Main'}</Text>
      <ScrollView style={styles.nav} showsVerticalScrollIndicator={false}>
        {items.map((item) => (
          <NavItem
            key={item.name}
            icon={item.icon}
            label={item.label}
            active={active === item.name}
            compact={compactNav}
            onPress={() => go(item)}
          />
        ))}

        <Text style={[styles.sectionLabel, { marginTop: 14 }]}>{t('support') || 'More'}</Text>

        {isAdmin ? (
          <>
            <NavItem
              icon="shield-account"
              label={t('admin') || 'Admin'}
              active={false}
              compact={compactNav}
              onPress={() => appNavigate(navigation, 'AdminDashboard')}
            />
            <NavItem
              icon="map-marker-radius"
              label={t('liveMap') || 'Live map'}
              active={false}
              compact={compactNav}
              onPress={() => navigation.navigate('AdminDashboard', { initialTab: 'Live' })}
            />
          </>
        ) : null}
        {mode === 'passenger' ? (
          <NavItem
            icon="package-variant"
            label={t('sendPackage') || 'Package'}
            active={false}
            compact={compactNav}
            onPress={() => appNavigate(navigation, 'SendPackage')}
          />
        ) : null}
        {mode === 'rider' ? (
          <>
            <NavItem
              icon="file-document-outline"
              label={t('documentsAndPhoto') || 'Documents'}
              active={false}
              compact={compactNav}
              onPress={() => appNavigate(navigation, 'RiderDocuments')}
            />
            <NavItem
              icon="cash"
              label={t('riderSubscription') || 'Subscribe'}
              active={false}
              compact={compactNav}
              onPress={() => appNavigate(navigation, 'RiderSubscribe')}
            />
          </>
        ) : null}
        <NavItem
          icon="bell-outline"
          label={t('notifications') || 'Alerts'}
          active={false}
          compact={compactNav}
          onPress={() => appNavigate(navigation, 'Notifications')}
        />
        <NavItem
          icon="lifebuoy"
          label={t('support') || 'Support'}
          active={false}
          compact={compactNav}
          onPress={() => appNavigate(navigation, 'Support')}
        />
      </ScrollView>

      <TouchableOpacity
        style={styles.logout}
        onPress={async () => {
          try {
            await logout();
          } catch {
            /* force clear already happens inside logout */
          }
        }}
      >
        <MaterialCommunityIcons name="logout" size={18} color={Colors.danger} />
        <Text style={styles.logoutText}>{t('signOut') || 'Sign out'}</Text>
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  rail: {
    width: 260,
    backgroundColor: Colors.surface,
    borderRightWidth: 1,
    borderRightColor: Colors.border,
    paddingTop: 18,
    paddingBottom: 12,
    paddingHorizontal: 12,
    ...(Platform.OS === 'web' ? { height: '100vh', position: 'sticky', top: 0 } : { flex: 1 }),
    ...elevation(1),
  },
  railCompact: { width: 220, paddingHorizontal: 10 },
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 8,
    marginBottom: 14,
  },
  brandName: {
    fontSize: 19,
    fontWeight: '800',
    color: Colors.primary,
    letterSpacing: 0.2,
  },
  tagline: {
    fontSize: 11,
    color: Colors.muted,
    marginTop: 2,
    fontWeight: '600',
  },
  roleCard: {
    backgroundColor: Colors.background,
    borderRadius: Radius.md,
    borderWidth: 1,
    borderColor: Colors.border,
    padding: 12,
    marginBottom: 14,
  },
  roleTop: { gap: 8 },
  roleName: { fontWeight: '800', color: Colors.onSurface, fontSize: 14 },
  rolePill: {
    alignSelf: 'flex-start',
    backgroundColor: Colors.primarySoft || '#E8E4FF',
    borderRadius: 999,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  rolePillOn: { backgroundColor: '#DCFCE7' },
  rolePillText: { fontSize: 11, fontWeight: '800', color: Colors.primary },
  rolePillTextOn: { color: '#15803D' },
  sectionLabel: {
    fontSize: 10,
    fontWeight: '800',
    color: Colors.muted,
    letterSpacing: 1,
    textTransform: 'uppercase',
    paddingHorizontal: 10,
    marginBottom: 4,
  },
  nav: { flex: 1 },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: Radius.md,
    marginBottom: 2,
  },
  itemCompact: { paddingVertical: 10, gap: 10 },
  itemActive: {
    backgroundColor: Colors.primarySoft || '#E8E4FF',
  },
  itemLabel: {
    flex: 1,
    fontSize: 13,
    fontWeight: '600',
    color: Colors.onSurface,
  },
  itemLabelActive: {
    color: Colors.primary,
    fontWeight: '800',
  },
  logout: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 12,
    paddingHorizontal: 12,
    borderTopWidth: 1,
    borderTopColor: Colors.border,
    marginTop: 8,
  },
  logoutText: {
    color: Colors.danger,
    fontWeight: '700',
    fontSize: 13,
  },
});
