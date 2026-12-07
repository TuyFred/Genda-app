import React from 'react';
import { StyleSheet, View } from 'react-native';
import { Colors } from '../constants/brand';

/**
 * Lightweight placeholder (Lottie disabled for Expo Go stability).
 */
export default function LottieMark({ style }) {
  return <View style={[styles.box, styles.fallback, style]} />;
}

const styles = StyleSheet.create({
  box: { width: 96, height: 96 },
  fallback: {
    borderRadius: 48,
    backgroundColor: Colors.primarySoft,
  },
});
