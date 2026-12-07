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
import { useIsFocused } from '@react-navigation/native';
import { Colors, HERO_SLIDES } from '../constants/brand';
import { useLanguage } from '../context/LanguageContext';
import { useWebLayout } from '../hooks/useWebLayout';

/** Full-bleed hero — photo fully visible, no dark cover overlay. */
export default function HeroSlider({ ctaLabel, onCtaPress }) {
  const { t, lang } = useLanguage();
  const focused = useIsFocused();
  const { width: windowWidth } = useWindowDimensions();
  const { isDesktop, isWide, isTablet, isPhablet, isPhone, isShort, isTiny, homeHeroHeight } =
    useWebLayout();
  const [slideW, setSlideW] = useState(Math.max(1, Math.round(windowWidth)));
  const heroHeight = homeHeroHeight;
  const listRef = useRef(null);
  const [index, setIndex] = useState(0);
  const indexRef = useRef(0);
  indexRef.current = index;

  const onWrapLayout = useCallback(
    (e) => {
      const w = Math.round(e.nativeEvent.layout.width);
      if (w > 0 && Math.abs(w - slideW) > 1) setSlideW(w);
    },
    [slideW]
  );

  useEffect(() => {
    setSlideW(Math.max(1, Math.round(windowWidth)));
  }, [windowWidth]);

  useEffect(() => {
    if (!focused || slideW < 1) return undefined;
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
    }, 5200);
    return () => clearInterval(timer);
  }, [slideW, focused]);

  const type = useMemo(() => {
    if (isWide) return { title: 32, sub: 15, padX: 36, padB: 44, max: 460 };
    if (isDesktop) return { title: 28, sub: 14, padX: 32, padB: 42, max: 400 };
    if (isTablet) return { title: 24, sub: 14, padX: 24, padB: 40, max: 360 };
    if (isPhablet) return { title: 22, sub: 13, padX: 20, padB: 40, max: 320 };
    return {
      title: isTiny ? 18 : 20,
      sub: 12,
      padX: 18,
      padB: isShort ? 36 : 42,
      max: 300,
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
      <View style={styles.copyCard}>
        <Text
          style={[styles.headline, { fontSize: type.title, lineHeight: type.title * 1.18 }]}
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
            <FontAwesome5 name="arrow-right" size={11} color="#fff" solid />
          </TouchableOpacity>
        ) : null}
      </View>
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
            <View style={styles.copyAnchor}>{renderCopy(item)}</View>
          </View>
        )}
      />

      <View style={[styles.dots, { bottom: isPhone ? 38 : 42 }]}>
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
    backgroundColor: '#E8F1FC',
    overflow: 'hidden',
    position: 'relative',
  },
  image: {
    ...StyleSheet.absoluteFillObject,
    width: '100%',
    height: '100%',
  },
  copyAnchor: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'flex-end',
  },
  copy: { zIndex: 3 },
  copyCard: {
    backgroundColor: 'rgba(255,255,255,0.94)',
    borderRadius: 18,
    paddingHorizontal: 16,
    paddingVertical: 14,
    ...Platform.select({
      web: { boxShadow: '0 10px 28px rgba(26,58,107,0.14)' },
      default: {
        shadowColor: '#1A3A6B',
        shadowOpacity: 0.14,
        shadowRadius: 14,
        shadowOffset: { width: 0, height: 6 },
        elevation: 5,
      },
    }),
  },
  headline: {
    color: Colors.onSurface,
    fontWeight: '800',
    letterSpacing: -0.35,
    marginBottom: 4,
  },
  subtitle: {
    color: Colors.muted,
    fontWeight: '500',
  },
  cta: {
    marginTop: 12,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.cta,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 999,
  },
  ctaText: {
    color: '#fff',
    fontWeight: '800',
    fontSize: 13,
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
    backgroundColor: 'rgba(255,255,255,0.85)',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.95)',
  },
  dotActive: {
    width: 18,
    backgroundColor: '#fff',
    borderColor: '#fff',
  },
});
