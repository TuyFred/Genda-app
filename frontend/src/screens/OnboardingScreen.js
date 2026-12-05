import React, { useRef, useState } from 'react';
import {
  View,
  Text,
  Image,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  useWindowDimensions,
  Platform,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FontAwesome5 } from '@expo/vector-icons';
import { Colors, ONBOARD_SLIDES } from '../constants/brand';
import { useLanguage } from '../context/LanguageContext';
import LanguageSwitcher from '../components/LanguageSwitcher';
import GendaLogo from '../components/GendaLogo';

export const ONBOARD_DONE_KEY = 'genda_onboard_done_v2';

export async function markOnboardingDone() {
  try {
    await AsyncStorage.setItem(ONBOARD_DONE_KEY, '1');
  } catch {
    /* ignore */
  }
}

export default function OnboardingScreen({ navigation }) {
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const listRef = useRef(null);
  const [index, setIndex] = useState(0);

  const finish = async (mode) => {
    await markOnboardingDone();
    if (mode === 'register') {
      navigation.replace('Register');
      return;
    }
    navigation.replace('Landing');
  };

  const onPrimary = async () => {
    if (index < ONBOARD_SLIDES.length - 1) {
      const next = index + 1;
      setIndex(next);
      try {
        listRef.current?.scrollToIndex({ index: next, animated: true });
      } catch {
        /* ignore */
      }
      return;
    }
    await finish('register');
  };

  const slide = ONBOARD_SLIDES[index];
  const isLast = index === ONBOARD_SLIDES.length - 1;
  const ctaLabel = t(slide.ctaKey || (isLast ? 'createAccount' : 'getStarted'));

  return (
    <View style={styles.root}>
      <FlatList
        ref={listRef}
        data={ONBOARD_SLIDES}
        keyExtractor={(item) => item.id}
        horizontal
        pagingEnabled
        showsHorizontalScrollIndicator={false}
        bounces={false}
        onMomentumScrollEnd={(e) => {
          const i = Math.round(e.nativeEvent.contentOffset.x / Math.max(1, width));
          setIndex(i);
        }}
        renderItem={({ item }) => (
          <View style={{ width, height }}>
            <Image source={item.image} style={StyleSheet.absoluteFill} resizeMode="cover" />
            <View style={styles.scrim} />
            {item.kind === 'hero' ? (
              <View style={[styles.heroCopy, { paddingTop: insets.top + 48 }]}>
                <GendaLogo size={72} style={styles.logoMark} />
                <Text style={styles.brand}>{t('appName')}</Text>
                <Text style={styles.tagline}>{t('tagline')}</Text>
              </View>
            ) : (
              <View style={[styles.copyCard, { bottom: insets.bottom + 120 }]}>
                <Text style={styles.copyTitle}>{t(item.titleKey)}</Text>
                <Text style={styles.copySub}>{t(item.subtitleKey)}</Text>
              </View>
            )}
          </View>
        )}
      />

      <View style={[styles.chrome, { paddingBottom: Math.max(insets.bottom, 16) + 8 }]}>
        <LanguageSwitcher variant="compact" style={styles.lang} />
        <View style={styles.dots}>
          {ONBOARD_SLIDES.map((s, i) => (
            <View key={s.id} style={[styles.dot, i === index && styles.dotOn]} />
          ))}
        </View>
        <TouchableOpacity style={styles.cta} onPress={onPrimary} activeOpacity={0.9}>
          <Text style={styles.ctaText}>{ctaLabel}</Text>
          <FontAwesome5 name="arrow-right" size={13} color={Colors.onCta} solid />
        </TouchableOpacity>
        <TouchableOpacity style={styles.skip} onPress={() => finish('landing')} hitSlop={10}>
          <Text style={styles.skipText}>{t('skip')}</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#061A45' },
  scrim: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(6, 26, 69, 0.45)',
  },
  heroCopy: {
    alignItems: 'center',
    paddingHorizontal: 28,
  },
  logoMark: {
    marginBottom: 16,
    borderRadius: 18,
  },
  brand: {
    color: '#fff',
    fontSize: 42,
    fontWeight: '900',
    letterSpacing: 1.2,
  },
  tagline: {
    marginTop: 8,
    color: 'rgba(255,255,255,0.9)',
    fontSize: 16,
    fontWeight: '600',
  },
  copyCard: {
    position: 'absolute',
    left: 20,
    right: 20,
    backgroundColor: 'rgba(255,255,255,0.96)',
    borderRadius: 20,
    padding: 22,
    ...Platform.select({
      ios: {
        shadowColor: '#000',
        shadowOpacity: 0.18,
        shadowRadius: 16,
        shadowOffset: { width: 0, height: 8 },
      },
      android: { elevation: 8 },
      default: {},
    }),
  },
  copyTitle: {
    fontSize: 24,
    fontWeight: '800',
    color: Colors.onSurface,
    letterSpacing: -0.3,
    lineHeight: 30,
  },
  copySub: {
    marginTop: 10,
    fontSize: 15,
    lineHeight: 22,
    color: Colors.muted,
    fontWeight: '500',
  },
  chrome: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 22,
    alignItems: 'center',
  },
  lang: { marginBottom: 10 },
  dots: { flexDirection: 'row', gap: 8, marginBottom: 16 },
  dot: {
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: 'rgba(255,255,255,0.35)',
  },
  dotOn: {
    width: 22,
    backgroundColor: Colors.cta,
  },
  cta: {
    width: '100%',
    maxWidth: 420,
    height: 54,
    borderRadius: 28,
    backgroundColor: Colors.cta,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  ctaText: {
    color: Colors.onCta,
    fontSize: 17,
    fontWeight: '800',
  },
  skip: { marginTop: 14, paddingVertical: 6 },
  skipText: {
    color: 'rgba(255,255,255,0.85)',
    fontWeight: '700',
    fontSize: 14,
  },
});
