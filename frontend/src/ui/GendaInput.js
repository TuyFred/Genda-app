import React, { useRef, useState } from 'react';
import { Animated, StyleSheet, Text, TextInput, View } from 'react-native';
import { Colors } from '../constants/brand';
import { Radius, Typography } from '../constants/theme';

export default function GendaInput({
  label,
  error,
  style,
  inputStyle,
  onFocus,
  onBlur,
  ...rest
}) {
  const [focused, setFocused] = useState(false);
  const ring = useRef(new Animated.Value(0)).current;

  const borderColor = ring.interpolate({
    inputRange: [0, 1],
    outputRange: [error ? Colors.danger : Colors.border, error ? Colors.danger : Colors.primary],
  });

  return (
    <View style={[styles.wrap, style]}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <Animated.View style={[styles.field, { borderColor }]}>
        <TextInput
          {...rest}
          style={[styles.input, inputStyle]}
          placeholderTextColor={Colors.muted}
          onFocus={(e) => {
            setFocused(true);
            Animated.timing(ring, {
              toValue: 1,
              duration: 160,
              useNativeDriver: false,
            }).start();
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            Animated.timing(ring, {
              toValue: 0,
              duration: 160,
              useNativeDriver: false,
            }).start();
            onBlur?.(e);
          }}
        />
      </Animated.View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
      {focused && !error ? <View style={styles.focusHint} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 14 },
  label: {
    ...Typography.label,
    color: Colors.muted,
    marginBottom: 6,
  },
  field: {
    borderWidth: 1.5,
    borderRadius: Radius.md,
    backgroundColor: '#F8FBFF',
    paddingHorizontal: 14,
    minHeight: 52,
    justifyContent: 'center',
  },
  input: {
    ...Typography.body,
    color: Colors.onSurface,
    paddingVertical: 12,
  },
  error: {
    marginTop: 6,
    color: Colors.danger,
    fontSize: 12,
    fontWeight: '700',
  },
  focusHint: {
    height: 0,
  },
});
