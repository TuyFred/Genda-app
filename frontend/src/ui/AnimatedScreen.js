import React, { useEffect, useRef } from 'react';
import { Animated, Platform, StyleSheet } from 'react-native';

/** Web has no RCTAnimation native module — force JS driver there. */
const NATIVE = Platform.OS !== 'web';

/**
 * Soft enter fade for screen bodies — RN Animated only (Expo Go safe).
 */
export default function AnimatedScreen({ children, style, from = 'up' }) {
  const opacity = useRef(new Animated.Value(0)).current;
  const translateY = useRef(new Animated.Value(from === 'fade' ? 0 : 12)).current;

  useEffect(() => {
    Animated.parallel([
      Animated.timing(opacity, {
        toValue: 1,
        duration: 280,
        useNativeDriver: NATIVE,
      }),
      Animated.timing(translateY, {
        toValue: 0,
        duration: 280,
        useNativeDriver: NATIVE,
      }),
    ]).start();
  }, [opacity, translateY]);

  return (
    <Animated.View style={[styles.fill, style, { opacity, transform: [{ translateY }] }]}>
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1 },
});
