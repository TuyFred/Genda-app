import React from 'react';
import { View, Text, TouchableOpacity, StyleSheet } from 'react-native';
import { FontAwesome5 } from '@expo/vector-icons';
import { Colors } from '../constants/brand';
import { elevation } from '../constants/theme';
import { formatPlaceSummary } from '../utils/placeAddress';
import { POI_KINDS, poiIcon } from '../constants/poiKinds';

export default function PlaceDetailsCard({ place, t, onGo, onPickup, onClose }) {
  if (!place) return null;
  const kindKey = POI_KINDS[place.kind]?.labelKey;
  const kindLabel = kindKey ? t(kindKey) : t('selectedOnMap');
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
          <FontAwesome5 name={place.icon || poiIcon(place.kind)} size={14} color="#fff" />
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
      {onPickup || onGo ? (
        <View style={styles.actions}>
          {onPickup ? (
            <TouchableOpacity style={styles.pickupBtn} onPress={onPickup}>
              <Text style={styles.pickupText}>{t('setPickup') || 'Pickup here'}</Text>
            </TouchableOpacity>
          ) : null}
          {onGo ? (
            <TouchableOpacity style={styles.goBtn} onPress={onGo}>
              <Text style={styles.goText}>{t('goHere')}</Text>
            </TouchableOpacity>
          ) : null}
        </View>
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
    width: 34,
    height: 34,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  name: { fontSize: 15, fontWeight: '800', color: Colors.onSurface },
  kind: { fontSize: 12, color: Colors.muted, marginTop: 2, fontWeight: '600' },
  close: { fontSize: 16, color: Colors.muted, fontWeight: '700', paddingHorizontal: 4 },
  row: { flexDirection: 'row', justifyContent: 'space-between', gap: 8, marginTop: 4 },
  rowLabel: { fontSize: 12, color: Colors.muted, fontWeight: '600' },
  rowValue: { flex: 1, textAlign: 'right', fontSize: 12, color: Colors.onSurface, fontWeight: '700' },
  summary: { marginTop: 6, fontSize: 12, color: Colors.muted },
  actions: { flexDirection: 'row', gap: 8, marginTop: 12 },
  pickupBtn: {
    flex: 1,
    backgroundColor: Colors.primarySoft,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  pickupText: { color: Colors.primaryDeep, fontWeight: '800', fontSize: 13 },
  goBtn: {
    flex: 1,
    backgroundColor: Colors.cta,
    borderRadius: 12,
    paddingVertical: 12,
    alignItems: 'center',
  },
  goText: { color: '#fff', fontWeight: '800', fontSize: 13 },
});
