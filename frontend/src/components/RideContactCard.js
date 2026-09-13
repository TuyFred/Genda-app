import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Linking } from 'react-native';
import { Colors } from '../constants/brand';
import { telLink, displayInternationalPhone } from '../utils/phone';

export default function RideContactCard({
  t,
  title,
  name,
  phone,
  plate,
  motoType,
  brand,
  model,
  color,
  rating,
  callLabel,
}) {
  const tel = telLink(phone);
  const motoBits = [color, brand, model, motoType].filter(Boolean);
  const shownPhone = displayInternationalPhone(phone);

  return (
    <View style={styles.card}>
      {title ? <Text style={styles.kicker}>{title}</Text> : null}
      {name ? <Text style={styles.name}>{name}</Text> : null}
      {plate ? (
        <Text style={styles.plate}>
          {t('plateNumber')}: {plate}
        </Text>
      ) : null}
      {motoBits.length || rating ? (
        <Text style={styles.meta}>
          {motoBits.join(' · ')}
          {rating ? `${motoBits.length ? ' · ' : ''}★ ${Number(rating).toFixed(1)}` : ''}
        </Text>
      ) : null}
      {shownPhone ? <Text style={styles.phone}>{shownPhone}</Text> : null}
      {phone ? (
        <TouchableOpacity
          style={styles.callBtn}
          onPress={() => tel && Linking.openURL(tel)}
          disabled={!tel}
        >
          <Text style={styles.callBtnText}>{callLabel || t('callContact')}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    marginTop: 14,
    backgroundColor: Colors.primarySoft || '#E8F5EF',
    borderRadius: 16,
    padding: 14,
    borderWidth: 1,
    borderColor: Colors.border,
  },
  kicker: {
    fontSize: 11,
    fontWeight: '800',
    color: Colors.primary,
    letterSpacing: 0.6,
    textTransform: 'uppercase',
    marginBottom: 4,
  },
  name: { fontSize: 18, fontWeight: '800', color: Colors.onSurface },
  plate: {
    marginTop: 6,
    fontSize: 16,
    fontWeight: '800',
    color: Colors.onSurface,
    letterSpacing: 0.4,
  },
  meta: { color: Colors.muted, marginTop: 4, textTransform: 'capitalize', fontWeight: '600' },
  phone: {
    marginTop: 10,
    fontSize: 22,
    fontWeight: '800',
    color: Colors.onSurface,
    letterSpacing: 0.5,
  },
  callBtn: {
    marginTop: 12,
    backgroundColor: Colors.primary,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  callBtnText: { color: '#fff', fontWeight: '800', fontSize: 14 },
});
