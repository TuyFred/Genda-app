import React, { createContext, useCallback, useContext, useState } from 'react';
import { Animated, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Colors } from '../constants/brand';
import { Radius, Spacing } from '../constants/theme';

const ToastContext = createContext(null);

export function ToastProvider({ children }) {
  const insets = useSafeAreaInsets();
  const [toast, setToast] = useState(null);

  const showToast = useCallback((message, type = 'info', durationMs) => {
    if (!message) return;
    const ms =
      durationMs != null
        ? durationMs
        : type === 'error' || type === 'warn'
          ? 5200
          : 3200;
    setToast({ message, type, key: Date.now() });
    setTimeout(() => setToast(null), ms);
  }, []);

  return (
    <ToastContext.Provider value={{ showToast }}>
      {children}
      {toast ? (
        <Animated.View
          style={[
            styles.wrap,
            {
              top: insets.top + Spacing.sm,
              backgroundColor: bgFor(toast.type),
              pointerEvents: 'none',
            },
          ]}
        >
          <Text style={styles.text}>{toast.message}</Text>
        </Animated.View>
      ) : null}
    </ToastContext.Provider>
  );
}

function bgFor(type) {
  if (type === 'success') return Colors.success;
  if (type === 'error') return Colors.danger;
  if (type === 'warn') return '#B45309';
  return Colors.secondary;
}

export function useToast() {
  const ctx = useContext(ToastContext);
  return ctx || { showToast: () => {} };
}

const styles = StyleSheet.create({
  wrap: {
    position: 'absolute',
    left: Spacing.margin,
    right: Spacing.margin,
    zIndex: 9999,
    borderRadius: Radius.md,
    paddingVertical: 14,
    paddingHorizontal: Spacing.md,
  },
  text: {
    color: '#fff',
    fontWeight: '700',
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
});
