import React from 'react';
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native';
import { Colors } from '../constants/brand';
import { Spacing } from '../constants/theme';

export default function ScreenLoader({ message, fullScreen = true }) {
  return (
    <View style={[styles.wrap, fullScreen && styles.full]}>
      <ActivityIndicator size="large" color={Colors.primary} />
      {message ? <Text style={styles.message}>{message}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: {
    alignItems: 'center',
    justifyContent: 'center',
    padding: Spacing.lg,
    gap: Spacing.md,
  },
  full: {
    flex: 1,
    backgroundColor: Colors.background,
  },
  message: {
    color: Colors.muted,
    fontWeight: '700',
    fontSize: 15,
    textAlign: 'center',
  },
});
