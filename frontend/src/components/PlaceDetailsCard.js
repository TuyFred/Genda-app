import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { FontAwesome5 } from '@expo/vector-icons';
import { Colors } from '../constants/brand';
import { elevation } from '../constants/theme';
import { formatPlaceSummary } from '../utils/placeAddress';

const KIND_I18N = {
  hospital: 'poiHospital',
  pharmacy: 'poiPharmacy',
  market: 'poiMarket',
  church: 'poiChurch',
  mosque: 'poiMosque',
  school: 'poiSchool',
  fuel: 'poiFuel',
  bank: 'poiBank',
  police: 'poiPolice',
  drop: 'destination',
  pickup: 'pickup',
  gps: 'yourLiveLocation',
};

export default function PlaceDetailsCard({ place, t, onGo, onClose }) {
  if (!place) return null;
  const kindLabel = t(KIND_I18N[place.kind] || 'selectedOnMap');
  const rows = [
    place.street ? [t('placeStreet'), place.street] : null,
    place.cell ? [t('placeCell'), place.cell] : null,
    place.sector ? [t('placeSector'), place.sector] : null,
    place.district ? [t('placeDistrict'), place.district] : null,
  ].filter(Boolean);

  return (
    <View style={styles.card}>
      <View style={styles.top}>
        <View style={[styles.iconWrap, { backgroundColor: place.color || Colors.primary }]}>
          <FontAwesome5 name={place.icon || 'map-marker-alt'} size={14} color="#fff" />
        </View>
        <View style={{ flex: 1 }}>
          <Text style={styles.name} numberOfLines={2}>
            {place.name || t('selectedOnMap')}
          </Text>
          <Text style={styles.kind}>{kindLabel}</Text>
        </View>
        {onClose ? (
          <TouchableOpacity onPress={onClose} hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}>
            <Text style={styles.close}>✕</Text>
          </TouchableOpacity>
        ) : null}
      </View>
      {rows.map(([label, value]) => (
        <View key={label} style={styles.row}>
          <Text style={styles.rowLabel}>{label}</Text>
          <Text style={styles.rowValue} numberOfLines={1}>
            {value}
          </Text>
        </View>
      ))}
      {!rows.length && formatPlaceSummary(place) ? (
        <Text style={styles.summary}>{formatPlaceSummary(place)}</Text>
      ) : null}
      {onGo ? (
        <TouchableOpacity style={styles.goBtn} onPress={onGo}>
          <Text style={styles.goText}>{t('goHere')}</Text>
        </TouchableOpacity>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    backgroundColor: Colors.surface,
    borderRadius: 18,
    padding: 14,
    borderWidth: 1,
    borderColor: Colors.border,
    ...elevation(2),
  },
  top: { flexDirection: 'row', alignItems: 'flex-start', gap: 10, marginBottom: 8 },
  iconWrap: {
    width: 32,
    height: 32,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: { fontWeight: '800', color: Colors.onSurface, fontSize: 15 },
  kind: { color: Colors.muted, fontWeight: '700', fontSize: 12, marginTop: 2 },
  close: { color: Colors.muted, fontWeight: '800', fontSize: 16, paddingLeft: 6 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 12, paddingVertical: 3 },
  rowLabel: { color: Colors.muted, fontWeight: '700', fontSize: 12 },
  rowValue: { color: Colors.onSurface, fontWeight: '700', fontSize: 12, flex: 1, textAlign: 'right' },
  summary: { color: Colors.muted, fontSize: 12, marginTop: 4 },
  goBtn: {
    marginTop: 12,
    backgroundColor: Colors.primary,
    borderRadius: 12,
    paddingVertical: 11,
    alignItems: 'center',
  },
  goText: { color: '#fff', fontWeight: '800' },
});
