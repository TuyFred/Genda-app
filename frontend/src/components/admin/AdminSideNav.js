import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView, Platform } from 'react-native';
import { MaterialCommunityIcons } from '@expo/vector-icons';
import { Colors } from '../../constants/brand';
import CompanyLogo from '../CompanyLogo';

const NAV = {
  bg: '#111827',
  panel: '#1F2937',
  border: 'rgba(255,255,255,0.08)',
  text: '#F9FAFB',
  muted: '#9CA3AF',
  active: 'rgba(123,97,255,0.22)',
  accent: Colors.primary,
};

const ICONS = {
  Overview: 'view-dashboard',
  Users: 'account-group',
  Riders: 'motorbike',
  Verify: 'shield-check',
  Messages: 'message-text',
  Payments: 'cash-multiple',
  Plans: 'card-account-details',
  Live: 'map-marker-radius',
  Trips: 'road-variant',
  Rides: 'history',
  Reviews: 'star',
  Reports: 'chart-bar',
  SOS: 'alarm-light',
  Pricing: 'currency-usd',
};

const GROUPS = [
  { title: 'Control', keys: ['Overview', 'Live', 'Trips'] },
  { title: 'People', keys: ['Users', 'Riders', 'Verify', 'Messages'] },
  { title: 'Money', keys: ['Payments', 'Plans', 'Pricing', 'Reports'] },
  { title: 'Safety', keys: ['SOS', 'Reviews', 'Rides'] },
];

