import React from 'react';
import { View, StyleSheet, Platform } from 'react-native';
import { useWebLayout, WEB_CONTENT_MAX } from '../../hooks/useWebLayout';
import { Colors } from '../../constants/brand';

/**
 * Centers content on large screens. Use fullBleed for map screens.
 */
export default function WebPageFrame({ children, fullBleed = false, style, maxWidth }) {
  const { isWeb, isDesktop, contentMax } = useWebLayout();
  const cap = maxWidth || contentMax || WEB_CONTENT_MAX;

  if (!isWeb) {
    return <View style={[{ flex: 1 }, style]}>{children}</View>;
  }

  if (fullBleed) {
    return <View style={[styles.fill, style]}>{children}</View>;
  }

  return (
    <View style={[styles.outer, style]}>
      <View style={[styles.inner, isDesktop && { maxWidth: cap }]}>{children}</View>
    </View>
  );
}

export function webContentPadding(isDesktop, isTablet) {
  if (isDesktop) return { paddingHorizontal: 28, paddingBottom: 48 };
  if (isTablet) return { paddingHorizontal: 22, paddingBottom: 40 };
  return { paddingHorizontal: 20, paddingBottom: 40 };
}

const styles = StyleSheet.create({
  fill: {
    flex: 1,
    width: '100%',
    ...(Platform.OS === 'web' ? { minHeight: 0 } : null),
  },
  outer: {
    flex: 1,
    width: '100%',
    alignItems: 'center',
    backgroundColor: Colors.background,
    ...(Platform.OS === 'web' ? { minHeight: 0, overflow: 'auto' } : null),
  },
  inner: {
    flex: 1,
    width: '100%',
    maxWidth: WEB_CONTENT_MAX,
  },
});
