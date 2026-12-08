import React, { useEffect, useRef } from 'react';
import { Animated, Platform, StyleSheet } from 'react-native';
import { Colors } from '../constants/brand';
import { Radius, elevation } from '../constants/theme';

const NATIVE = Platform.OS !== 'web';

export default function GendaCard({ children, style, enter = true, padded = true }) {
  const opacity = useRef(new Animated.Value(enter ? 0 : 1)).current;
  const translateY = useRef(new Animated.Value(enter ? 10 : 0)).current;

  useEffect(() => {
    if (!enter) return;
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 240,
        useNativeDriver: NATIVE,
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration: 240,
        useNativeDriver: NATIVE,
      }),
    ]).start();
  }, [enter, opacity, translateY]);

  return (
    <Animated.View
      style={[
        styles.card,
        padded && styles.padded,
        { opacity, transform: [{ translateY }] },
        style,
      ]}
    >
      {children}
    </Animated.View>
  );
}

/** Soft pulse used when a new ride offer appears. */
export function PulseHighlight({ active, children, style }) {
  const scale = useRef(new Animated.Value(1)).current;

  useEffect(() => {
    Animated.spring(scale, {
      toValue: active ? 1.012 : 1,
      useNativeDriver: NATIVE,
      friction: 7,
      tension: 120,
    }).start();
  }, [active, scale]);

  return (
    <Animated.View
      style={[
        styles.card,
        styles.padded,
        {
          transform: [{ scale }],
          borderColor: active ? Colors.secondary : Colors.border,
        },
        style,
      ]}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.surface,
    borderRadius: Radius.lg,
    borderWidth: 1,
    borderColor: Colors.border,
    ...elevation(2),
  },
  padded: {
    padding: 16,
  },
});
