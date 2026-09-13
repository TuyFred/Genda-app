import React from 'react';
import { Image, StyleSheet, View, Platform } from 'react-native';
import { COMPANY } from '../constants/brand';

/**
 * Official ZADOK DIGITAL SOLUTIONS logo.
 */
export default function CompanyLogo({ size = 28, style, framed = false }) {
  const img = (
    <Image
      source={COMPANY.logo}
      style={[styles.img, { width: size, height: size }, !framed && style]}
      resizeMode="contain"
      accessibilityLabel={COMPANY.name}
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
  img: {
    backgroundColor: 'transparent',
  },
  frame: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: '#fff',
    borderWidth: 1,
    borderColor: 'rgba(26, 29, 38, 0.08)',
    ...(Platform.OS === 'web'
      ? { boxShadow: '0 8px 24px rgba(12,14,22,0.12)' }
      : {
          shadowColor: '#0C0E16',
          shadowOpacity: 0.12,
          shadowRadius: 12,
          shadowOffset: { width: 0, height: 4 },
        }),
  },
});
