import React, { useRef, useState } from 'react';
import {
  Animated,
  Platform,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { FontAwesome5 } from '@expo/vector-icons';
import { Colors } from '../constants/brand';
import { Radius, Typography } from '../constants/theme';

export default function GendaInput({
  label,
  error,
  style,
  inputStyle,
  onFocus,
  onBlur,
  secureTextEntry,
  right,
  ...rest
}) {
  const [focused, setFocused] = useState(false);
  const [reveal, setReveal] = useState(false);
  const ring = useRef(new Animated.Value(0)).current;
  const isSecure = !!secureTextEntry;
  const hide = isSecure && !reveal;

  const borderColor = ring.interpolate({
    inputRange: [0, 1],
    outputRange: [error ? Colors.danger : Colors.border, error ? Colors.danger : Colors.primary],
  });
  const bgColor = ring.interpolate({
    inputRange: [0, 1],
    outputRange: ['#F7FAFE', '#FFFFFF'],
  });

  return (
    <View style={[styles.wrap, style]}>
      {label ? <Text style={styles.label}>{label}</Text> : null}
      <Animated.View
        style={[
          styles.field,
          focused && styles.fieldFocused,
          error && styles.fieldError,
          { borderColor, backgroundColor: bgColor },
        ]}
      >
        <TextInput
          {...rest}
          secureTextEntry={hide}
          style={[styles.input, inputStyle]}
          placeholderTextColor={Colors.muted}
          underlineColorAndroid="transparent"
          textAlignVertical="center"
          selectionColor={Colors.primary}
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
        {isSecure ? (
          <TouchableOpacity
            onPress={() => setReveal((v) => !v)}
            style={styles.eyeBtn}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={reveal ? 'Hide password' : 'Show password'}
          >
            <FontAwesome5
              name={reveal ? 'eye-slash' : 'eye'}
              size={15}
              color={focused ? Colors.primary : Colors.muted}
            />
          </TouchableOpacity>
        ) : right ? (
          <View style={styles.rightSlot}>{right}</View>
        ) : null}
      </Animated.View>
      {error ? <Text style={styles.error}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginBottom: 6 },
  label: {
    ...Typography.label,
    color: Colors.muted,
    marginBottom: 8,
  },
  field: {
    borderWidth: 1.5,
    borderRadius: Radius.md,
    paddingHorizontal: 14,
    minHeight: 56,
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
  },
  fieldFocused: {
    ...Platform.select({
      ios: {
        shadowColor: Colors.primary,
        shadowOpacity: 0.16,
        shadowRadius: 10,
        shadowOffset: { width: 0, height: 4 },
      },
      android: { elevation: 2 },
      default: {},
    }),
  },
  fieldError: {
    backgroundColor: 'rgba(229,72,77,0.04)',
  },
  input: {
    ...Typography.body,
    flex: 1,
    color: Colors.onSurface,
    paddingVertical: Platform.OS === 'ios' ? 15 : 13,
    fontSize: 17,
    fontWeight: '600',
    lineHeight: 22,
    ...(Platform.OS === 'web' ? { outlineStyle: 'none' } : null),
  },
  eyeBtn: {
    paddingLeft: 10,
    paddingVertical: 8,
  },
  rightSlot: {
    marginLeft: 8,
  },
  error: {
    marginTop: 6,
    color: Colors.danger,
    fontSize: 12,
    fontWeight: '700',
  },
});
