import React, { useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  Image,
  StyleSheet,
  TouchableOpacity,
  FlatList,
  useWindowDimensions,
  Platform,
  Animated,
} from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { FontAwesome5 } from '@expo/vector-icons';
import { Colors, ONBOARD_SLIDES } from '../constants/brand';
import { useLanguage } from '../context/LanguageContext';
import LanguageSwitcher from '../components/LanguageSwitcher';
import GendaLogo from '../components/GendaLogo';
import { GendaButton, hapticSelect } from '../ui';

export const ONBOARD_DONE_KEY = 'genda_onboard_done_v2';

const TOOL_META = {
  map: { icon: 'map', labelKey: 'onboardToolMap' },
  gps: { icon: 'location-arrow', labelKey: 'onboardToolGps' },
  places: { icon: 'map-marker-alt', labelKey: 'onboardToolPlaces' },
  fare: { icon: 'coins', labelKey: 'onboardToolFare' },
  live: { icon: 'broadcast-tower', labelKey: 'onboardToolLive' },
};

export async function markOnboardingDone() {
  try {
    await AsyncStorage.setItem(ONBOARD_DONE_KEY, '1');
  } catch {
    /* ignore */
  }
}

function ToolChip({ tool, t }) {
  const meta = TOOL_META[tool];
  if (!meta) return null;
  return (
    <View style={styles.toolChip}>
      <FontAwesome5 name={meta.icon} size={11} color={Colors.primary} solid />
      <Text style={styles.toolChipText}>{t(meta.labelKey)}</Text>
    </View>
  );
}

