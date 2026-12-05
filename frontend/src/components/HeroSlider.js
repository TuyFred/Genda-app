import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  Image,
  StyleSheet,
  FlatList,
  Platform,
  TouchableOpacity,
  useWindowDimensions,
} from 'react-native';
import { FontAwesome5 } from '@expo/vector-icons';
import { Colors, HERO_SLIDES } from '../constants/brand';
import { useLanguage } from '../context/LanguageContext';
import { useWebLayout } from '../hooks/useWebLayout';

/**
 * Full-bleed hero — light bottom fade only (no heavy cover), smooth paging.
 */
export default function HeroSlider({ ctaLabel, onCtaPress }) {
  const { t, lang } = useLanguage();
  const { width: windowWidth } = useWindowDimensions();
  const { isDesktop, isWide, isTablet, isPhablet, isPhone, isShort, isTiny, homeHeroHeight } =
    useWebLayout();
  const [slideW, setSlideW] = useState(Math.max(1, Math.round(windowWidth)));
  const heroHeight = homeHeroHeight;
  const listRef = useRef(null);
  const [index, setIndex] = useState(0);
  const indexRef = useRef(0);
  indexRef.current = index;

  const onWrapLayout = useCallback((e) => {
    const w = Math.round(e.nativeEvent.layout.width);
    if (w > 0 && Math.abs(w - slideW) > 1) setSlideW(w);
  }, [slideW]);

  useEffect(() => {
    setSlideW(Math.max(1, Math.round(windowWidth)));
  }, [windowWidth]);

  useEffect(() => {
    const timer = setInterval(() => {
      const next = (indexRef.current + 1) % HERO_SLIDES.length;
      setIndex(next);
      try {
        listRef.current?.scrollToIndex({ index: next, animated: true });
      } catch {
        try {
          listRef.current?.scrollToOffset({ offset: next * slideW, animated: true });
        } catch {
          /* ignore */
        }
      }
    }, 4800);
    return () => clearInterval(timer);
  }, [slideW]);

  const type = useMemo(() => {
    if (isWide) return { title: 36, sub: 16, eye: 12, padX: 40, padB: 36, max: 520 };
    if (isDesktop) return { title: 32, sub: 15, eye: 11, padX: 36, padB: 34, max: 460 };
    if (isTablet) return { title: 28, sub: 14, eye: 11, padX: 28, padB: 32, max: 400 };
    if (isPhablet) return { title: 24, sub: 14, eye: 10, padX: 22, padB: 30, max: 360 };
    return {
      title: isTiny ? 22 : 24,
      sub: 13,
      eye: 10,
      padX: 18,
      padB: isShort ? 28 : 32,
      max: 340,
    };
  }, [isWide, isDesktop, isTablet, isPhablet, isTiny, isShort]);

  const showCta = Boolean(ctaLabel && onCtaPress);

  const renderCopy = (item) => (
    <View
      style={[
        styles.copy,
        {
          maxWidth: type.max,
          paddingHorizontal: type.padX,
          paddingBottom: showCta ? type.padB + 8 : type.padB,
        },
      ]}
    >
      <Text style={[styles.eyebrow, { fontSize: type.eye }]}>{t('tagline')}</Text>
      <Text
        style={[styles.headline, { fontSize: type.title, lineHeight: type.title * 1.15 }]}
        numberOfLines={2}
      >
        {t(item.titleKey)}
      </Text>
      <Text
        style={[styles.subtitle, { fontSize: type.sub, lineHeight: type.sub * 1.4 }]}
        numberOfLines={2}
      >
        {t(item.subtitleKey)}
      </Text>
      {showCta ? (
        <TouchableOpacity style={styles.cta} onPress={onCtaPress} activeOpacity={0.9}>
          <Text style={styles.ctaText}>{ctaLabel}</Text>
          <FontAwesome5 name="arrow-right" size={12} color={Colors.onCta} solid />
        </TouchableOpacity>
      ) : null}
    </View>
  );

  return (
    <View style={[styles.wrap, { width: '100%', height: heroHeight }]} onLayout={onWrapLayout}>
      <FlatList
        key={`hero-${slideW}`}
        ref={listRef}
        data={HERO_SLIDES}
        extraData={`${lang}-${index}`}
        keyExtractor={(item) => item.id}
        horizontal
        pagingEnabled
        bounces={false}
        decelerationRate="fast"
        showsHorizontalScrollIndicator={false}
        getItemLayout={(_, i) => ({ length: slideW, offset: slideW * i, index: i })}
        onMomentumScrollEnd={(e) => {
          const w = slideW || 1;
          setIndex(Math.round(e.nativeEvent.contentOffset.x / w));
        }}
        renderItem={({ item }) => (
          <View style={{ width: slideW, height: heroHeight }}>
            <Image
              source={item.image}
              style={[
                styles.image,
                Platform.OS === 'web' && {
                  objectFit: 'cover',
                  objectPosition: item.focus || 'center center',
                },
              ]}
              resizeMode="cover"
            />
            {/* Light fade only under text — image stays visible */}
            <View style={styles.fade} pointerEvents="none" />
            <View style={styles.copyAnchor}>{renderCopy(item)}</View>
          </View>
        )}
      />

      <View style={[styles.dots, { bottom: isPhone ? 10 : 14 }]}>
        {HERO_SLIDES.map((s, i) => (
          <TouchableOpacity
            key={s.id}
            onPress={() => {
              setIndex(i);
              try {
                listRef.current?.scrollToIndex({ index: i, animated: true });
              } catch {
                /* ignore */
              }
            }}
            hitSlop={10}
          >
            <View style={[styles.dot, i === index && styles.dotActive]} />
          </TouchableOpacity>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    backgroundColor: Colors.primaryDeep,
    overflow: 'hidden',
    position: 'relative',
  },
  image: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
  },
  fade: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '42%',
    ...Platform.select({
      web: {
        backgroundImage:
          'linear-gradient(180deg, rgba(6,26,69,0) 0%, rgba(6,26,69,0.35) 55%, rgba(6,26,69,0.72) 100%)',
        backgroundColor: 'transparent',
      },
      default: {
        backgroundColor: 'rgba(6, 26, 69, 0.45)',
      },
    }),
  },
  copyAnchor: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'flex-end',
  },
  copy: { zIndex: 3 },
  eyebrow: {
    color: Colors.accent,
    fontWeight: '800',
    letterSpacing: 2,
    marginBottom: 6,
    textTransform: 'uppercase',
  },
  headline: {
    color: '#fff',
    fontWeight: '800',
    letterSpacing: -0.3,
    marginBottom: 4,
  },
  subtitle: {
    color: 'rgba(255,255,255,0.9)',
    fontWeight: '500',
  },
  cta: {
    marginTop: 14,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.cta,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 999,
  },
  ctaText: {
    color: Colors.onCta,
    fontWeight: '800',
    fontSize: 14,
  },
  dots: {
    position: 'absolute',
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 6,
    zIndex: 5,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: 'rgba(255,255,255,0.4)',
  },
  dotActive: {
    width: 20,
    backgroundColor: Colors.accent,
  },
});
