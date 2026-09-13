import React from 'react';
import { Image, StyleSheet, View, Platform } from 'react-native';

/**
 * Official GENDA brand mark (logo already includes the word GENDA).
 * Prefer this alone — do not also render a "GENDA" text label next to it.
 */
export default function GendaLogo({ size = 40, style, variant = 'default' }) {
  const isHero = variant === 'hero';
  const radius = Math.round(size * (isHero ? 0.18 : 0.22));

  const img = (
    <Image
      source={require('../../assets/brand/genda-logo.png')}
      style={[
        isHero ? styles.heroImg : styles.img,
        {
          width: size,
          height: size,
          borderRadius: radius,
        },
        !isHero ? style : null,
      ]}
      resizeMode="cover"
      accessibilityLabel="GENDA"
    />
  );

  if (!isHero) return img;

  return (
    <View
      style={[
        styles.heroWrap,
        {
          width: size,
          height: size,
          borderRadius: radius,
        },
        style,
      ]}
    >
      {img}
    </View>
  );
}

const styles = StyleSheet.create({
  img: {
    backgroundColor: '#0C0E16',
    ...(Platform.OS === 'web'
      ? { boxShadow: '0 6px 20px rgba(0,0,0,0.28)' }
      : {
          shadowColor: '#000',
          shadowOpacity: 0.22,
          shadowRadius: 10,
          shadowOffset: { width: 0, height: 3 },
        }),
  },
  heroImg: {
    backgroundColor: '#0C0E16',
  },
  heroWrap: {
    overflow: 'hidden',
    borderWidth: 1.5,
    borderColor: 'rgba(255,255,255,0.28)',
    ...(Platform.OS === 'web'
      ? { boxShadow: '0 10px 32px rgba(0,0,0,0.4)' }
      : {
          shadowColor: '#000',
          shadowOpacity: 0.35,
          shadowRadius: 14,
          shadowOffset: { width: 0, height: 6 },
        }),
  },
});
