import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity } from 'react-native';
import { Colors } from '../constants/brand';
import { elevation } from '../constants/theme';
import { useLanguage } from '../context/LanguageContext';

/**
 * Professional language control.
 * mini  — compact EN | RW for the header
 * segment — full names in a single pill (home, menu, profile, login)
 */
export default function LanguageSwitcher({ variant = 'segment', tone = 'dark', style }) {
  const { lang, setLanguage, t } = useLanguage();

  if (variant === 'mini') {
    const light = tone === 'light';
    return (
      <View
        style={[styles.mini, light ? styles.miniLight : styles.miniDark, style]}
        accessibilityRole="tablist"
      >
        <TouchableOpacity
          onPress={() => setLanguage('en')}
          hitSlop={8}
          accessibilityRole="tab"
          accessibilityState={{ selected: lang === 'en' }}
        >
          <Text
            style={[
              styles.miniText,
              light ? styles.miniTextLight : styles.miniTextDark,
              lang === 'en' && (light ? styles.miniOnLight : styles.miniOnDark),
            ]}
          >
            EN
          </Text>
        </TouchableOpacity>
        <View style={[styles.miniRule, light ? styles.miniRuleLight : styles.miniRuleDark]} />
        <TouchableOpacity
          onPress={() => setLanguage('rw')}
          hitSlop={8}
          accessibilityRole="tab"
          accessibilityState={{ selected: lang === 'rw' }}
        >
          <Text
            style={[
              styles.miniText,
              light ? styles.miniTextLight : styles.miniTextDark,
              lang === 'rw' && (light ? styles.miniOnLight : styles.miniOnDark),
            ]}
          >
            RW
          </Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={[styles.wrap, style]}>
      {variant !== 'compact' ? <Text style={styles.title}>{t('chooseLanguage')}</Text> : null}
      <View style={styles.track}>
        <TouchableOpacity
          style={[styles.seg, lang === 'en' && styles.segOn]}
          onPress={() => setLanguage('en')}
          activeOpacity={0.85}
          accessibilityRole="tab"
          accessibilityState={{ selected: lang === 'en' }}
        >
          <Text style={[styles.segText, lang === 'en' && styles.segTextOn]}>English</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.seg, lang === 'rw' && styles.segOn]}
          onPress={() => setLanguage('rw')}
          activeOpacity={0.85}
          accessibilityRole="tab"
          accessibilityState={{ selected: lang === 'rw' }}
        >
          <Text style={[styles.segText, lang === 'rw' && styles.segTextOn]}>Ikinyarwanda</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { width: '100%' },
  title: {
    fontSize: 11,
    fontWeight: '700',
    color: Colors.muted,
    letterSpacing: 1.2,
    textTransform: 'uppercase',
    marginBottom: 8,
  },
  track: {
    flexDirection: 'row',
    backgroundColor: Colors.background,
    borderRadius: 12,
    padding: 3,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  seg: {
    flex: 1,
    height: 40,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segOn: {
    backgroundColor: Colors.surface,
    ...elevation(1),
  },
  segText: {
    fontSize: 13,
    fontWeight: '600',
    color: Colors.muted,
    letterSpacing: 0.15,
  },
  segTextOn: {
    color: Colors.primary,
    fontWeight: '800',
  },
  mini: {
    flexDirection: 'row',
    alignItems: 'center',
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 5,
    gap: 6,
  },
  miniLight: { backgroundColor: 'rgba(255,255,255,0.16)' },
  miniDark: {
    backgroundColor: Colors.background,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  miniText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
  },
  miniTextLight: { color: 'rgba(255,255,255,0.55)' },
  miniTextDark: { color: Colors.muted },
  miniOnLight: { color: '#fff', fontWeight: '800' },
  miniOnDark: { color: Colors.primary, fontWeight: '800' },
  miniRule: { width: 1, height: 10 },
  miniRuleLight: { backgroundColor: 'rgba(255,255,255,0.28)' },
  miniRuleDark: { backgroundColor: Colors.border },
});
