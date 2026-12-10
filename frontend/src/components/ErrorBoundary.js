import React from 'react';
import { View, Text, StyleSheet, TouchableOpacity, ScrollView } from 'react-native';
import { Colors } from '../constants/brand';

/**
 * Prevents a single screen crash from force-closing the whole APK.
 */
export default class ErrorBoundary extends React.Component {
  state = { error: null };

  static getDerivedStateFromError(error) {
    return { error };
  }

  componentDidCatch(error, info) {
    if (typeof console !== 'undefined') {
      console.warn('[GENDA] UI crash caught', error?.message || error, info?.componentStack);
    }
  }

  reset = () => this.setState({ error: null });

  render() {
    const { error } = this.state;
    if (!error) return this.props.children;

    if (this.props.fallback !== undefined) {
      return this.props.fallback;
    }

    const title = this.props.title || 'Something went wrong';
    const body =
      this.props.body ||
      'GENDA hit an unexpected error. You can continue — your account is safe.';
    const retry = this.props.retryLabel || 'Try again';

    return (
      <View style={styles.root}>
        <Text style={styles.title}>{title}</Text>
        <Text style={styles.body}>{body}</Text>
        {typeof __DEV__ !== 'undefined' && __DEV__ ? (
          <ScrollView style={styles.detailBox} contentContainerStyle={{ padding: 12 }}>
            <Text style={styles.detail}>{String(error?.message || error)}</Text>
          </ScrollView>
        ) : null}
        <TouchableOpacity style={styles.btn} onPress={this.reset} activeOpacity={0.9}>
          <Text style={styles.btnText}>{retry}</Text>
        </TouchableOpacity>
      </View>
    );
  }
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
    backgroundColor: Colors.background,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  title: {
    fontSize: 22,
    fontWeight: '800',
    color: Colors.primary,
    marginBottom: 8,
    textAlign: 'center',
  },
  body: {
    fontSize: 15,
    color: Colors.muted,
    textAlign: 'center',
    marginBottom: 16,
    lineHeight: 22,
  },
  detailBox: {
    maxHeight: 120,
    width: '100%',
    backgroundColor: Colors.surface,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: Colors.border,
    marginBottom: 16,
  },
  detail: { fontSize: 12, color: Colors.onSurface },
  btn: {
    backgroundColor: Colors.cta,
    paddingHorizontal: 28,
    paddingVertical: 14,
    borderRadius: 14,
  },
  btnText: { color: Colors.onCta, fontWeight: '800', fontSize: 15 },
});