export default function AdminSideNav({
  tabs,
  active,
  onSelect,
  user,
  stats,
  onBack,
  onRefresh,
  onLogout,
  t,
}) {
  const byKey = Object.fromEntries(tabs.map((x) => [x.key, x]));
  const roleLabel =
    user?.role === 'admin' ? t?.('superAdmin') || 'Super Admin' : t?.('manager') || 'Manager';

  return (
    <View style={styles.rail}>
      <View style={styles.brand}>
        <View style={styles.logoWrap}>
          <CompanyLogo size={28} />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.brandName}>GENDA</Text>
          <Text style={styles.brandSub}>Operations</Text>
        </View>
      </View>

      <View style={styles.userBox}>
        <View style={styles.userTop}>
          <View style={styles.avatar}>
            <Text style={styles.avatarLetter}>{(user?.full_name || 'A').charAt(0)}</Text>
          </View>
          <View style={{ flex: 1, minWidth: 0 }}>
            <Text style={styles.userName} numberOfLines={1}>
              {user?.full_name || 'Admin'}
            </Text>
            <Text style={styles.userRole}>{roleLabel}</Text>
          </View>
        </View>
        {stats ? (
          <View style={styles.miniStats}>
            <View style={styles.miniChip}>
              <View style={[styles.dot, { backgroundColor: Colors.success }]} />
              <Text style={styles.miniStat}>{stats.online_riders || 0} online</Text>
            </View>
            <View style={styles.miniChip}>
              <View style={[styles.dot, { backgroundColor: Colors.accent }]} />
              <Text style={styles.miniStat}>{stats.pending_verifications || 0} pending</Text>
            </View>
          </View>
        ) : null}
      </View>

      <ScrollView style={styles.navScroll} showsVerticalScrollIndicator={false}>
        {GROUPS.map((group) => (
          <View key={group.title} style={styles.group}>
            <Text style={styles.groupTitle}>{group.title}</Text>
            {group.keys.map((key) => {
              const item = byKey[key];
              if (!item) return null;
              const on = active === key;
              return (
                <TouchableOpacity
                  key={key}
                  style={[styles.item, on && styles.itemOn]}
                  onPress={() => onSelect(key)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: on }}
                >
                  {on ? <View style={styles.activeBar} /> : null}
                  <MaterialCommunityIcons
                    name={ICONS[key] || 'circle-medium'}
                    size={19}
                    color={on ? '#fff' : NAV.muted}
                  />
                  <Text style={[styles.itemLabel, on && styles.itemLabelOn]} numberOfLines={1}>
                    {item.label}
                  </Text>
                  {key === 'Verify' && stats?.pending_verifications ? (
                    <View style={[styles.badge, styles.badgeWarn]}>
                      <Text style={styles.badgeText}>{stats.pending_verifications}</Text>
                    </View>
                  ) : null}
                  {key === 'Live' && stats?.online_riders ? (
                    <View style={[styles.badge, styles.badgeLive]}>
                      <Text style={styles.badgeText}>{stats.online_riders}</Text>
                    </View>
                  ) : null}
                </TouchableOpacity>
              );
            })}
          </View>
        ))}
      </ScrollView>

      <View style={styles.footer}>
        <TouchableOpacity style={styles.footerBtn} onPress={onRefresh}>
          <MaterialCommunityIcons name="refresh" size={18} color="#fff" />
          <Text style={styles.footerBtnText}>{t?.('refresh') || 'Refresh'}</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.footerBtn, styles.footerGhost]} onPress={onBack}>
          <MaterialCommunityIcons name="home-outline" size={18} color={NAV.muted} />
          <Text style={[styles.footerBtnText, { color: NAV.muted }]}>
            {t?.('backHome') || 'Back to app'}
          </Text>
        </TouchableOpacity>
        {onLogout ? (
          <TouchableOpacity
            style={[styles.footerBtn, styles.footerGhost, styles.footerLogout]}
            onPress={onLogout}
          >
            <MaterialCommunityIcons name="logout" size={18} color="#FCA5A5" />
            <Text style={[styles.footerBtnText, { color: '#FCA5A5' }]}>
              {t?.('signOut') || 'Sign out'}
            </Text>
          </TouchableOpacity>
        ) : null}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  rail: {
    width: 272,
    backgroundColor: NAV.bg,
    borderRightWidth: 1,
    borderRightColor: NAV.border,
    paddingTop: 20,
    paddingHorizontal: 14,
    ...(Platform.OS === 'web' ? { height: '100vh', position: 'sticky', top: 0 } : { flex: 1 }),
  },
  brand: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 6,
    marginBottom: 18,
  },
  logoWrap: {
    width: 40,
    height: 40,
    borderRadius: 12,
    backgroundColor: NAV.panel,
    alignItems: 'center',
    justifyContent: 'center',
    borderWidth: 1,
    borderColor: NAV.border,
  },
  brandName: { fontSize: 17, fontWeight: '800', color: NAV.text, letterSpacing: 0.4 },
  brandSub: {
    fontSize: 11,
    fontWeight: '600',
    color: NAV.muted,
    marginTop: 2,
    letterSpacing: 0.8,
    textTransform: 'uppercase',
  },
  userBox: {
    backgroundColor: NAV.panel,
    borderRadius: 14,
    padding: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: NAV.border,
  },
  userTop: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: NAV.accent,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarLetter: { color: '#fff', fontWeight: '800', fontSize: 14 },
  userName: { fontWeight: '700', color: NAV.text, fontSize: 13 },
  userRole: { color: NAV.muted, fontWeight: '600', fontSize: 11, marginTop: 2 },
  miniStats: { marginTop: 12, flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  miniChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(0,0,0,0.25)',
    paddingHorizontal: 8,
    paddingVertical: 5,
    borderRadius: 8,
  },
  dot: { width: 7, height: 7, borderRadius: 4 },
  miniStat: { fontSize: 11, fontWeight: '700', color: NAV.text },
  navScroll: { flex: 1 },
  group: { marginBottom: 14 },
  groupTitle: {
    fontSize: 10,
    fontWeight: '800',
    color: NAV.muted,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    paddingHorizontal: 10,
    marginBottom: 6,
  },
  item: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 10,
    marginBottom: 2,
    overflow: 'hidden',
  },
  itemOn: { backgroundColor: NAV.active },
  activeBar: {
    position: 'absolute',
    left: 0,
    top: 8,
    bottom: 8,
    width: 3,
    borderRadius: 2,
    backgroundColor: NAV.accent,
  },
  itemLabel: { flex: 1, fontSize: 13, fontWeight: '600', color: NAV.muted },
  itemLabelOn: { color: '#fff', fontWeight: '700' },
  badge: {
    minWidth: 20,
    height: 20,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 5,
  },
  badgeWarn: { backgroundColor: Colors.accent },
  badgeLive: { backgroundColor: Colors.success },
  badgeText: { color: '#fff', fontSize: 10, fontWeight: '800' },
  footer: {
    borderTopWidth: 1,
    borderTopColor: NAV.border,
    paddingVertical: 12,
    gap: 6,
  },
  footerBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingVertical: 11,
    paddingHorizontal: 12,
    borderRadius: 10,
    backgroundColor: NAV.accent,
  },
  footerGhost: { backgroundColor: 'transparent' },
  footerLogout: { marginTop: 2 },
  footerBtnText: { fontWeight: '700', color: '#fff', fontSize: 13 },
});