export default function OnboardingScreen({ navigation }) {
  const { t } = useLanguage();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const listRef = useRef(null);
  const [index, setIndex] = useState(0);
  const fade = useRef(new Animated.Value(1)).current;

  const finish = async (mode) => {
    await markOnboardingDone();
    if (mode === 'register') {
      navigation.replace('Register');
      return;
    }
    navigation.replace('Landing');
  };

  const goTo = (next) => {
    const native = Platform.OS !== 'web';
    Animated.sequence([
      Animated.timing(fade, { toValue: 0.55, duration: 120, useNativeDriver: native }),
      Animated.timing(fade, { toValue: 1, duration: 180, useNativeDriver: native }),
    ]).start();
    setIndex(next);
    try {
      listRef.current?.scrollToIndex({ index: next, animated: true });
    } catch {
      /* ignore */
    }
  };

  const onPrimary = async () => {
    hapticSelect();
    if (index < ONBOARD_SLIDES.length - 1) {
      goTo(index + 1);
      return;
    }
    await finish('register');
  };

  const slide = ONBOARD_SLIDES[index];
  const isLast = index === ONBOARD_SLIDES.length - 1;
  const ctaLabel = t(slide.ctaKey || (isLast ? 'createAccount' : 'getStarted'));
  const tools = useMemo(() => slide.tools || [], [slide]);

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
            <View style={styles.scrimTop} />
            <View style={styles.scrimBottom} />

            {item.kind === 'hero' ? (
              <Animated.View
                style={[
                  styles.heroBlock,
                  { paddingTop: insets.top + 36, opacity: fade },
                ]}
              >
                <GendaLogo size={64} style={styles.logoMark} />
                <Text style={styles.brandHero}>{t('appName')}</Text>
                <Text style={styles.taglineHero}>{t('tagline')}</Text>
                <Text style={styles.heroSupport}>
                  {t('safeVerifiedRiders') || 'Safe. Fast. Nearby across Kigali.'}
                </Text>
              </Animated.View>
            ) : (
              <Animated.View
                style={[
                  styles.copyBlock,
                  { bottom: insets.bottom + 168, opacity: fade },
                ]}
              >
                <Text style={styles.copyTitle}>{t(item.titleKey)}</Text>
                <Text style={styles.copySub}>{t(item.subtitleKey)}</Text>
              </Animated.View>
            )}
          </View>
        )}
      />

      <View style={[styles.chrome, { paddingBottom: Math.max(insets.bottom, 14) + 6 }]}>
        {tools.length ? (
          <View style={styles.toolsRow}>
            {tools.map((tool) => (
              <ToolChip key={tool} tool={tool} t={t} />
            ))}
          </View>
        ) : null}

        <LanguageSwitcher variant="compact" style={styles.lang} />

        <View style={styles.dots}>
          {ONBOARD_SLIDES.map((s, i) => (
            <View key={s.id} style={[styles.dot, i === index && styles.dotOn]} />
          ))}
        </View>

        <GendaButton
          title={ctaLabel}
          onPress={onPrimary}
          haptic="medium"
          style={styles.cta}
          rightIcon={<FontAwesome5 name="arrow-right" size={13} color={Colors.onCta} solid />}
        />

        <View style={styles.secondaryRow}>
          {!isLast ? (
            <TouchableOpacity
              onPress={() => {
                hapticSelect();
                finish('landing');
              }}
              hitSlop={10}
            >
              <Text style={styles.skipText}>{t('skip')}</Text>
            </TouchableOpacity>
          ) : (
            <TouchableOpacity
              onPress={() => {
                hapticSelect();
                finish('landing');
              }}
              hitSlop={10}
            >
              <Text style={styles.skipText}>{t('onboardBrowse')}</Text>
            </TouchableOpacity>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: '#0B1F3A' },
  scrimTop: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(6, 26, 69, 0.28)',
  },
  scrimBottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '48%',
    backgroundColor: 'rgba(6, 26, 69, 0.72)',
  },
  heroBlock: {
    alignItems: 'center',
    paddingHorizontal: 28,
  },
  logoMark: {
    marginBottom: 16,
    borderRadius: 18,
  },
  brandHero: {
    color: '#FFFFFF',
    fontSize: 42,
    fontWeight: '900',
    letterSpacing: 2.4,
    textShadowColor: 'rgba(0,0,0,0.35)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 8,
  },
  taglineHero: {
    marginTop: 8,
    color: 'rgba(255,255,255,0.92)',
    fontSize: 18,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  heroSupport: {
    marginTop: 14,
    maxWidth: 300,
    textAlign: 'center',
    color: 'rgba(232,241,252,0.9)',
    fontSize: 14,
    fontWeight: '600',
    lineHeight: 20,
  },
  copyBlock: {
    position: 'absolute',
    left: 22,
    right: 22,
  },
  copyTitle: {
    fontSize: 28,
    fontWeight: '800',
    color: '#FFFFFF',
    letterSpacing: -0.4,
    lineHeight: 34,
    textShadowColor: 'rgba(0,0,0,0.35)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 6,
  },
  copySub: {
    marginTop: 12,
    fontSize: 15,
    lineHeight: 22,
    color: 'rgba(255,255,255,0.88)',
    fontWeight: '500',
    maxWidth: 420,
  },
  chrome: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    paddingHorizontal: 22,
    alignItems: 'center',
  },
  toolsRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginBottom: 12,
  },
  toolChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: 'rgba(255,255,255,0.94)',
    borderRadius: 999,
    paddingHorizontal: 12,
    paddingVertical: 7,
    ...Platform.select({
      ios: {
        shadowColor: '#061A45',
        shadowOpacity: 0.18,
        shadowRadius: 8,
        shadowOffset: { width: 0, height: 3 },
      },
      android: { elevation: 3 },
      default: {},
    }),
  },
  toolChipText: {
    color: Colors.onSurface,
    fontSize: 12,
    fontWeight: '700',
  },
  lang: { marginBottom: 10 },
  dots: { flexDirection: 'row', gap: 7, marginBottom: 14 },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: 'rgba(255,255,255,0.35)',
  },
  dotOn: {
    width: 24,
    backgroundColor: Colors.cta,
  },
  cta: {
    width: '100%',
    maxWidth: 420,
    height: 54,
    borderRadius: 16,
    backgroundColor: Colors.cta,
  },
  secondaryRow: {
    marginTop: 14,
    paddingVertical: 4,
  },
  skipText: {
    color: 'rgba(255,255,255,0.92)',
    fontWeight: '700',
    fontSize: 14,
  },
});
