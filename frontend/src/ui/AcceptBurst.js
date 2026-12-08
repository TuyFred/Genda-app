import React, { useEffect, useRef } from 'react';
import { Animated, Platform, StyleSheet, View } from 'react-native';
import { Colors } from '../constants/brand';

const NATIVE = Platform.OS !== 'web';

/** Brief success flash behind Accept / Book CTAs. */
export default function AcceptBurst({ trigger = 0 }) {
  const scale = useRef(new Animated.Value(0.4)).current;
  const opacity = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (!trigger) return;
    scale.setValue(0.4);
    opacity.setValue(0.35);
    Animated.parallel([
      Animated.timing(scale, {
        toValue: 1.35,
        duration: 360,
        useNativeDriver: NATIVE,
      }),
      Animated.timing(opacity, {
        toValue: 0,
        duration: 360,
        useNativeDriver: NATIVE,
      }),
    ]).start();
  }, [trigger, opacity, scale]);

  return (
    <View pointerEvents="none" style={styles.host}>
      <Animated.View style={[styles.burst, { opacity, transform: [{ scale }] }]} />
    </View>
  );
}

const styles = StyleSheet.create({
  host: {
    ...StyleSheet.absoluteFillObject,
    alignItems: 'center',
    justifyContent: 'center',
  },
  burst: {
    width: 120,
    height: 120,
    borderRadius: 60,
    backgroundColor: Colors.success,
  },
});
