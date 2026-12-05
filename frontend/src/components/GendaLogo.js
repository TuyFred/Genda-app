import React from 'react';
import { Image, StyleSheet, View, Text, Platform } from 'react-native';
import { Colors } from '../constants/brand';

const MARK = require('../../assets/app-logo.png');
const WORDMARK = require('../../assets/brand/genda-logo.png');

/**
 * Official GENDA brand mark.
 * - mark: rounded app icon
 * - wordmark: icon + GENDA + tagline (login/splash)
 * - lockup: compact icon + GENDA text (headers)
 */
export default function GendaLogo({
  variant = 'mark',
  size = 40,
  style,
  framed = false,
  light = false,
}) {
  if (variant === 'wordmark') {
    const height = size;
    const width = Math.round(height * (900 / 260));
    return (
      <Image
        source={WORDMARK}
        style={[{ width, height }, style]}
        resizeMode="contain"
        accessibilityLabel="GENDA"
      />
    );
  }

  if (variant === 'lockup') {
    return (
      <View style={[styles.lockup, style]}>
        <Image source={MARK} style={{ width: size, height: size, borderRadius: size * 0.22 }} resizeMode="cover" />
        <Text style={[styles.lockupText, light && styles.lockupLight, { fontSize: Math.max(13, size * 0.42) }]}>
          GENDA
        </Text>
      </View>
    );
  }

  const img = (
    <Image
      source={MARK}
      style={[
        styles.mark,
        { width: size, height: size, borderRadius: size * 0.22 },
        !framed && style,
      ]}
      resizeMode="cover"
      accessibilityLabel="GENDA"
    />
  );

  if (!framed) return img;

  return (
    <View
      style={[
        styles.frame,
        {
          width: size + 16,
          height: size + 16,
          borderRadius: (size + 16) / 2,
        },
        style,
      ]}
    >
      {img}
    </View>
  );
}

const styles = StyleSheet.create({
  mark: { backgroundColor: Colors.primaryDeep },
  lockup: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  lockupText: {
    fontWeight: '800',
    letterSpacing: 1.2,
    color: Colors.primary,
  },
  lockupLight: { color: '#fff' },
  frame: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: 'rgba(10, 42, 107, 0.08)',
    ...(Platform.OS === 'web'
      ? { boxShadow: '0 8px 24px rgba(6,26,69,0.12)' }
      : {
          shadowColor: '#061A45',
          shadowOpacity: 0.12,
          shadowRadius: 12,
          shadowOffset: { width: 0, height: 4 },
        }),
  },
});
