import React, { useRef } from 'react';
import {
  ActivityIndicator,
  Animated,
  Platform,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { Colors } from '../constants/brand';
import { Button, Radius, elevation } from '../constants/theme';
import { hapticLight, hapticMedium } from './haptics';

const NATIVE = Platform.OS !== 'web';

/**
 * Primary / secondary / danger / ghost / muted CTAs with scale press + haptic.
 * Uses RN Animated only (Expo Go safe — no Reanimated/Worklets).
 */
export default function GendaButton({
  title,
  onPress,
  loading = false,
  disabled = false,
  variant = 'primary',
  haptic = 'light',
  style,
  textStyle,
  leftIcon = null,
  rightIcon = null,
}) {
  const scale = useRef(new Animated.Value(1)).current;

  const palette =
    variant === 'secondary'
      ? styles.secondary
      : variant === 'danger'
        ? styles.danger
        : variant === 'ghost'
          ? styles.ghost
          : variant === 'muted'
            ? styles.muted
            : styles.primary;

  const labelColor =
    variant === 'ghost' || variant === 'muted' ? Colors.onSurface : '#fff';

  const pressIn = () => {
    Animated.spring(scale, {
      toValue: 0.97,
      useNativeDriver: NATIVE,
      friction: 6,
      tension: 220,
    }).start();
  };

  const pressOut = () => {
    Animated.spring(scale, {
      toValue: 1,
      useNativeDriver: NATIVE,
      friction: 5,
      tension: 180,
    }).start();
  };

  return (
    <Animated.View style={[{ transform: [{ scale }] }, style]}>
      <Pressable
        onPress={() => {
          if (disabled || loading) return;
          if (haptic === 'medium') hapticMedium();
          else if (haptic !== 'none') hapticLight();
          onPress?.();
        }}
        onPressIn={pressIn}
        onPressOut={pressOut}
        disabled={disabled || loading}
        style={[styles.base, palette, (disabled || loading) && styles.disabled]}
      >
        {loading ? (
          <ActivityIndicator color={labelColor} />
        ) : (
          <View style={styles.row}>
            {leftIcon}
            <Text style={[styles.label, { color: labelColor }, textStyle]}>{title}</Text>
            {rightIcon}
          </View>
        )}
      </Pressable>
    </Animated.View>
  );
}

export function GendaIconButton({ onPress, children, style, haptic = 'light' }) {
  const scale = useRef(new Animated.Value(1)).current;

  return (
    <Animated.View style={[{ transform: [{ scale }] }, style]}>
      <Pressable
        onPress={() => {
          if (haptic !== 'none') hapticLight();
          onPress?.();
        }}
        onPressIn={() =>
          Animated.spring(scale, {
            toValue: 0.92,
            useNativeDriver: NATIVE,
            friction: 6,
            tension: 220,
          }).start()
        }
        onPressOut={() =>
          Animated.spring(scale, {
            toValue: 1,
            useNativeDriver: NATIVE,
            friction: 5,
            tension: 180,
          }).start()
        }
        style={styles.iconBtn}
      >
        {children}
      </Pressable>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  base: {
    height: Button.height,
    borderRadius: Button.radius,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 18,
    ...elevation(1),
  },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  label: { fontSize: 16, fontWeight: '800', letterSpacing: 0.2 },
  primary: { backgroundColor: Colors.primary },
  secondary: { backgroundColor: Colors.primaryDeep },
  danger: { backgroundColor: Colors.danger },
  muted: { backgroundColor: '#E5E7EB' },
  ghost: {
    backgroundColor: '#fff',
    borderWidth: 1.5,
    borderColor: Colors.danger,
  },
  disabled: { opacity: 0.55 },
  iconBtn: {
    width: 44,
    height: 44,
    borderRadius: Radius.pill,
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: Colors.surface,
    ...elevation(1),
  },
});
