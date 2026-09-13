import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  View,
  Text,
  Image,
  StyleSheet,
  FlatList,
  Animated,
  Platform,
  TouchableOpacity,
  useWindowDimensions,
} from 'react-native';
import { FontAwesome5 } from '@expo/vector-icons';
import { Colors, HERO_SLIDES } from '../constants/brand';
import { useLanguage } from '../context/LanguageContext';
import { useWebLayout } from '../hooks/useWebLayout';

export default function HeroSlider({ ctaLabel, onCtaPress, compactCta = false }) {
  const { t, lang } = useLanguage();
  const { width: windowWidth } = useWindowDimensions();
  const {
    isWeb,
    isDesktop,
    isWide,
    isTablet,
    isPhablet,
    isPhone,
    isShort,
    isTiny,
    homeHeroHeight,
  } = useWebLayout();
  const [slideW, setSlideW] = useState(windowWidth);
  const heroHeight = homeHeroHeight;
  const listRef = useRef(null);
  const [index, setIndex] = useState(0);
  const fade = useRef(new Animated.Value(1)).current;
  const useCrossfade = isWeb && slideW >= 720;

  const onWrapLayout = useCallback(
    (e) => {
      const w = Math.round(e.nativeEvent.layout.width);
      if (w > 0 && Math.abs(w - slideW) > 1) setSlideW(w);
    },
    [slideW]
  );

  useEffect(() => {
    const timer = setInterval(() => {
      setIndex((prev) => {
        const next = (prev + 1) % HERO_SLIDES.length;
        if (!useCrossfade) {
          try {
            listRef.current?.scrollToIndex({ index: next, animated: true });
          } catch {
            /* ignore */
          }
        }
        const native = Platform.OS !== 'web';
        Animated.sequence([
          Animated.timing(fade, { toValue: 0.88, duration: 180, useNativeDriver: native }),
          Animated.timing(fade, { toValue: 1, duration: 320, useNativeDriver: native }),
        ]).start();
        return next;
      });
    }, 5200);
    return () => clearInterval(timer);
  }, [fade, useCrossfade]);

  const type = useMemo(() => {
    if (isWide) return { title: 34, sub: 16, eye: 12, padX: 48, padB: 52, max: 540 };
    if (isDesktop) return { title: 30, sub: 15, eye: 11, padX: 40, padB: 48, max: 480 };
    if (isTablet) return { title: 26, sub: 14, eye: 11, padX: 32, padB: 44, max: 420 };
    if (isPhablet) return { title: 24, sub: 14, eye: 10, padX: 24, padB: 40, max: 360 };
    return {
      title: isTiny ? 20 : 22,
      sub: 13,
      eye: 10,
      padX: 18,
      padB: isShort ? 40 : 48,
      max: 340,
    };
  }, [isWide, isDesktop, isTablet, isPhablet, isTiny, isShort]);

  const showCta = Boolean(ctaLabel && onCtaPress);
  const ctaCompact = compactCta || isPhone || isTablet || isShort;

  const renderCopy = (item) => (
    <Animated.View
      style={[
        styles.copy,
        {
          opacity: fade,
          maxWidth: type.max,
          paddingHorizontal: type.padX,
          paddingBottom: showCta ? type.padB + (isPhone ? 6 : 10) : type.padB,
        },
      ]}
    >
      <Text style={[styles.eyebrow, { fontSize: type.eye }]}>{t('tagline')}</Text>
      <Text
        style={[styles.headline, { fontSize: type.title, lineHeight: type.title * 1.18 }]}
        numberOfLines={2}
      >
        {t(item.titleKey)}
      </Text>
      <Text
        style={[styles.subtitle, { fontSize: type.sub, lineHeight: type.sub * 1.45 }]}
        numberOfLines={isPhone || isShort ? 2 : 3}
      >
        {t(item.subtitleKey)}
      </Text>
      {showCta ? (
        <TouchableOpacity
          style={[styles.cta, ctaCompact && styles.ctaCompact, isPhone && styles.ctaPhone]}
          onPress={onCtaPress}
          activeOpacity={0.9}
        >
          <Text style={[styles.ctaText, ctaCompact && styles.ctaTextCompact]}>{ctaLabel}</Text>
          <FontAwesome5 name="arrow-right" size={11} color="#0C0E16" />
        </TouchableOpacity>
      ) : null}
    </Animated.View>
  );

  const renderSlideImage = (item) => (
    <View style={styles.media}>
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
        accessibilityIgnoresInvertColors
      />
      <View style={styles.scrimBase} />
      <View style={styles.scrimBottom} />
      {isDesktop || isTablet ? <View style={styles.scrimLeft} /> : null}
    </View>
  );

  return (
    <View
      style={[styles.wrap, { width: '100%', height: heroHeight }]}
      onLayout={onWrapLayout}
      accessibilityRole="image"
      {...(Platform.OS === 'web' ? { dataSet: { gendaHero: '1' } } : null)}
    >
      {useCrossfade ? (
        <View style={styles.crossfade}>
          {HERO_SLIDES.map((item, i) => (
            <View
              key={item.id}
              style={[
                styles.crossfadeSlide,
                {
                  opacity: i === index ? 1 : 0,
                  zIndex: i === index ? 2 : 1,
                  pointerEvents: i === index ? 'auto' : 'none',
                },
              ]}
            >
              {renderSlideImage(item)}
              <View style={styles.copyAnchor}>{renderCopy(item)}</View>
            </View>
          ))}
        </View>
      ) : (
        <FlatList
          key={`hero-list-${slideW}-${heroHeight}`}
          ref={listRef}
          data={HERO_SLIDES}
          extraData={`${lang}-${slideW}-${index}`}
          keyExtractor={(item) => item.id}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          getItemLayout={(_, i) => ({ length: slideW, offset: slideW * i, index: i })}
          onMomentumScrollEnd={(e) => {
            const w = slideW || 1;
            setIndex(Math.round(e.nativeEvent.contentOffset.x / w));
          }}
          renderItem={({ item }) => (
            <View style={{ width: slideW, height: heroHeight }}>
              {renderSlideImage(item)}
              <View style={styles.copyAnchor}>{renderCopy(item)}</View>
            </View>
          )}
        />
      )}

      <View style={[styles.dots, { bottom: isPhone ? 12 : 16 }]}>
        {HERO_SLIDES.map((s, i) => (
          <TouchableOpacity
            key={s.id}
            accessibilityRole="button"
            accessibilityLabel={`Slide ${i + 1}`}
            onPress={() => {
              setIndex(i);
              if (!useCrossfade) {
                try {
                  listRef.current?.scrollToIndex({ index: i, animated: true });
                } catch {
                  /* ignore */
                }
              }
            }}
            hitSlop={8}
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
    backgroundColor: '#0C0E16',
    overflow: 'hidden',
    position: 'relative',
  },
  crossfade: {
    ...StyleSheet.absoluteFillObject,
  },
  crossfadeSlide: {
    ...StyleSheet.absoluteFillObject,
    ...(Platform.OS === 'web' ? { transition: 'opacity 700ms ease' } : null),
  },
  media: {
    ...StyleSheet.absoluteFillObject,
  },
  image: {
    width: '100%',
    height: '100%',
  },
  scrimBase: {
    ...StyleSheet.absoluteFillObject,
    backgroundColor: 'rgba(8, 10, 16, 0.28)',
  },
  scrimBottom: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    height: '62%',
    ...Platform.select({
      web: {
        backgroundImage:
          'linear-gradient(180deg, rgba(8,10,16,0) 0%, rgba(8,10,16,0.45) 38%, rgba(8,10,16,0.88) 100%)',
        backgroundColor: 'transparent',
      },
      default: {
        backgroundColor: 'rgba(8, 10, 16, 0.72)',
      },
    }),
  },
  scrimLeft: {
    ...StyleSheet.absoluteFillObject,
    ...Platform.select({
      web: {
        backgroundImage:
          'linear-gradient(90deg, rgba(8,10,16,0.55) 0%, rgba(8,10,16,0.22) 42%, rgba(8,10,16,0) 72%)',
        backgroundColor: 'transparent',
      },
      default: {
        backgroundColor: 'transparent',
      },
    }),
  },
  copyAnchor: {
    ...StyleSheet.absoluteFillObject,
    justifyContent: 'flex-end',
  },
  copy: {
    zIndex: 3,
  },
  eyebrow: {
    color: Colors.accent,
    fontWeight: '800',
    letterSpacing: 2.2,
    marginBottom: 8,
    textTransform: 'uppercase',
    ...(Platform.OS === 'web' ? { textShadow: '0 1px 8px rgba(0,0,0,0.35)' } : null),
  },
  headline: {
    color: '#fff',
    fontWeight: '800',
    letterSpacing: -0.4,
    marginBottom: 6,
    ...(Platform.OS === 'web'
      ? {
          fontFamily: 'Syne, "DM Sans", system-ui, sans-serif',
          textShadow: '0 2px 14px rgba(0,0,0,0.35)',
        }
      : null),
  },
  subtitle: {
    color: 'rgba(255,255,255,0.88)',
    fontWeight: '500',
    maxWidth: 420,
    ...(Platform.OS === 'web' ? { textShadow: '0 1px 10px rgba(0,0,0,0.35)' } : null),
  },
  cta: {
    marginTop: 18,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: Colors.accent,
    paddingHorizontal: 18,
    paddingVertical: 12,
    borderRadius: 10,
  },
  ctaCompact: {
    marginTop: 14,
    paddingHorizontal: 16,
    paddingVertical: 11,
    borderRadius: 10,
  },
  ctaPhone: {
    marginTop: 16,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
  ctaText: {
    color: '#0C0E16',
    fontWeight: '800',
    fontSize: 13,
    letterSpacing: 0.2,
  },
  ctaTextCompact: {
    fontSize: 12,
  },
  dots: {
    position: 'absolute',
    left: 0,
    right: 0,
    flexDirection: 'row',
    justifyContent: 'center',
    alignItems: 'center',
    gap: 7,
    zIndex: 5,
  },
  dot: {
    width: 7,
    height: 7,
    borderRadius: 4,
    backgroundColor: 'rgba(255,255,255,0.35)',
  },
  dotActive: {
    width: 22,
    backgroundColor: Colors.accent,
  },
});
