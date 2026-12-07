import React from 'react';
import { View, Text, StyleSheet } from 'react-native';
import { Colors } from '../constants/brand';

/**
 * Passenger mockup stepper: On the way → In trip → Arrived
 * step: 0 | 1 | 2
 */
export default function TripStatusStepper({ t, step = 0 }) {
  const items = [
    { key: 'way', label: t('phaseOnTheWay') || t('phaseToPassenger') || 'On the way' },
    { key: 'trip', label: t('phaseInTrip') || 'In trip' },
    { key: 'done', label: t('phaseArrived') || t('arrived') || 'Arrived' },
  ];
  const active = Math.max(0, Math.min(2, Number(step) || 0));

  return (
    <View style={styles.wrap}>
      <View style={styles.track}>
        <View style={[styles.fill, { width: `${(active / 2) * 100}%` }]} />
      </View>
      <View style={styles.row}>
        {items.map((item, i) => {
          const on = i <= active;
          return (
            <View key={item.key} style={styles.col}>
              <View style={[styles.dot, on && styles.dotOn]} />
              <Text style={[styles.label, on && styles.labelOn]} numberOfLines={1}>
                {item.label}
              </Text>
            </View>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { marginTop: 12, marginBottom: 4 },
  track: {
    height: 3,
    borderRadius: 99,
    backgroundColor: '#E5E7EB',
    marginHorizontal: 18,
    marginBottom: 8,
    overflow: 'hidden',
  },
  fill: {
    height: '100%',
    backgroundColor: Colors.primary,
    borderRadius: 99,
  },
  row: { flexDirection: 'row', justifyContent: 'space-between' },
  col: { flex: 1, alignItems: 'center', gap: 4 },
  dot: {
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: '#D1D5DB',
  },
  dotOn: { backgroundColor: Colors.primary },
  label: {
    fontSize: 10,
    fontWeight: '700',
    color: Colors.muted,
    textAlign: 'center',
  },
  labelOn: { color: Colors.onSurface },
});
